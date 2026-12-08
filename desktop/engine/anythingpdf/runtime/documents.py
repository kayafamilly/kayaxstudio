"""Local image and PDF transformations used by AnythingPDF."""

import io
import os
from pathlib import Path
import subprocess

from PIL import Image, ImageOps, ImageSequence
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

IMAGE_PIXELS = 80_000_000
Image.MAX_IMAGE_PIXELS = IMAGE_PIXELS
ENCODERS = {"jpg": "JPEG", "png": "PNG", "webp": "WEBP", "avif": "AVIF",
            "tiff": "TIFF", "gif": "GIF", "bmp": "BMP"}


class ToolError(Exception):
    """A machine-readable error that is safe to send to the renderer."""


def report(path, name, warnings=(), **details):
    return {"file": path.name, "name": name, "warnings": list(warnings), "details": details}


def open_image(path):
    if path.suffix.lower() in (".heic", ".heif"):
        from pillow_heif import register_heif_opener
        register_heif_opener()
    if path.suffix.lower() == ".svg":
        from defusedxml.ElementTree import parse
        from tempfile import TemporaryDirectory
        document = parse(path)
        for element in document.iter():
            for key, value in element.attrib.items():
                if (key == "href" or key.endswith("}href")) and not value.startswith(("#", "data:image/png;", "data:image/jpeg;")):
                    raise ToolError("FILE_SVG_EXTERNAL_RESOURCE")
        with TemporaryDirectory(prefix="anythingpdf-svg-") as scratch:
            rendered = Path(scratch) / "render.png"
            subprocess.run([os.environ["ANYTHINGPDF_RESVG"], str(path), str(rendered)],
                           check=True, capture_output=True, timeout=30)
            return open_image(rendered)
    with Image.open(path) as original:
        if original.width * original.height > IMAGE_PIXELS:
            raise ToolError("FILE_IMAGE_TOO_LARGE")
        image = ImageOps.exif_transpose(original).copy()
        image.info["anythingpdf_frames"] = getattr(original, "n_frames", 1)
        return image


def without_alpha(image, background="white"):
    rgba = image.convert("RGBA")
    clean = Image.new("RGB", rgba.size, background)
    clean.paste(rgba, mask=rgba.getchannel("A"))
    return clean


def save_image(image, destination, format_name, quality=88, metadata=False, background="white", dpi=None):
    original = image
    if format_name in ("jpg", "bmp"):
        image = without_alpha(image, background)
    elif image.mode not in ("RGB", "RGBA", "L"):
        image = image.convert("RGBA" if "transparency" in image.info or "A" in image.getbands() else "RGB")
    clean = image.copy()
    clean.info.clear()
    settings = {}
    if metadata:
        settings = {key: original.info[key] for key in ("exif", "icc_profile", "dpi") if key in original.info}
    elif "icc_profile" in original.info:
        # Colour profiles are independent of EXIF and required for colour fidelity.
        settings["icc_profile"] = original.info["icc_profile"]
    if dpi:
        settings["dpi"] = (dpi, dpi)
    if format_name in ("jpg", "webp", "avif"):
        settings.update(quality=quality)
    if format_name == "jpg":
        settings.update(optimize=True, progressive=True)
    elif format_name == "png":
        settings["optimize"] = True
    elif format_name == "tiff":
        settings["compression"] = "tiff_lzw"
    clean.save(destination, format=ENCODERS[format_name], **settings)


def resize_image(image, options):
    width, height = options.get("width"), options.get("height")
    unit = options.get("unit", "px")
    dpi = options.get("dpi")
    if unit == "percent":
        if width is None or height is None:
            width = height = width or height
        width, height = image.width * width / 100, image.height * height / 100
    elif unit in ("cm", "mm"):
        ratio = dpi / (2.54 if unit == "cm" else 25.4)
        width, height = (width * ratio if width else None), (height * ratio if height else None)
    width = width or height * image.width / image.height
    height = height or width * image.height / image.width
    target = (max(1, round(width)), max(1, round(height)))
    if target[0] * target[1] > IMAGE_PIXELS:
        raise ToolError("FILE_IMAGE_TOO_LARGE")
    if options.get("fit") == "stretch":
        result = image.resize(target, Image.Resampling.LANCZOS)
    elif options.get("fit") == "cover":
        result = ImageOps.fit(image, target, Image.Resampling.LANCZOS)
    else:
        result = ImageOps.contain(image, target, Image.Resampling.LANCZOS)
    return result


