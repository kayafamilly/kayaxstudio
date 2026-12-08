"""Read explicit declarations only; never expose arbitrary EXIF/XMP text."""
import xml.etree.ElementTree as ET

IPTC_NS = "http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
DST = "http://cv.iptc.org/newscodes/digitalsourcetype/"
ORIGINS = {DST + "trainedAlgorithmicMedia": "generated", DST + "compositeWithTrainedAlgorithmicMedia": "edited"}


def declarations(image, exif):
    result = {"metadataOrigin": None, "metadataSources": []}
    # XMP may be an APP1 block, PNG iTXt or WebP XMP chunk.
    packets = [image.info.get(key) for key in ("xmp", "XML:com.adobe.xmp")]
    for packet in packets:
        if not isinstance(packet, (bytes, str)) or len(packet) > 1024 * 1024:
            continue
        try:
            raw = packet if isinstance(packet, bytes) else packet.encode("utf-8")
            if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
                continue
            root = ET.fromstring(raw)
            values = []
            for node in root.iter():
                if node.tag == "{" + IPTC_NS + "}DigitalSourceType":
                    values.append((node.text or "").strip())
                    values.extend((child.text or "").strip() for child in node.iter() if child is not node)
                values.extend(value for name, value in node.attrib.items() if name == "{" + IPTC_NS + "}DigitalSourceType")
            origins = {ORIGINS[value] for value in values if value in ORIGINS}
            if origins:
                result["metadataOrigin"] = next(iter(origins)) if len(origins) == 1 else None
                result["metadataSources"] = ["xmp"]
        except (ET.ParseError, ValueError):
            continue
    # Tool names are hints, not proof that the whole image was generated.
    software = str(exif.get(305, "")).strip().lower()
    if software in {"chatgpt", "dall-e", "dall-e 3", "gpt-image", "gpt-image-1"}:
        result["generatorHint"] = "openai"
    return result
