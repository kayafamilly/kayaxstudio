"""Real CPU inference smoke test, NOT a detection-accuracy benchmark."""
import io
import json
import time
import numpy as np
from PIL import Image
from server import Detector

if __name__ == "__main__":
    started = time.monotonic()
    detector = Detector()
    loaded = time.monotonic()
    yy, xx = np.mgrid[0:720, 0:720]
    pixels = np.stack([xx % 256, yy % 256, (xx + yy) % 256], axis=2).astype(np.uint8)
    output = io.BytesIO()
    Image.fromarray(pixels).save(output, format="PNG")
    result = detector.analyze(output.getvalue())
    assert len(result["regions"]) == 9
    assert all(0 <= region["score"] <= 1 for region in result["regions"])
    assert 0 <= result["global"] <= 1
    assert result["image"].startswith("data:image/jpeg;base64,")
    print(json.dumps({"model": result["model"], "load_seconds": round(loaded - started, 2), "inference_seconds": round(time.monotonic() - loaded, 2), "regions": len(result["regions"]), "finite_scores": True, "accuracy_evaluated": False}))
