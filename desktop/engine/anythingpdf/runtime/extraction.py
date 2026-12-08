"""Offline OCR, document reconstruction, translation and invoice extraction."""

import csv
from collections import Counter
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from hashlib import sha256
import io
import os
from pathlib import Path
import re
import shutil

from pypdf import PdfReader, PdfWriter, Transformation

from documents import ToolError, has_signed_values, images_to_pdf, open_image, open_pdf, render_page, report, selected_pages, verify_pdf
from office import render_office, verify_office
from tabular import preview_rows, write_sheets, write_xlsx


def editable_input(source, folder):
    path, _ = source
    if path.suffix.lower() == ".pdf":
        return path
    raster = folder / "raster-source"
    raster.mkdir(exist_ok=True)
    images_to_pdf([source], {"paper": "original", "dpi": 180}, raster)
    return raster / "result.pdf"


def read_scan(path, page, workspace, language, searchable=False):
    from reportlab.pdfgen.canvas import Canvas
    from tesserocr import PyTessBaseAPI, PSM, RIL, iterate_level

    image = render_page(path, page, 180).convert("RGB")
    data = os.environ.get("TESSDATA_PREFIX")
    if not data:
        raise ToolError("FILE_MODULE_MISSING")
    layer = workspace / f"ocr-{page + 1}.pdf"
    low_confidence = 0
    with PyTessBaseAPI(path=data, lang=language, psm=PSM.AUTO) as api:
        api.SetImage(image)
        api.SetSourceResolution(180)
        api.Recognize()
        text = api.GetUTF8Text().strip()
        if text:
            words = [(word.GetUTF8Text(RIL.WORD), word.BoundingBox(RIL.WORD), word.Confidence(RIL.WORD))
                     for word in iterate_level(api.GetIterator(), RIL.WORD)]
            low_confidence = sum(confidence < 65 for _, _, confidence in words)
            if searchable:
                pdf = Canvas(str(layer), pagesize=image.size, pageCompression=1)
                for value, box, _ in words:
                    if not value or box is None:
                        continue
                    left, top, right, bottom = box
                    font_size = max(1, bottom - top)
                    line = pdf.beginText(left, image.height - bottom + font_size * 0.15)
                    line.setFont("Helvetica", font_size)
                    line.setTextRenderMode(3)
                    expected = pdf.stringWidth(value, "Helvetica", font_size)
                    if expected:
                        line.setHorizScale((right - left) / expected * 100)
                    line.textOut(value + " ")
                    pdf.drawText(line)
                pdf.save()
    return text, low_confidence, layer


def ocr_file(source, options, folder):
    _, name = source
    path = editable_input(source, folder)
    reader = open_pdf(path)
    target = options.get("format", "txt")
    if target == "pdf" and has_signed_values(reader):
        raise ToolError("FILE_SIGNED_PDF")
    indices = selected_pages(options, len(reader.pages))
    writer = PdfWriter(clone_from=reader) if target == "pdf" else None
    text = []
    uncertain = 0
    for index in sorted(set(indices)):
        page = reader.pages[index]
        native = page.extract_text().strip()
        if native:
            text.append(f"[{index + 1}]\n{native}")
            continue
        found, low, source_layer = read_scan(path, index, folder, options.get("language", "fra+eng"), searchable=bool(writer))
        uncertain += low
        if not found:
            continue
        text.append(f"[{index + 1}]\n{found}")
        if writer:
            page = writer.pages[index]
            page.transfer_rotation_to_content()
            layer = PdfReader(source_layer).pages[0]
            transform = Transformation().scale(float(page.cropbox.width / layer.mediabox.width),
                                               float(page.cropbox.height / layer.mediabox.height))
            transform = transform.translate(float(page.cropbox.left), float(page.cropbox.bottom))
            page.merge_transformed_page(layer, transform)
    if not text:
        raise ToolError("FILE_NO_TEXT")
    warnings = ["FILE_OCR_REVIEW"] if uncertain else []
    destination = folder / f"result.{target}"
    if writer:
        writer.write(destination)
        verified = verify_pdf(destination, len(reader.pages))
        if not any(verified.pages[index].extract_text().strip() for index in indices):
            raise ToolError("FILE_VERIFY_FAILED")
    else:
        destination.write_text("\n\n".join(text), encoding="utf-8")
    return [report(destination, f"{Path(name).stem}-ocr.{target}", warnings, pages=len(indices), uncertainWords=uncertain)]


