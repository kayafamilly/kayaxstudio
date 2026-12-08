"""Local Office conversion using the Store's document engines."""

import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import mkdtemp
from xml.etree.ElementTree import Element, ElementTree, SubElement
from zipfile import BadZipFile, ZipFile

from documents import ToolError, open_pdf, report

WRITER = {"doc", "docx", "odt", "rtf", "txt", "html", "htm", "md", "epub"}
CALC = {"xls", "xlsx", "ods"}
IMPRESS = {"ppt", "pptx", "odp"}
PANDOC_INPUTS = {"docx", "odt", "epub", "md", "html", "htm", "txt"}
PANDOC_OUTPUTS = {"docx", "odt", "epub", "md", "html", "txt"}
TEXT_FORMATS = {"md", "epub", "html", "htm", "txt"}


def call(executable, arguments, folder, timeout=150):
    if not executable:
        raise ToolError("FILE_MODULE_MISSING")
    try:
        subprocess.run([executable, *map(str, arguments)], cwd=folder, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True, timeout=timeout, stdin=subprocess.DEVNULL,
                       creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    except FileNotFoundError as error:
        raise ToolError("FILE_MODULE_MISSING") from error
    except subprocess.TimeoutExpired as error:
        raise ToolError("FILE_TOOL_TIMEOUT") from error
    except subprocess.CalledProcessError as error:
        raise ToolError("FILE_TOOL_FAILED") from error


def render_office(source, destination, folder, pdf_profile=None):
    executable = os.environ.get("ANYTHINGPDF_OFFICE")
    fonts = os.environ.get("ANYTHINGPDF_OFFICE_FONTS")
    if not executable or not fonts or not (Path(fonts) / "AllFonts.js").is_file():
        raise ToolError("FILE_MODULE_MISSING")
    work = Path(mkdtemp(prefix="office-", dir=folder))
    archival = pdf_profile == "pdfa3b"
    output = work / "archival.pdf" if archival else destination
    task = Element("TaskQueueDataConvert")
    parameters = {"m_sFileFrom": source, "m_sFileTo": output, "m_sTempDir": work,
                  "m_sFontDir": fonts, "m_sAllFontsPath": Path(fonts) / "AllFonts.js",
                  "m_bIsPDFA": str(archival).lower()}
    for key, value in parameters.items():
        SubElement(task, key).text = str(value)
    request = work / "convert.xml"
    ElementTree(task).write(request, encoding="utf-8", xml_declaration=True)
    call(executable, [request], work, timeout=8 * 60)
    if not output.is_file() or not output.stat().st_size:
        raise ToolError("FILE_VERIFY_FAILED")
    if archival:
        write_pdfa3(output, destination, work)
    return destination


def write_pdfa3(source, destination, folder):
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, NameObject
    from certification import verify_pdfa

    reader = open_pdf(source)
    metadata = reader.xmp_metadata
    if metadata is None or metadata.pdfaid_part != "2":
        raise ToolError("FILE_VERIFY_FAILED")
    # Keep the embedded fonts and output intent from x2t's archival render.
    # veraPDF checks the finished file against PDF/A-3b before it is returned.
    writer = PdfWriter(clone_from=reader)
    writer.pdf_header = "%PDF-1.7"
    packet = writer.root_object["/Metadata"].get_data()
    packet, parts = re.subn(rb"(<pdfaid:part>)2(</pdfaid:part>)", rb"\g<1>3\2", packet)
    packet, levels = re.subn(rb"(<pdfaid:conformance>)[ABU](</pdfaid:conformance>)", rb"\g<1>B\2", packet)
    if parts != 1 or levels != 1:
        raise ToolError("FILE_VERIFY_FAILED")
    stream = DecodedStreamObject()
    stream[NameObject("/Type")] = NameObject("/Metadata")
    stream[NameObject("/Subtype")] = NameObject("/XML")
    stream.set_data(packet)
    writer.root_object[NameObject("/Metadata")] = stream
    writer.write(destination)
    if not verify_pdfa(destination, folder):
        raise ToolError("FILE_VERIFY_FAILED")


def pandoc(source, output, folder):
    from_format = {"md": "gfm", "htm": "html", "txt": "plain"}.get(source.suffix[1:].lower(), source.suffix[1:].lower())
    to_format = {"md": "gfm", "txt": "plain", "epub": "epub3"}.get(output.suffix[1:], output.suffix[1:])
    if from_format == "plain":
        # Preserve literal markup in plain-text sources.
        data = source.read_bytes()
        try:
            text = data.decode("utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("cp1252")
        source = folder / "literal.md"
        source.write_text("".join("\\" + char if char in "\\`*_{}[]()>#|!~" else char for char in text), encoding="utf-8")
        from_format = "markdown"
    args = ["+RTS", "-N2", "-RTS", source, "--sandbox", "--from", from_format, "--to", to_format, "--output", output]
    if from_format == "epub":
        from defusedxml.ElementTree import fromstring
        from defusedxml.common import DefusedXmlException
        from xml.etree.ElementTree import ParseError

        try:
            with ZipFile(source) as book:
                package = fromstring(book.read("META-INF/container.xml")).find(".//{*}rootfile")
                if package is not None and package.get("full-path"):
                    metadata = fromstring(book.read(package.get("full-path")))
                    dates = [node.text for node in metadata.findall(".//{http://purl.org/dc/elements/1.1/}date")]
                    if dates and all(date == "1970-01-01T00:00:00Z" for date in dates):
                        args.extend(["--metadata", "date="])
        except (BadZipFile, DefusedXmlException, KeyError, ParseError) as error:
            raise ToolError("FILE_TOOL_FAILED") from error
    if to_format in ("html", "epub3"):
        args.append("--standalone")
    call(os.environ.get("ANYTHINGPDF_PANDOC"), args, folder)


def verify_office(path, target):
    if target == "pdf":
        return {"pages": len(open_pdf(path).pages)}
    if target in {"docx", "odt", "xlsx", "ods", "pptx", "odp", "epub"}:
        main = {"docx": "word/document.xml", "xlsx": "xl/workbook.xml", "pptx": "ppt/presentation.xml",
                "epub": "META-INF/container.xml"}.get(target, "content.xml")
        with ZipFile(path) as archive:
            if main not in archive.namelist() or archive.testzip():
                raise ToolError("FILE_VERIFY_FAILED")
    elif not path.read_text(encoding="utf-8-sig").strip():
        raise ToolError("FILE_VERIFY_FAILED")
    return {}


def convert_office(source, options, folder):
    path, name = source
    target = options["format"]
    original = path.suffix.lower()[1:]
    family = "writer" if original in WRITER else "calc" if original in CALC else "impress"
    groups = {"writer": WRITER | {"pdf"}, "calc": CALC | {"pdf"}, "impress": IMPRESS | {"pdf"}}
    if target not in groups[family] or original == target:
        raise ToolError("FILE_UNSUPPORTED")
    # Keep filters and external commands away from the source directory.
    storage = folder / "input"
    storage.mkdir(exist_ok=True)
    display_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", Path(name).stem).rstrip(" .")
    local = storage / f"{display_stem or 'document'}.{original}"
    shutil.copyfile(path, local)
    destination = folder / f"result.{target}"
    warnings = []
    if family == "writer" and (original in TEXT_FORMATS or target in TEXT_FORMATS):
        if original not in PANDOC_INPUTS:
            local = render_office(local, folder / "structured-input.docx", folder)
        if target in PANDOC_OUTPUTS:
            pandoc(local, destination, folder)
        else:
            intermediate = folder / "structured.docx"
            pandoc(local, intermediate, folder)
            render_office(intermediate, destination, folder, options.get("pdfProfile"))
        warnings.append("FILE_LAYOUT_APPROXIMATE")
    else:
        render_office(local, destination, folder, options.get("pdfProfile"))
    return [report(destination, f"{Path(name).stem}.{target}", warnings, **verify_office(destination, target))]
