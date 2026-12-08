import base64
import io
import json
import math
import threading
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch
from PIL import Image, PngImagePlugin
import server


def fixture(width=900, height=900, fmt="PNG"):
    image = Image.new("RGB", (width, height), (120, 170, 190))
    stream = io.BytesIO()
    image.save(stream, format=fmt)
    return stream.getvalue()


class WorkerTests(unittest.TestCase):
    def test_explicit_xmp_before_inference(self):
        for source, expected in [("trainedAlgorithmicMedia", "generated"), ("compositeWithTrainedAlgorithmicMedia", "edited"), ("digitalCapture", None)]:
            xmp = f'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:i="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" i:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/{source}"/></rdf:RDF></x:xmpmeta>'
            info = PngImagePlugin.PngInfo()
            info.add_itxt("XML:com.adobe.xmp", xmp)
            output = io.BytesIO()
            Image.new("RGB", (128, 128)).save(output, format="PNG", pnginfo=info)
            detector = object.__new__(server.Detector)
            detector.score = lambda _: self.fail("Metadata reading must not invoke the pixel model")
            result = detector.metadata(output.getvalue())
            self.assertEqual(result["provenance"]["metadataOrigin"], expected)
            self.assertFalse(result["provenance"]["aiDeclared"], "Unsigned XMP is not a trusted signature")
            self.assertNotIn("rdf:", json.dumps(result))

    def test_decode_and_statistics(self):
        for fmt in ["PNG", "JPEG", "WEBP"]:
            image, metadata = server.decode_image(fixture(fmt=fmt))
            self.assertEqual(image.size, (900, 900))
            self.assertFalse(metadata["cameraDeclared"])
            metrics = server.statistics(image)
            self.assertTrue(0 <= metrics["highFrequency"] <= 1)
            self.assertTrue(metrics["noise"] >= 0)

    def test_extreme_aspect_ratio_statistics_are_finite(self):
        for size in [(64, 20000), (20000, 64)]:
            image, _ = server.decode_image(fixture(*size))
            self.assertTrue(all(math.isfinite(value) for value in server.statistics(image).values()))

    def test_reject_invalid_and_small(self):
        for data in [b"", b"not an image", fixture(32, 32), fixture(fmt="GIF")]:
            with self.assertRaises(ValueError):
                server.decode_image(data)

    def test_crops_and_output_privacy(self):
        # Stub inference tests image plumbing, NOT model accuracy.
        detector = object.__new__(server.Detector)
        detector.score = lambda image: 0.5
        result = detector.analyze(fixture())
        self.assertEqual(len(result["regions"]), 9)
        self.assertAlmostEqual(result["regions"][0]["x"], 38 / 900)
        self.assertAlmostEqual(result["regions"][0]["width"], 224 / 900)
        decoded = base64.b64decode(result["image"].split(",", 1)[1])
        with Image.open(io.BytesIO(decoded)) as image:
            self.assertEqual(len(image.getexif()), 0)
        small = detector.analyze(fixture(128, 128))
        self.assertEqual(len(small["regions"]), 1)

    def test_provenance_does_not_promote_untrusted_claim(self):
        source = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
        assertion = {"label": "c2pa.actions.v2", "data": {"actions": [{"action": "c2pa.created", "digitalSourceType": source}]}}
        report = {"active_manifest": "m", "validation_state": "Valid", "manifests": {"m": {"assertions": [assertion]}}}
        with patch.dict(server.os.environ, {"VIBEDETECTOR_C2PATOOL": "test-tool"}), patch("server.subprocess.run") as run:
            run.return_value.returncode = 0
            run.return_value.stdout = json.dumps(report).encode()
            self.assertFalse(server.provenance(fixture(), {"exifPresent": False, "cameraDeclared": False})["aiDeclared"])
            self.assertEqual(server.provenance(fixture(), {"exifPresent": False, "cameraDeclared": False})["metadataOrigin"], "generated", "Valid but untrusted provenance still contains a declaration")
            report["validation_state"] = "Trusted"
            run.return_value.stdout = json.dumps(report).encode()
            self.assertTrue(server.provenance(fixture(), {"exifPresent": False, "cameraDeclared": False})["aiDeclared"])
            # A signed ingredient or later editing action is not full generation.
            for alternate in [
                {"label": "c2pa.ingredient", "data": {"digitalSourceType": source}},
                {"label": "c2pa.actions.v2", "data": {"actions": [{"action": "c2pa.edited", "digitalSourceType": source}]}},
                {"label": "c2pa.actions.v2", "data": {"actions": [{"action": "c2pa.created", "digitalSourceType": "https://example.test/trainedAlgorithmicMedia"}]}},
            ]:
                report["manifests"]["m"]["assertions"] = [alternate]
                run.return_value.stdout = json.dumps(report).encode()
                self.assertFalse(server.provenance(fixture(), {"exifPresent": False, "cameraDeclared": False})["aiDeclared"])
            for malformed in [[], {"active_manifest": "m", "manifests": []}, {"active_manifest": "m", "validation_status": [None]}]:
                run.return_value.stdout = json.dumps(malformed).encode()
                self.assertEqual(server.provenance(fixture(), {"exifPresent": False, "cameraDeclared": False})["c2pa"], "unavailable")
            report["manifests"]["m"]["assertions"] = [assertion, {"label": "c2pa.actions", "data": None}]
            run.return_value.stdout = json.dumps(report).encode()
            result = server.provenance(fixture(), {"exifPresent": False, "cameraDeclared": False})
            self.assertEqual(result["c2pa"], "unavailable")
            self.assertFalse(result["aiDeclared"])

    def test_loopback_auth_and_inference(self):
        detector = object.__new__(server.Detector)
        detector.score = lambda image: 0.5
        http = server.Server(0, detector, "test-token")
        threading.Thread(target=http.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{http.server_port}"
        try:
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen(base + "/health")
            self.assertEqual(error.exception.code, 403)
            request = urllib.request.Request(base + "/analyze", data=fixture(128, 128), headers={"Authorization": "Bearer test-token"})
            with urllib.request.urlopen(request) as response:
                self.assertEqual(json.load(response)["global"], 0.5)
        finally:
            http.shutdown()
            http.server_close()


if __name__ == "__main__":
    unittest.main()
