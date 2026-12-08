"""One isolated invocation of an AnythingPDF local tool."""

import json
import os
from pathlib import Path
import sys

# Windows embeddable Python ignores PYTHONPATH in its isolated mode.
if packaged_site := os.environ.get("ANYTHINGPDF_RUNTIME_SITE"):
    sys.path[:0] = [str(Path(__file__).resolve().parent), *packaged_site.split(os.pathsep)]

from documents import ToolError, images_to_pdf, transform_image, transform_pdf


def run(request):
    operation = request["operation"]
    options = request["options"]
    folder = Path(request["folder"])
    sources = [(Path(file["path"]), file["name"]) for file in request["inputs"]]
    if operation == "images_to_pdf":
        return images_to_pdf(sources, options, folder)
    if operation in {"image_background", "image_upscale", "image_id_sheet"}:
        from vision import transform_vision
        return transform_vision(operation, sources[0], options, folder)
    if operation.startswith("image_"):
        return transform_image(operation, sources[0], options, folder)
    if operation == "data_convert":
        from tabular import convert_data
        return convert_data(sources[0], options, folder)
    if operation == "office_convert":
        from office import convert_office
        return convert_office(sources[0], options, folder)
    if operation in {"document_ocr", "document_reconstruct", "document_translate", "invoice_extract"}:
        from extraction import extract
        return extract(operation, sources, options, folder, request["locale"])
    if operation.startswith("facturx_") or operation in {"pdf_sign_certificate", "pdf_validate_signature"}:
        from certification import certify
        return certify(operation, sources, options, folder, request.get("secret"))
    if operation.startswith("pdf_"):
        return transform_pdf(operation, sources, options, folder, request.get("secret"))
    raise ToolError("FILE_PLAN_INVALID")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        request = json.loads(sys.stdin.buffer.read(2 * 1024 * 1024).decode("utf-8"))
        print(json.dumps({"outputs": run(request)}, ensure_ascii=False))
    except ToolError as error:
        print(json.dumps({"error": str(error)}))
    except (KeyError, ModuleNotFoundError, FileNotFoundError):
        print('{"error":"FILE_MODULE_MISSING"}')
    except Exception:
        # Paths, document text and passwords must not appear in job diagnostics.
        print('{"error":"FILE_TOOL_FAILED"}')


if __name__ == "__main__":
    main()
