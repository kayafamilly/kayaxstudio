"""Private CPU worker. Run from repository root; binds only to IPv4 loopback."""
import base64
import hmac
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import warnings
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from metadata import declarations, ORIGINS

MAX_BYTES = 5 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 16_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)


def decode_image(data):
    if not data or len(data) > MAX_BYTES:
        raise ValueError("INVALID_IMAGE")
    try:
        with Image.open(io.BytesIO(data)) as original:
            if original.format not in {"JPEG", "PNG", "WEBP"} or getattr(original, "n_frames", 1) != 1:
                raise ValueError("INVALID_IMAGE")
            if min(original.size) < 64 or max(original.size) > 20000 or original.width * original.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("INVALID_IMAGE")
            exif = original.getexif()
            metadata = {"exifPresent": bool(exif), "cameraDeclared": bool(exif.get(271) or exif.get(272))}
            original.load()
            metadata.update(declarations(original, exif))
            image = ImageOps.exif_transpose(original).convert("RGB")
        return image, metadata
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        raise ValueError("INVALID_IMAGE") from error


def statistics(image):
    sample = image.convert("L")
    sample.thumbnail((512, 512))
    # Valid panoramas can shrink to 2 x 512; retain enough samples for
    # the residual and 8 x 8 DCT instead of returning NaN/empty statistics.
    if min(sample.size) < 8:
        sample = sample.resize((max(8, sample.width), max(8, sample.height)))
    pixels = np.asarray(sample, dtype=np.float32) / 255
    interior = pixels[1:-1, 1:-1]
    residual = interior - (pixels[:-2, 1:-1] + pixels[2:, 1:-1] + pixels[1:-1, :-2] + pixels[1:-1, 2:]) / 4
    spectrum = np.abs(np.fft.fftshift(np.fft.fft2(pixels - pixels.mean()))) ** 2
    yy, xx = np.ogrid[-1:1:complex(0, pixels.shape[0]), -1:1:complex(0, pixels.shape[1])]
    high = float(spectrum[(xx * xx + yy * yy) > 0.25].sum() / max(float(spectrum.sum()), 1e-12))
    differences = np.abs(np.diff(pixels, axis=1))
    boundary = differences[:, 7::8]
    blockiness = float(boundary.mean()) if boundary.size else 0.0
    height, width = pixels.shape[0] // 8 * 8, pixels.shape[1] // 8 * 8
    tiles = pixels[:height, :width].reshape(height // 8, 8, width // 8, 8).transpose(0, 2, 1, 3)
    basis = np.sqrt(2 / 8) * np.cos(np.pi * (2 * np.arange(8)[None, :] + 1) * np.arange(8)[:, None] / 16)
    basis[0] /= np.sqrt(2)
    coefficients = np.einsum("ui,abij,vj->abuv", basis, tiles, basis, optimize=True)
    coefficients[:, :, 0, 0] = 0
    energy = coefficients ** 2
    high_dct = float(energy[:, :, np.add.outer(np.arange(8), np.arange(8)) >= 8].sum() / max(float(energy.sum()), 1e-12))
    # FFT/noise/block statistics are descriptive, never standalone authenticity scores.
    return {"noise": float(np.std(residual)), "highFrequency": min(1.0, max(0.0, high)), "dctHighFrequency": min(1.0, max(0.0, high_dct)), "blockiness": blockiness}


def provenance(data, metadata):
    result = {**metadata, "c2pa": "unavailable", "aiDeclared": False}
    bundled = Path(".data/vibedetector-tools") / ("c2patool.exe" if os.name == "nt" else "c2patool")
    tool = os.environ.get("VIBEDETECTOR_C2PATOOL") or (str(bundled.resolve()) if bundled.is_file() else None)
    if not tool:
        return result
    try:
        with tempfile.TemporaryDirectory(prefix="vibedetector-") as directory:
            with Image.open(io.BytesIO(data)) as image:
                extension = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}[image.format]
            file = Path(directory) / f"input.{extension}"
            file.write_bytes(data)
            settings = Path(directory) / "settings.json"
            settings.write_text(json.dumps({"version": 1, "verify": {"remote_manifest_fetch": False, "ocsp_fetch": False}}), encoding="utf-8")
            # Summary output contains active_manifest/manifests. -d returns a
            # different low-level schema and cannot be parsed as this report.
            process = subprocess.run([tool, str(file), "--settings", str(settings)], capture_output=True, timeout=10, check=False)
            if not process.stdout.strip() and b"No claim found" in process.stderr:
                result["c2pa"] = "absent"
                return result
            # Never return EXIF values, certificate identity or raw tool diagnostics to the client.
            if len(process.stdout) > 4 * 1024 * 1024:
                result["c2pa"] = "invalid"
                return result
            report = json.loads(process.stdout)
            if not isinstance(report, dict):
                raise ValueError("Invalid C2PA report")
            if not report.get("active_manifest"):
                result["c2pa"] = "absent" if process.returncode == 0 else "invalid"
                return result
            statuses = report.get("validation_status", [])
            if not isinstance(statuses, list) or any(not isinstance(item, dict) for item in statuses):
                raise ValueError("Invalid C2PA status")
            failed = process.returncode != 0 or report.get("validation_state") not in (None, "Valid", "Trusted") or any(str(item.get("code", "")).endswith(("mismatch", "invalid")) for item in statuses)
            result["c2pa"] = "invalid" if failed else "present"
            # A manifest is NOT proof of AI. Only an explicitly trusted validated
            # manifest with an explicit IPTC digitalSourceType is promoted as evidence.
            trusted = report.get("validation_state") == "Trusted" and not failed
            active = report.get("manifests", {}).get(report["active_manifest"], {})
            # Only the asset's own creation action describes full generation.
            # Ingredient declarations and later editing actions must not be
            # promoted to a whole-image AI-generation declaration.
            assertions = active.get("assertions", [])
            if not isinstance(assertions, list):
                raise ValueError("Invalid C2PA assertions")
            for assertion in assertions:
                if not isinstance(assertion, dict) or str(assertion.get("label", "")).split("__", 1)[0] not in {"c2pa.actions", "c2pa.actions.v2"}:
                    continue
                actions = assertion.get("data", {}).get("actions", [])
                if not isinstance(actions, list) or not actions or not isinstance(actions[0], dict):
                    continue
                creation = actions[0]
                origin = ORIGINS.get(creation.get("digitalSourceType"))
                if not failed and origin and creation.get("action") == "c2pa.created":
                    existing = result.get("metadataOrigin")
                    result["metadataOrigin"] = origin if existing in {None, origin} else None
                    result["metadataSources"] = list(dict.fromkeys([*result.get("metadataSources", []), "c2pa"]))
                if creation.get("action") == "c2pa.created" and creation.get("digitalSourceType") == "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia":
                    result["aiDeclared"] = bool(trusted and result.get("metadataOrigin") == "generated")
    except (OSError, subprocess.TimeoutExpired, ValueError, TypeError, KeyError, AttributeError):
        result["c2pa"] = "unavailable"
        result["aiDeclared"] = False
        result["metadataOrigin"] = metadata.get("metadataOrigin")
        result["metadataSources"] = metadata.get("metadataSources", [])
    return result