def scan_image(image, options):
    import cv2
    import numpy as np

    warnings = []
    pixels = np.asarray(without_alpha(image))
    gray = cv2.cvtColor(pixels, cv2.COLOR_RGB2GRAY)
    if options.get("straighten", True):
        ratio = min(1, 1200 / max(gray.shape))
        small = cv2.resize(gray, None, fx=ratio, fy=ratio)
        edges = cv2.Canny(cv2.GaussianBlur(small, (5, 5), 0), 50, 150)
        edges = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        quad = None
        for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:10]:
            if cv2.contourArea(contour) < small.size * 0.15:
                break
            approx = cv2.approxPolyDP(contour, 0.02 * cv2.arcLength(contour, True), True)
            if len(approx) == 4 and cv2.isContourConvex(approx):
                quad = approx.reshape(4, 2).astype(np.float32) / ratio
                break
        if quad is None:
            warnings.append("FILE_NO_DOCUMENT_BORDER")
        else:
            order = np.argsort(quad[:, 1])
            top = sorted(quad[order[:2]], key=lambda point: point[0])
            bottom = sorted(quad[order[2:]], key=lambda point: point[0], reverse=True)
            tl, tr, br, bl = top + bottom
            width = round(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
            height = round(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
            source = np.array([tl, tr, br, bl], dtype=np.float32)
            target = np.array([[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]], dtype=np.float32)
            if min(width, height) >= 20 and width * height <= IMAGE_PIXELS:
                pixels = cv2.warpPerspective(pixels, cv2.getPerspectiveTransform(source, target), (width, height))
    mode = options.get("mode", "color")
    if mode == "grayscale":
        pixels = cv2.cvtColor(pixels, cv2.COLOR_RGB2GRAY)
    elif mode == "blackwhite":
        gray = cv2.cvtColor(pixels, cv2.COLOR_RGB2GRAY)
        pixels = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 12)
    return ImageOps.autocontrast(Image.fromarray(pixels), cutoff=0.5), warnings


def transform_image(operation, source, options, folder):
    path, name = source
    format_name = options.get("format", path.suffix.lower().lstrip("."))
    format_name = {"jpeg": "jpg", "tif": "tiff"}.get(format_name, format_name)
    if format_name not in ENCODERS or format_name == "gif" and operation != "image_convert":
        format_name = "png"
    image = open_image(path)
    warnings = ["FILE_FIRST_FRAME"] if image.info["anythingpdf_frames"] > 1 else []
    if operation == "image_resize":
        image = resize_image(image, options)
    elif operation == "image_crop":
        x, y, width, height = map(round, options["box"])
        if x + width > image.width or y + height > image.height:
            raise ToolError("FILE_CROP_OUTSIDE")
        image = image.crop((x, y, x + width, y + height))
    elif operation == "image_rotate":
        image = image.rotate(-options["degrees"], expand=True)
    elif operation == "image_scan":
        image, scan_warnings = scan_image(image, options)
        warnings.extend(scan_warnings)
        format_name = "png"
    destination = folder / f"result.{format_name}"
    target = options.get("maxBytes")
    quality = options.get("quality", 88)
    keep = options.get("keepMetadata", False)
    save_image(image, destination, format_name, quality, keep, options.get("background", "white"), options.get("dpi"))
    if target and destination.stat().st_size > target:
        best = destination.read_bytes()
        for scale in ([1, 0.85, 0.7, 0.55, 0.4, 0.28, 0.2] if options.get("allowResize") else [1]):
            candidate = image if scale == 1 else image.resize(
                (max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)
            levels = sorted({quality, min(quality, 78), min(quality, 65), min(quality, 55), min(quality, 45), min(quality, 35)}, reverse=True)
            for level in (levels if format_name in ("jpg", "webp", "avif") else [quality]):
                save_image(candidate, destination, format_name, level)
                data = destination.read_bytes()
                if len(data) < len(best):
                    best = data
                if len(data) <= target:
                    break
            if len(best) <= target:
                break
        destination.write_bytes(best)
        if len(best) > target:
            warnings.append("FILE_TARGET_EXCEEDED")
    with Image.open(destination) as verified:
        verified.load()
        return [report(destination, f"{Path(name).stem}-{operation.removeprefix('image_')}.{format_name}",
                       warnings, width=verified.width, height=verified.height)]


def open_pdf(path, password=None, forgiving=False):
    reader = PdfReader(path, strict=not forgiving)
    if reader.is_encrypted and (password is None or not reader.decrypt(password)):
        raise ToolError("FILE_PASSWORD_REQUIRED")
    return reader


def selected_pages(options, page_count):
    numbers = options.get("pages", range(1, page_count + 1))
    if not numbers or any(page > page_count for page in numbers):
        raise ToolError("FILE_PAGE_OUTSIDE")
    return [page - 1 for page in numbers]


def verify_pdf(path, expected, password=None):
    reader = open_pdf(path, password)
    if len(reader.pages) != expected or any(not page.mediabox.width or not page.mediabox.height for page in reader.pages):
        raise ToolError("FILE_VERIFY_FAILED")
    return reader


def pdf_frames(sources):
    for path, _ in sources:
        if path.suffix.lower() not in (".tiff", ".tif"):
            yield open_image(path)
            continue
        with Image.open(path) as document:
            for frame in ImageSequence.Iterator(document):
                if frame.width * frame.height > IMAGE_PIXELS:
                    raise ToolError("FILE_IMAGE_TOO_LARGE")
                yield ImageOps.exif_transpose(frame)


def write_image_pdf(sources, destination, paper, dpi, quality, max_pixels):
    document = canvas.Canvas(str(destination), pageCompression=1)
    pages = 0
    first_frame_only = False
    for frame in pdf_frames(sources):
        first_frame_only |= frame.info.get("anythingpdf_frames", 1) > 1
        image = without_alpha(frame)
        original_width, original_height = image.size
        if max_pixels:
            image.thumbnail((max_pixels, max_pixels), Image.Resampling.LANCZOS)
        sizes = {"a4": (595.28, 841.89), "a5": (419.53, 595.28), "letter": (612, 792)}
        page = sizes.get(paper, (max(1, original_width * 72 / dpi), max(1, original_height * 72 / dpi)))
        document.setPageSize(page)
        available = (page[0] - 36, page[1] - 36) if paper in sizes else page
        ratio = min(available[0] / image.width, available[1] / image.height)
        width, height = image.width * ratio, image.height * ratio
        content = io.BytesIO()
        image.save(content, format="JPEG", optimize=True, quality=quality)
        content.seek(0)
        document.drawImage(ImageReader(content), (page[0] - width) / 2, (page[1] - height) / 2, width, height)
        document.showPage()
        pages += 1
    document.save()
    return pages, first_frame_only


def images_to_pdf(sources, options, folder):
    destination = folder / "result.pdf"
    target = options.get("maxBytes")
    warnings = []
    dpi = options.get("dpi", 150)
    paper = options.get("paper", "a4")
    best = None
    for quality, pixels in [(92, None), (84, 2400), (78, 1900), (70, 1600), (60, 1320), (49, 1080)] if target else [(92, None)]:
        pages, first_frame_only = write_image_pdf(sources, destination, paper, dpi, quality, pixels)
        data = destination.read_bytes()
        if best is None or len(data) < len(best):
            best = data
        if not target or len(best) <= target:
            break
    destination.write_bytes(best)
    verify_pdf(destination, pages)
    if first_frame_only:
        warnings.append("FILE_FIRST_FRAME")
    if target and len(best) > target:
        warnings.append("FILE_TARGET_EXCEEDED")
    return [report(destination, "images.pdf", warnings, pages=pages)]


def render_page(pdf, index, dpi):
    from pypdfium2 import PdfDocument
    with PdfDocument(pdf) as document:
        page = document[index]
        try:
            width, height = page.get_size()
            scale = min(dpi / 72, (IMAGE_PIXELS / (width * height)) ** 0.5)
            bitmap = page.render(scale=scale)
            try:
                return bitmap.to_pil().copy()
            finally:
                bitmap.close()
        finally:
            page.close()


def page_artifacts(operation, reader, path, name, options, folder):
    outputs = []
    stem = Path(name).stem
    indices = selected_pages(options, len(reader.pages))
    for index in indices:
        if operation == "pdf_to_images":
            format_name = options.get("format", "png")
            result = folder / f"page-{index + 1:04}.{format_name}"
            image = render_page(path, index, options.get("dpi", 150))
            save_image(image, result, format_name, 93)
            outputs.append(report(result, f"{stem}-{result.name}", width=image.width, height=image.height))
        else:
            for item, embedded in enumerate(reader.pages[index].images, 1):
                if embedded.image is None:
                    continue
                result = folder / f"page-{index + 1:04}-image-{item:03}.png"
                save_image(embedded.image, result, "png")
                outputs.append(report(result, f"{stem}-{result.name}", width=embedded.image.width, height=embedded.image.height))
    if not outputs:
        raise ToolError("FILE_NO_IMAGES")
    return outputs


def has_signed_values(reader):
    return any(field.get("/FT") == "/Sig" and field.get("/V")
               for field in (reader.get_fields() or {}).values())


def overlay_page(page, text, watermark=False):
    page.transfer_rotation_to_content()
    width, height = float(page.cropbox.width), float(page.cropbox.height)
    stream = io.BytesIO()
    drawing = canvas.Canvas(stream, pagesize=(width, height))
    if watermark:
        drawing.setFillColorRGB(0.35, 0.35, 0.35, alpha=0.32)
        drawing.translate(width / 2, height / 2)
        drawing.rotate(35)
        drawing.setFont("Helvetica-Bold", max(9, min(42, width * 0.9 / max(1, len(text) * 0.55))))
        drawing.drawCentredString(0, 0, text)
    else:
        drawing.setFont("Helvetica", 9)
        drawing.drawCentredString(width / 2, 14, text)
    drawing.save()
    from pypdf import Transformation
    overlay = PdfReader(stream).pages[0]
    page.merge_transformed_page(overlay, Transformation().translate(float(page.cropbox.left), float(page.cropbox.bottom)))


def annotate(writer, indices, options):
    from pypdf.annotations import FreeText, Text
    for index in set(indices):
        page = writer.pages[index]
        x, y, width, height = options.get("box", [18, 25, 115, 30])
        if x + width > page.cropbox.width or y + height > page.cropbox.height:
            raise ToolError("FILE_CROP_OUTSIDE")
        left = float(page.cropbox.left) + x
        top = float(page.cropbox.top) - y
        rect = left, top - height, left + width, top
        label = options["text"]
        annotation = (FreeText(text=label, rect=rect, font_size="10pt") if options.get("kind") == "text"
                      else Text(text=label, rect=rect, open=False))
        writer.add_annotation(page_number=index, annotation=annotation)


def compare_pdfs(sources, folder):
    import difflib
    from PIL import ImageChops, ImageDraw
    if len(sources) != 2:
        raise ToolError("FILE_COMPARE_NEEDS_TWO")
    before, after = [open_pdf(path) for path, _ in sources]
    result = folder / "comparison.txt"
    lines = [f"{sources[0][1]} → {sources[1][1]}", f"{len(before.pages)} → {len(after.pages)}"]
    different = 0
    comparison = []
    for index, (left, right) in enumerate(zip(before.pages, after.pages)):
        old = render_page(sources[0][0], index, 72).convert("RGB")
        new = render_page(sources[1][0], index, 72).convert("RGB")
        a, b = left.extract_text(), right.extract_text()
        if old.size != new.size or ImageChops.difference(old, new).getbbox() or a != b:
            different += 1
            lines += ["", f"Page {index + 1}", *difflib.unified_diff(a.splitlines(), b.splitlines(), lineterm="")]
            if len(comparison) < 12:
                old.thumbnail((560, 660), Image.Resampling.LANCZOS)
                new.thumbnail((560, 660), Image.Resampling.LANCZOS)
                pair = Image.new("RGB", (1144, max(old.height, new.height) + 39), "#eeeeee")
                pair.paste(old, (8, 31))
                pair.paste(new, (576, 31))
                guide = ImageDraw.Draw(pair)
                guide.text((8, 10), f"A · {sources[0][1][:70]} · {index + 1}", fill="#252525")
                guide.text((576, 10), f"B · {sources[1][1][:70]} · {index + 1}", fill="#252525")
                image = folder / f"compare-{index + 1:04}.png"
                save_image(pair, image, "png")
                comparison.append(report(image, image.name, width=pair.width, height=pair.height))
    result.write_text("\n".join(lines), encoding="utf-8")
    warnings = ["FILE_COMPARE_PREVIEW_LIMIT"] if different > len(comparison) else []
    return [report(result, "comparaison.txt", warnings, changedPages=different + abs(len(before.pages) - len(after.pages))), *comparison]


def transform_pdf(operation, sources, options, folder, secret=None):
    if operation == "pdf_compare":
        return compare_pdfs(sources, folder)
    path, name = sources[0]
    password = secret if operation == "pdf_unlock" else None
    original_path = path
    repair = os.environ.get("ANYTHINGPDF_QPDF")
    if operation == "pdf_repair" and repair:
        path = folder / "recovered.pdf"
        result = subprocess.run([repair, "--warning-exit-0", str(original_path), str(path)],
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=120)
        if result.returncode or not path.is_file():
            raise ToolError("FILE_PDF_REPAIR_FAILED")
    reader = open_pdf(path, password, forgiving=operation in ("pdf_repair", "pdf_merge"))
    count = len(reader.pages)
    if operation in ("pdf_to_images", "pdf_extract_images"):
        return page_artifacts(operation, reader, path, name, options, folder)
    if has_signed_values(reader):
        raise ToolError("FILE_SIGNED_PDF")
    indices = selected_pages(options, count)
    stem = Path(name).stem
    if operation == "pdf_split":
        size = options.get("groupSize", 1)
        outputs = []
        for position in range(0, len(indices), size):
            group = indices[position:position + size]
            result = folder / f"part-{position // size + 1:04}.pdf"
            writer = PdfWriter()
            writer.append(reader, pages=group)
            writer.write(result)
            verify_pdf(result, len(group))
            outputs.append(report(result, f"{stem}-{result.name}", pages=len(group)))
        return outputs

    destination = folder / "result.pdf"
    writer = PdfWriter(clone_from=reader)
    warnings = []
    if operation == "pdf_merge":
        expected = count
        for next_path, _ in sources[1:]:
            other = open_pdf(next_path)
            if has_signed_values(other):
                raise ToolError("FILE_SIGNED_PDF")
            # Prefix incoming form fields to preserve values across equal field names.
            if other.get_fields():
                other.add_form_topname(f"Document{expected + 1}")
            writer.append(other)
            expected += len(other.pages)
    elif operation == "pdf_pages":
        action = options["action"]
        expected = count
        if action in ("extract", "reorder", "remove", "duplicate"):
            if action == "remove":
                indices = [index for index in range(count) if index not in indices]
            if action == "duplicate":
                indices = [item for index in range(count) for item in ([index, index] if index in indices else [index])]
            if not indices:
                raise ToolError("FILE_PAGE_OUTSIDE")
            writer = PdfWriter()
            writer.append(reader, pages=indices)
            expected = len(indices)
        elif action == "rotate":
            for index in set(indices):
                writer.pages[index].rotate(options.get("degrees", 90))
    else:
        expected = count
        if operation == "pdf_numbers":
            for number, page in enumerate(writer.pages, options.get("start", 1)):
                overlay_page(page, str(number))
        elif operation == "pdf_watermark":
            for index in set(indices):
                overlay_page(writer.pages[index], options["text"], watermark=True)
        elif operation == "pdf_annotate":
            annotate(writer, indices, options)
        elif operation == "pdf_metadata":
            if options.get("clear"):
                writer.metadata = None
                writer.xmp_metadata = None
            else:
                writer.add_metadata({"/" + field.title(): options[field] for field in ("title", "author") if field in options})
        elif operation == "pdf_protect":
            if not secret:
                raise ToolError("FILE_PASSWORD_REQUIRED")
            writer.encrypt(secret, algorithm="AES-256")
            password = secret
        elif operation == "pdf_unlock":
            password = None
        elif operation == "pdf_compress":
            for page in writer.pages:
                page.compress_content_streams(level=9)
            writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
    writer.write(destination)
    result = verify_pdf(destination, expected, password)
    if operation == "pdf_compress":
        target = options.get("maxBytes")
        if target and destination.stat().st_size > target and options.get("quality") != "preserve":
            best = destination.read_bytes()
            recipes = {"high": [(88, 2400), (82, 2100)], "balanced": [(85, 2200), (76, 1800), (67, 1450)],
                       "small": [(80, 2000), (68, 1600), (56, 1280), (45, 1050)]}
            for quality, pixels in recipes[options.get("quality", "balanced")]:
                for page in writer.pages:
                    for embedded in page.images:
                        if embedded.image is None or embedded.image.mode not in ("RGB", "L") or max(embedded.image.size) < 600:
                            continue
                        copy = embedded.image.copy()
                        copy.thumbnail((pixels, pixels), Image.Resampling.LANCZOS)
                        embedded.replace(copy, quality=quality)
                writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
                writer.write(destination)
                data = destination.read_bytes()
                if len(data) < len(best):
                    best = data
                if len(best) <= target:
                    break
                writer = PdfWriter(clone_from=reader)
            destination.write_bytes(best)
        if path.stat().st_size < destination.stat().st_size:
            destination.write_bytes(path.read_bytes())
        result = verify_pdf(destination, count, password)
        for original, output in zip(reader.pages, result.pages):
            if original.extract_text() != output.extract_text() or original.mediabox != output.mediabox:
                raise ToolError("FILE_VERIFY_FAILED")
        if target and destination.stat().st_size > target:
            warnings.append("FILE_TARGET_EXCEEDED")
    elif operation == "pdf_repair":
        warnings.append("FILE_REPAIR_REVIEW")
    output_name = "fusion.pdf" if operation == "pdf_merge" else f"{stem}-{operation.removeprefix('pdf_')}.pdf"
    return [report(destination, output_name, warnings, pages=len(result.pages))]