def read_layout(path, pages, locale):
    os.environ["HF_HUB_OFFLINE"] = "1"
    from docling.datamodel.base_models import ConversionStatus, InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, TesseractOcrOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    artifacts = Path(os.environ["ANYTHINGPDF_LAYOUT_MODELS"])
    if not artifacts.is_dir() or not any(artifacts.iterdir()):
        raise ToolError("FILE_MODULE_MISSING")
    options = PdfPipelineOptions(
        artifacts_path=artifacts, do_ocr=True, do_table_structure=True, enable_remote_services=False,
        generate_page_images=True, generate_picture_images=True, images_scale=1.6,
        ocr_options=TesseractOcrOptions(path=os.environ.get("TESSDATA_PREFIX"),
                                       lang=["fra", "eng"] if locale == "fr" else ["eng", "fra"]),
    )
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    params = {"page_range": (min(pages), max(pages))} if pages else {}
    result = converter.convert(path, **params)
    if result.status != ConversionStatus.SUCCESS:
        raise ToolError("FILE_VERIFY_FAILED")
    return result.document


def layout_items(document, pages):
    for item, _ in document.iterate_items():
        provenance = item.prov[0] if getattr(item, "prov", None) else None
        if provenance and (not pages or provenance.page_no in pages):
            yield item, provenance.page_no


def table_rows(table, document):
    frame = table.export_to_dataframe(doc=document)
    return [frame.columns.tolist(), *frame.fillna("").values.tolist()]


