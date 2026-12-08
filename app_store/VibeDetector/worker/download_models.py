"""One-time download of MIT-licensed CLIP and UnivFD weights; no paid API."""
import hashlib
import os
from pathlib import Path
import urllib.request

UNIVFD_COMMIT = "030495aea3300a8b54c0ec37ec7fe1dd7e63c619"
ROOT = Path(os.environ.get("VIBEDETECTOR_MODELS_DIR") or ".data/vibedetector-models")
HEAD_SHA256 = "477100745713bcc957beb2b40859536859b6483fd6301b3b9293151b194c7847"

if __name__ == "__main__":
    from clip import clip
    ROOT.mkdir(parents=True, exist_ok=True)
    # CLIP's downloader verifies the SHA256 embedded in its official weight URL.
    clip._download(clip._MODELS["ViT-L/14"], str(ROOT))
    url = f"https://raw.githubusercontent.com/WisconsinAIVision/UniversalFakeDetect/{UNIVFD_COMMIT}/pretrained_weights/fc_weights.pth"
    with urllib.request.urlopen(url, timeout=30) as response:
        weights = response.read(100000)
    if hashlib.sha256(weights).hexdigest() != HEAD_SHA256:
        raise RuntimeError("Unexpected UnivFD weights; inspect the pinned source")
    (ROOT / "fc_weights.pth").write_bytes(weights)
    licenses = {
        "UnivFD-LICENSE.txt": f"https://raw.githubusercontent.com/WisconsinAIVision/UniversalFakeDetect/{UNIVFD_COMMIT}/LICENSE",
        "CLIP-LICENSE.txt": "https://raw.githubusercontent.com/openai/CLIP/d05afc436d78f1c48dc0dbf8e5980a9d471f35f6/LICENSE",
    }
    for name, source in licenses.items():
        with urllib.request.urlopen(source, timeout=30) as response:
            (ROOT / name).write_bytes(response.read(100000))
    print("Models ready:", ROOT.resolve())
    print("UnivFD SHA256:", hashlib.sha256(weights).hexdigest())
