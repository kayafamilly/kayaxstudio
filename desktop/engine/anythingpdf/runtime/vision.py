"""Optional local vision models for image editing and printable framing."""

import os
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageChops
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from documents import IMAGE_PIXELS, ToolError, open_image, report, save_image, verify_pdf, without_alpha


def model_path(name):
    path = Path(os.environ["ANYTHINGPDF_VISION_MODELS"]) / name
    if not path.is_file():
        raise ToolError("FILE_MODULE_MISSING")
    return path


def prediction_session(name):
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    return ort.InferenceSession(str(model_path(name)), sess_options=options, providers=["CPUExecutionProvider"])


def remove_background(image, options):
    session = prediction_session("u2netp.onnx")
    sample = np.asarray(image.convert("RGB").resize((320, 320), Image.Resampling.LANCZOS), dtype=np.float32)
    sample /= max(float(sample.max()), 1)
    sample -= np.array([0.485, 0.456, 0.406], dtype=np.float32)
    sample /= np.array([0.229, 0.224, 0.225], dtype=np.float32)
    tensor = np.ascontiguousarray(sample.transpose(2, 0, 1)[None])
    prediction = session.run(None, {session.get_inputs()[0].name: tensor})[0][0, 0]
    low, high = float(prediction.min()), float(prediction.max())
    if not np.isfinite([low, high]).all() or high < 0.35 or high - low < 0.05:
        raise ToolError("FILE_SUBJECT_NOT_FOUND")
    normalized = np.clip((prediction - low) / (high - low), 0, 1)
    mask = Image.fromarray(np.uint8(normalized * 255 + 0.5)).resize(image.size, Image.Resampling.LANCZOS)
    result = image.convert("RGBA")
    result.putalpha(ImageChops.multiply(result.getchannel("A"), mask))
    background = options.get("background", "transparent")
    return result if background == "transparent" else without_alpha(result, background)


def upscale(image, scale):
    size = image.width * scale, image.height * scale
    if size[0] * size[1] > IMAGE_PIXELS:
        raise ToolError("FILE_IMAGE_TOO_LARGE")
    session = prediction_session(f"realesrgan-x{scale}.onnx")
    rgb = np.asarray(image.convert("RGB"))
    output = Image.new("RGB", size)
    tile = 192
    pad = 24
    for y in range(0, image.height, tile):
        for x in range(0, image.width, tile):
            right, bottom = min(image.width, x + tile), min(image.height, y + tile)
            sx, sy = max(0, x - pad), max(0, y - pad)
            padded = rgb[sy:min(image.height, bottom + pad), sx:min(image.width, right + pad)]
            if scale == 2:
                # The x2 model's pixel-unshuffle layer requires even input dimensions.
                padded = np.pad(padded, ((0, padded.shape[0] % 2), (0, padded.shape[1] % 2), (0, 0)), mode="edge")
            array = np.ascontiguousarray(padded.transpose(2, 0, 1)[None], dtype=np.float32) / 255
            rendered = session.run(None, {session.get_inputs()[0].name: array})[0][0].transpose(1, 2, 0)
            if rendered.shape[:2] != (padded.shape[0] * scale, padded.shape[1] * scale):
                raise ToolError("FILE_VERIFY_FAILED")
            crop = rendered[(y - sy) * scale:(bottom - sy) * scale, (x - sx) * scale:(right - sx) * scale]
            output.paste(Image.fromarray(np.uint8(np.clip(crop * 255 + 0.5, 0, 255))), (x * scale, y * scale))
    if "A" in image.getbands():
        output.putalpha(image.getchannel("A").resize(size, Image.Resampling.LANCZOS))
    return output


def photo_sheet(image, name, options, folder):
    presets = {"fr": (35, 45), "uk": (35, 45), "us": (50.8, 50.8), "ca": (50, 70)}
    preset = options.get("preset", "fr")
    width, height = presets[preset]
    width, height = options.get("width", width), options.get("height", height)
    thumbnail = image.copy()
    thumbnail.thumbnail((960, 960))
    detector = cv2.FaceDetectorYN.create(str(model_path("face-yunet.onnx")), "", thumbnail.size, 0.8)
    _, faces = detector.detect(cv2.cvtColor(np.asarray(thumbnail.convert("RGB")), cv2.COLOR_RGB2BGR))
    if faces is None or len(faces) != 1:
        raise ToolError("FILE_ONE_FACE_REQUIRED")
    ratio = image.height / thumbnail.height
    x, y, face_width, face_height = (float(value) * ratio for value in faces[0][:4])
    crop_height = face_height / (0.53 if preset == "ca" else 0.62)
    crop_width = crop_height * width / height
    center_x, center_y = x + face_width / 2, y + face_height * 0.33
    left, top = round(center_x - crop_width / 2), round(center_y - crop_height / 2)
    right, bottom = round(left + crop_width), round(top + crop_height)
    if left < 0 or top < 0 or right > image.width or bottom > image.height:
        raise ToolError("FILE_PORTRAIT_MARGIN")
    crop = without_alpha(image.crop((left, top, right, bottom)))
    destination = folder / "id-sheet.pdf"
    drawing = Canvas(str(destination), pagesize=A4, pageCompression=1)
    page_width, page_height = A4
    columns = max(1, int((page_width - 18 * mm) / ((width + 4) * mm)))
    per_page = columns * max(1, int((page_height - 30 * mm) / ((height + 4) * mm)))
    count = options.get("copies", 4)
    for index in range(count):
        local = index % per_page
        if index and local == 0:
            drawing.showPage()
        px = (10 + local % columns * (width + 4)) * mm
        py = page_height - (14 + (local // columns + 1) * (height + 4)) * mm
        drawing.drawImage(ImageReader(crop), px, py, width * mm, height * mm)
        drawing.setStrokeColorRGB(0.65, 0.65, 0.65)
        drawing.setLineWidth(0.25)
        drawing.rect(px, py, width * mm, height * mm)
    drawing.save()
    pages = (count + per_page - 1) // per_page
    verify_pdf(destination, pages)
    warnings = ["FILE_PHOTO_TEMPLATE"]
    if min(crop.width * 25.4 / width, crop.height * 25.4 / height) < 200:
        warnings.append("FILE_PHOTO_LOW_RESOLUTION")
    return [report(destination, f"{Path(name).stem}-planche.pdf", warnings, pages=pages, widthMm=width, heightMm=height)]


def transform_vision(operation, source, options, folder):
    path, name = source
    image = open_image(path)
    if operation == "image_id_sheet":
        return photo_sheet(image, name, options, folder)
    altered = remove_background(image, options) if operation == "image_background" else upscale(image, options.get("scale", 2))
    destination = folder / "result.png"
    save_image(altered, destination, "png")
    verified = open_image(destination)
    if verified.size != altered.size:
        raise ToolError("FILE_VERIFY_FAILED")
    return [report(destination, f"{Path(name).stem}-{operation.removeprefix('image_')}.png",
                   width=altered.width, height=altered.height)]