def grid_table(image, table, page_height, page_width, locale):
    """Read an intact ruled grid a cell at a time when page OCR misses its cells."""
    import cv2
    import numpy as np
    from tesserocr import PSM, PyTessBaseAPI

    box = table.prov[0].bbox.to_top_left_origin(page_height)
    x1, x2 = (round(value * image.width / page_width) for value in (box.l, box.r))
    y1, y2 = (round(value * image.height / page_height) for value in (box.t, box.b))
    padding = max(10, min(40, (x2 - x1) // 20))
    region = image.crop((max(0, x1 - padding), max(0, y1 - padding),
                         min(image.width, x2 + padding), min(image.height, y2 + padding)))
    width, height = region.size
    if min(width, height) < 30:
        return None
    _, ink = cv2.threshold(np.asarray(region), 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)

    def rules(kernel, axis, minimum):
        mask = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones(kernel, dtype=np.uint8))
        hits = np.flatnonzero(np.count_nonzero(mask, axis=axis) >= minimum)
        if not len(hits):
            return []
        runs = np.split(hits, np.flatnonzero(np.diff(hits) > 1) + 1)
        return [int(run[len(run) // 2]) for run in runs]

    columns = rules((max(16, height // 7), 1), 0, 0.7 * height)
    lines = rules((1, max(20, width // 7)), 1, 0.7 * width)
    cell_count = (len(columns) - 1) * (len(lines) - 1)
    if min(len(columns), len(lines)) < 3 or cell_count > 400 or min(np.diff(columns).min(), np.diff(lines).min()) < 14:
        return None
    rows = []
    unsure = False
    language = "fra+eng" if locale == "fr" else "eng+fra"
    with PyTessBaseAPI(path=os.environ["TESSDATA_PREFIX"], lang=language, psm=PSM.SINGLE_BLOCK) as api:
        for top, bottom in zip(lines, lines[1:]):
            row = []
            for left, right in zip(columns, columns[1:]):
                cell = region.crop((left + 4, top + 4, right - 4, bottom - 4))
                api.SetImage(cell)
                api.SetSourceResolution(240)
                value = api.GetUTF8Text().strip()
                unsure |= bool(value) and api.MeanTextConf() < 65
                row.append(value)
            rows.append(row)
    return rows, unsure


def reconstructed_docx(document, items, output, translate=None):
    from docx import Document
    from docx.shared import Inches
    result = Document()
    previous_page = None
    for item, page in items:
        if previous_page is not None and page != previous_page:
            result.add_page_break()
        previous_page = page
        text = getattr(item, "text", "").strip()
        label = item.label.value
        if label == "table":
            rows = table_rows(item, document)
            if not rows or not rows[0]:
                continue
            table = result.add_table(rows=0, cols=len(rows[0]))
            table.style = "Table Grid"
            for row in rows:
                for cell, value in zip(table.add_row().cells, row):
                    content = str(value)
                    cell.text = translate(content) if translate else content
        elif label == "picture":
            picture = item.get_image(document)
            if picture:
                stream = io.BytesIO()
                picture.save(stream, "PNG")
                stream.seek(0)
                result.add_picture(stream, width=Inches(min(6.2, picture.width / 115)))
        elif text:
            translated = translate(text) if translate else text
            if label in ("section_header", "title"):
                result.add_heading(translated, level=0 if label == "title" else 1)
            else:
                result.add_paragraph(translated, style="List Bullet" if label == "list_item" else None)
    if not result.paragraphs and not result.tables:
        raise ToolError("FILE_NO_TEXT")
    result.save(output)


def reconstructed_slides(document, items, output):
    from pptx import Presentation
    from pptx.enum.text import MSO_AUTO_SIZE
    from pptx.util import Inches, Pt
    result = Presentation()
    first = document.pages[items[0][1]].size
    result.slide_width, result.slide_height = Inches(10), Inches(max(1, min(40, 10 * first.height / first.width)))
    slides = {}
    for item, number in items:
        if number not in slides:
            slides[number] = result.slides.add_slide(result.slide_layouts[6])
        slide = slides[number]
        size = document.pages[number].size
        area = item.prov[0].bbox.to_top_left_origin(size.height)
        x = int(area.l / size.width * result.slide_width)
        y = int(area.t / size.height * result.slide_height)
        width = max(Inches(0.15), int((area.r - area.l) / size.width * result.slide_width))
        height = max(Inches(0.16), int((area.b - area.t) / size.height * result.slide_height))
        text = getattr(item, "text", "").strip()
        if item.label.value == "table":
            rows = table_rows(item, document)
            if rows and rows[0]:
                table = slide.shapes.add_table(len(rows), len(rows[0]), x, y, width, height).table
                for row_number, row in enumerate(rows):
                    for column, value in enumerate(row):
                        table.cell(row_number, column).text = str(value)
        elif item.label.value == "picture":
            picture = item.get_image(document)
            if picture:
                stream = io.BytesIO()
                picture.save(stream, "PNG")
                stream.seek(0)
                slide.shapes.add_picture(stream, x, y, width, height)
        elif text:
            frame = slide.shapes.add_textbox(x, y, width, height).text_frame
            frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
            frame.word_wrap = True
            frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
            frame.text = text
            for paragraph in frame.paragraphs:
                paragraph.font.size = Pt(max(7, min(24, height / 12700 * 0.72)))
    result.save(output)
    if len(Presentation(output).slides) != len(slides):
        raise ToolError("FILE_VERIFY_FAILED")


def reconstruct(source, options, folder, locale):
    path = editable_input(source, folder)
    count = len(open_pdf(path).pages)
    pages = [number + 1 for number in selected_pages(options, count)]
    document = read_layout(path, pages, locale)
    items = list(layout_items(document, pages))
    if not items:
        raise ToolError("FILE_NO_TEXT")
    target = options["format"]
    destination = folder / f"result.{target}"
    warnings = ["FILE_LAYOUT_APPROXIMATE"]
    details = {"pages": len(set(pages))}
    if target in ("xlsx", "csv"):
        reader = open_pdf(path)

        @lru_cache(maxsize=2)
        def raster_page(page):
            if reader.pages[page - 1].extract_text().strip():
                return None
            return render_page(path, page - 1, 240).convert("L")

        tables = []
        for item, page in items:
            if item.label.value != "table":
                continue
            rows = table_rows(item, document)
            image = raster_page(page)
            dimensions = document.pages[page].size
            if image is not None and dimensions is not None:
                grid = grid_table(image, item, dimensions.height, dimensions.width, locale)
                if grid and sum(bool(value) for row in grid[0] for value in row) > sum(bool(value) for row in rows for value in row):
                    rows, unsure = grid
                    if unsure and "FILE_OCR_REVIEW" not in warnings:
                        warnings.append("FILE_OCR_REVIEW")
            tables.append(rows)
        tables = [table for table in tables if table and table[0]]
        if not tables:
            raise ToolError("FILE_NO_TABLES")
        if target == "xlsx":
            write_sheets(destination, [(f"Table {index}", rows) for index, rows in enumerate(tables, 1)])
            return [report(destination, f"{Path(source[1]).stem}.xlsx", warnings,
                           rows=sum(len(rows) - 1 for rows in tables), sheets=len(tables), table=preview_rows(tables[0]))]
        outputs = []
        for index, rows in enumerate(tables, 1):
            destination = folder / f"table-{index:03}.{target}"
            with destination.open("w", encoding="utf-8-sig", newline="") as stream:
                csv.writer(stream).writerows(
                    [("'" + str(value)) if str(value).lstrip().startswith(("=", "+", "-", "@")) else value for value in row]
                    for row in rows)
            outputs.append(report(destination, f"{Path(source[1]).stem}-{destination.name}", warnings,
                                  rows=len(rows) - 1, table=preview_rows(rows)))
        return outputs
    if target == "docx":
        reconstructed_docx(document, items, destination)
    elif target == "pptx":
        reconstructed_slides(document, items, destination)
    elif target == "md" and len(pages) == count:
        destination.write_text(document.export_to_markdown(), encoding="utf-8")
    else:
        lines = [getattr(item, "text", "") for item, _ in items]
        destination.write_text("\n\n".join(line for line in lines if line), encoding="utf-8")
    details.update(verify_office(destination, target))
    return [report(destination, f"{Path(source[1]).stem}.{target}", warnings, **details)]


MONEY = re.compile(r"(?<!\w)(?:\d{1,3}(?:[ \u00a0\u202f.,]\d{3})+|\d+)[,.]\d{2}(?!\d)")
DATE = re.compile(r"\b(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b")
INVOICE_NUMBER = re.compile(r"(?:facture|invoice)\s*(?:n[°o.]|#|no\.?|number|numéro)\s*[: -]*([\w/-]+)", re.I)


def money_value(raw):
    decimal = raw.rfind(",") > raw.rfind(".")
    normalized = re.sub(r"[ \u00a0\u202f]", "", raw)
    return Decimal(normalized.replace(".", "").replace(",", ".") if decimal else normalized.replace(",", ""))


def invoice_data(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    values = {}
    for line in lines:
        tags = {
            "net": r"\b(?:total\s+(?:h\.?t\.?|hors taxe)|subtotal|net total|montant\s+ht)\b",
            "tax": r"\b(?:tva|vat|total taxe)\b",
            "gross": r"\b(?:ttc|total due|grand total|net à payer|amount due|total payable)\b",
        }
        amounts = MONEY.findall(line)
        if not amounts:
            continue
        for key, tag in tags.items():
            if re.search(tag, line, re.I) and key not in values:
                try:
                    values[key] = money_value(amounts[-1])
                except InvalidOperation:
                    pass
    seller = next((match[1].strip() for line in lines if (match := re.match(r"(?:fournisseur|vendeur|supplier|seller)\s*:\s*(.+)", line, re.I))), "")
    number = INVOICE_NUMBER.search(text)
    date = next((DATE.search(line) for line in lines if re.search(r"\b(?:date de facture|date d’émission|invoice date|issue date|date)\b", line, re.I) and DATE.search(line)), None)
    if not seller:
        seller = next((line for line in lines[:6] if re.search(r"[A-Za-z]{3}", line) and not re.search(r"facture|invoice|date", line, re.I)), "")
    complete = len(values) == 3 and abs(values["net"] + values["tax"] - values["gross"]) <= Decimal("0.02")
    return seller, number[1] if number else "", date[0] if date else "", values, complete


def invoices(sources, folder, locale):
    french = locale == "fr"
    rows = [[
        "Fichier", "Fournisseur", "Numéro", "Date", "HT", "TVA", "TTC", "Contrôle",
    ] if french else ["File", "Supplier", "Number", "Date", "Net", "Tax", "Gross", "Review"]]
    hashes = set()
    identifiers = set()
    for index, (path, name) in enumerate(sources, 1):
        state = []
        try:
            with path.open("rb") as stream:
                signature = sha256()
                for piece in iter(lambda: stream.read(1024 * 1024), b""):
                    signature.update(piece)
            digest = signature.hexdigest()
            if digest in hashes:
                rows.append([name, "", "", "", None, None, None, "Doublon exact" if french else "Exact duplicate"])
                continue
            hashes.add(digest)
            reader = open_pdf(path)
            pages = []
            for page_number, page in enumerate(reader.pages):
                text = page.extract_text()
                if not text.strip():
                    work = folder / f"invoice-{index}"
                    work.mkdir(exist_ok=True)
                    text, low, _ = read_scan(path, page_number, work, "fra+eng")
                    if low:
                        state.append("OCR à relire" if french else "Review OCR")
                pages.append(text)
            seller, number, date, values, complete = invoice_data("\n".join(pages))
            identifier = (seller.casefold(), number.casefold())
            if seller and number and identifier in identifiers:
                state.append("Doublon probable" if french else "Likely duplicate")
            identifiers.add(identifier)
            if not complete or not date or not seller:
                state.append("Données à vérifier" if french else "Review data")
            rows.append([name, seller, number, date, *(float(values[key]) if key in values else None for key in ("net", "tax", "gross")),
                         "; ".join(dict.fromkeys(state))])
        except (OSError, ValueError, ToolError):
            rows.append([name, "", "", "", None, None, None, "Lecture impossible" if french else "Could not read file"])
    destination = folder / "factures.xlsx"
    write_xlsx(destination, rows, title="Factures" if french else "Invoices")
    warnings = ["FILE_INVOICE_REVIEW"] if any(row[-1] for row in rows[1:]) else []
    return [report(destination, "factures.xlsx" if french else "invoices.xlsx", warnings,
                   rows=len(rows) - 1, table=preview_rows(rows))]


def translate_docx(path, output, convert):
    from docx import Document
    from docx.oxml.ns import qn
    from docx.parts.hdrftr import FooterPart, HeaderPart

    document = Document(path)
    text_tag, run_tag, paragraph_tag = (qn(f"w:{tag}") for tag in ("t", "r", "p"))
    field_tag, field_type = qn("w:fldChar"), qn("w:fldCharType")
    simple_field, properties, space = qn("w:fldSimple"), qn("w:rPr"), qn("xml:space")

    def translate_paragraph(paragraph):
        pending = []
        previous = None
        field_depth = 0

        def flush():
            if not pending:
                return
            original = "".join(node.text or "" for node in pending)
            translated = convert(original)
            if translated != original:
                pending[0].text = translated
                pending[0].set(space, "preserve")
                for node in pending[1:]:
                    node.text = ""
            pending.clear()

        for run in paragraph.iterdescendants(run_tag):
            if next(run.iterancestors(paragraph_tag), None) is not paragraph:
                continue
            if next(run.iterancestors(simple_field), None) is not None:
                flush()
                continue
            style = run.rPr.xml if run.rPr is not None else None
            key = (run.getparent(), style)
            if previous != key:
                flush()
                previous = key
            for child in run:
                if child.tag == text_tag and not field_depth:
                    pending.append(child)
                elif child.tag != properties:
                    flush()
                    if child.tag == field_tag and child.get(field_type) == "begin":
                        field_depth += 1
                    elif child.tag == field_tag and child.get(field_type) == "end":
                        field_depth = max(0, field_depth - 1)
        flush()

    parts = [document.part, *(part for part in document.part.package.parts if isinstance(part, (HeaderPart, FooterPart)))]
    for part in parts:
        for paragraph in part.element.iter(paragraph_tag):
            translate_paragraph(paragraph)
    document.save(output)


def translate(source, options, folder, locale):
    target = options["to"]
    origin = options.get("from", "en" if target == "fr" else "fr")
    if origin == target:
        raise ToolError("FILE_PLAN_INVALID")
    packages = Path(os.environ["ARGOS_PACKAGES_DIR"])
    model = packages / f"translate-{origin}_{target}-1_9" / "minisbd" / f"{origin}.onnx"
    if not model.is_file():
        raise ToolError("FILE_MODULE_MISSING")
    os.environ.update({"ARGOS_CHUNK_TYPE": "MINISBD", "ARGOS_MODEL_PROVIDER": "OPENNMT", "ARGOS_DEVICE_TYPE": "cpu",
                       "ARGOS_INTRA_THREADS": "4",
                       "XDG_CONFIG_HOME": str(folder), "XDG_DATA_HOME": str(folder), "XDG_CACHE_HOME": str(folder)})
    from argostranslate import translate as argos
    languages = argos.get_installed_languages()
    left = next((language for language in languages if language.code == origin), None)
    right = next((language for language in languages if language.code == target), None)
    if not left or not right:
        raise ToolError("FILE_MODULE_MISSING")
    translation = left.get_translation(right)
    unchecked_numbers = False

    def numbers(text):
        text = re.sub(r"(?<=\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))", "", text)
        return Counter(number.replace(",", ".") for number in re.findall(r"[+−-]?\d+(?:[,.]\d+)*", text))

    @lru_cache(maxsize=1024)
    def convert(value):
        nonlocal unchecked_numbers
        body = value.strip()
        if not body or not re.search(r"[^\W\d_]", body):
            return value
        translated = translation.translate(body).strip()
        if not translated or numbers(body) != numbers(translated):
            unchecked_numbers = True
            return value
        return value[:len(value) - len(value.lstrip())] + translated + value[len(value.rstrip()):]

    path, name = source
    docx = folder / "translated.docx"
    if path.suffix.lower() in (".doc", ".odt", ".rtf"):
        path = render_office(path, folder / "source.docx", folder)
    if path.suffix.lower() == ".docx":
        translate_docx(path, docx, convert)
    elif path.suffix.lower() == ".pdf":
        document = read_layout(path, None, locale)
        reconstructed_docx(document, list(layout_items(document, None)), docx, translate=convert)
    else:
        raise ToolError("FILE_UNSUPPORTED")
    wanted = options.get("format", "both")
    warnings = ["FILE_LAYOUT_APPROXIMATE"]
    if unchecked_numbers:
        warnings.append("FILE_TRANSLATION_REVIEW")
    outputs = []
    if wanted in ("docx", "both"):
        verify_office(docx, "docx")
        outputs.append(report(docx, f"{Path(name).stem}-{target}.docx", warnings))
    if wanted in ("pdf", "both"):
        pdf = render_office(docx, folder / "translated.pdf", folder)
        outputs.append(report(pdf, f"{Path(name).stem}-{target}.pdf", warnings, **verify_office(pdf, "pdf")))
    return outputs


def extract(operation, sources, options, folder, locale):
    if operation == "document_ocr":
        return ocr_file(sources[0], options, folder)
    if operation == "invoice_extract":
        return invoices(sources, folder, locale)
    if operation == "document_translate":
        return translate(sources[0], options, folder, locale)
    return reconstruct(sources[0], options, folder, locale)