class Detector:
    def metadata(self, data):
        image, metadata = decode_image(data)
        return {"width": image.width, "height": image.height, "provenance": provenance(data, metadata)}

    def __init__(self):
        import clip
        import torch
        from torchvision import transforms
        self.torch = torch
        torch.set_num_threads(max(1, min(4, int(os.environ.get("VIBEDETECTOR_CPU_THREADS", "2")))))
        root = Path(os.environ.get("VIBEDETECTOR_MODELS_DIR") or ".data/vibedetector-models")
        backbone = root / "ViT-L-14.pt"
        head = root / "fc_weights.pth"
        if not backbone.is_file() or not head.is_file():
            raise RuntimeError("Run worker/download_models.py first")
        if hashlib.sha256(head.read_bytes()).hexdigest() != "477100745713bcc957beb2b40859536859b6483fd6301b3b9293151b194c7847":
            raise RuntimeError("UnivFD weight checksum mismatch")
        self.clip, _ = clip.load(str(backbone), device="cpu", jit=False)
        self.clip = self.clip.float().eval()
        self.fc = torch.nn.Linear(768, 1)
        self.fc.load_state_dict(torch.load(head, map_location="cpu", weights_only=True))
        self.fc.eval()
        # Match the official UnivFD evaluation: CenterCrop, NO CLIP resize.
        self.transform = transforms.Compose([transforms.CenterCrop(224), transforms.ToTensor(), transforms.Normalize([0.48145466, 0.4578275, 0.40821073], [0.26862954, 0.26130258, 0.27577711])])

    def score(self, image):
        with self.torch.inference_mode():
            tensor = self.transform(image).unsqueeze(0)
            return float(self.fc(self.clip.encode_image(tensor).float()).sigmoid().item())

    def analyze(self, data):
        image, metadata = decode_image(data)
        regions = []
        # Small inputs do not have enough independent pixels for nine model crops.
        grid = 3 if min(image.size) >= 672 else 1
        for row in range(grid):
            for col in range(grid):
                box = (col * image.width // grid, row * image.height // grid, (col + 1) * image.width // grid, (row + 1) * image.height // grid)
                tile = image.crop(box)
                # CenterCrop examines only 224 pixels per axis, not the full
                # grid cell. Match torchvision's rounded crop coordinates.
                left = box[0] + max(0, int(round((tile.width - 224) / 2)))
                top = box[1] + max(0, int(round((tile.height - 224) / 2)))
                regions.append({"x": left / image.width, "y": top / image.height, "width": min(224, tile.width) / image.width, "height": min(224, tile.height) / image.height, "score": self.score(tile)})
        score = self.score(image) if grid > 1 else regions[0]["score"]
        normalized = image.copy()
        normalized.thumbnail((1536, 1536))
        output = io.BytesIO()
        normalized.save(output, format="JPEG", quality=90, exif=b"")
        return {"width": image.width, "height": image.height, "image": "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode("ascii"), "global": score, "regions": regions, "statistics": statistics(image), "provenance": provenance(data, metadata), "model": "UnivFD-CLIP-ViT-L14-030495a-center224"}


class Server(ThreadingHTTPServer):
    daemon_threads = True
    def __init__(self, port, detector, token):
        super().__init__(("127.0.0.1", port), Handler)
        self.detector = detector
        self.token = token
        self.slot = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # No payload, EXIF, token, image or URL logging.

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def respond(self, code, body):
        payload = json.dumps(body, allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def authorized(self):
        return hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + self.server.token)

    def do_GET(self):
        if not self.authorized():
            return self.respond(403, {"error": "FORBIDDEN"})
        self.respond(200 if self.path == "/health" else 404, {"ready": self.path == "/health"})

    def do_POST(self):
        if not self.authorized():
            return self.respond(403, {"error": "FORBIDDEN"})
        if self.path not in {"/analyze", "/metadata"}:
            return self.respond(404, {"error": "NOT_FOUND"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BYTES or self.headers.get("Transfer-Encoding"):
                return self.respond(413, {"error": "INVALID_IMAGE"})
            if not self.server.slot.acquire(blocking=False):
                return self.respond(409, {"error": "DETECTOR_BUSY"})
            try:
                data = self.rfile.read(length)
                if len(data) != length:
                    raise ValueError("INVALID_IMAGE")
                result = self.server.detector.metadata(data) if self.path == "/metadata" else self.server.detector.analyze(data)
                self.respond(200, result)
            finally:
                self.server.slot.release()
        except (ValueError, OSError):
            self.respond(400, {"error": "INVALID_IMAGE"})
        except Exception:
            self.respond(503, {"error": "LOCAL_ENGINE_UNAVAILABLE"})


if __name__ == "__main__":
    token = os.environ.get("VIBEDETECTOR_WORKER_TOKEN", "")
    if len(token) < 32:
        raise RuntimeError("VIBEDETECTOR_WORKER_TOKEN must contain at least 32 characters")
    detector = Detector()
    port = int(os.environ.get("VIBEDETECTOR_WORKER_PORT", "3015"))
    print(f"VibeDetector CPU worker ready on 127.0.0.1:{port}", flush=True)
    Server(port, detector, token).serve_forever()
