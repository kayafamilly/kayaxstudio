"""PDF certificate signing and Factur-X packaging."""

import os
from pathlib import Path
import re
import subprocess
from uuid import uuid4

from documents import ToolError, has_signed_values, open_pdf, report, verify_pdf

INVOICE_ATTACHMENTS = {"factur-x.xml", "zugferd-invoice.xml"}
INVOICE_XMP = "{urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#}"


def validate_signatures(path):
    from pyhanko.pdf_utils.reader import PdfFileReader
    from pyhanko.sign.validation import validate_pdf_signature
    from pyhanko_certvalidator import ValidationContext
    from pyhanko.sign.validation.settings import KeyUsageConstraints

    with path.open("rb") as stream:
        reader = PdfFileReader(stream)
        return [validate_pdf_signature(
            embedded, signer_validation_context=ValidationContext(allow_fetching=False),
            key_usage_settings=KeyUsageConstraints(key_usage={"non_repudiation", "digital_signature"}),
        ) for embedded in reader.embedded_signatures]


def sign(source, folder, secret):
    from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
    from pyhanko.sign import signers
    from pyhanko.sign.fields import SigFieldSpec

    if not secret or not secret.get("path"):
        raise ToolError("FILE_CERTIFICATE_REQUIRED")
    path, name = source
    reader = open_pdf(path)
    signer = signers.SimpleSigner.load_pkcs12(secret["path"], passphrase=secret.get("password", "").encode("utf-8"))
    if signer is None:
        raise ToolError("FILE_CERTIFICATE_INVALID")
    field_name = "AnythingPDF-" + uuid4().hex
    destination = folder / "signed.pdf"
    with path.open("rb") as original, destination.open("wb") as output:
        signers.sign_pdf(IncrementalPdfFileWriter(original), signers.PdfSignatureMetadata(field_name=field_name),
                         signer=signer, new_field_spec=SigFieldSpec(field_name), output=output)
    verified = verify_pdf(destination, len(reader.pages))
    if not has_signed_values(verified):
        raise ToolError("FILE_VERIFY_FAILED")
    status = validate_signatures(destination)
    if not status or not status[-1].intact or not status[-1].valid:
        raise ToolError("FILE_VERIFY_FAILED")
    return [report(destination, f"{Path(name).stem}-signed.pdf", [] if status[-1].trusted else ["FILE_CERTIFICATE_UNTRUSTED"],
                   pages=len(verified.pages))]


def check_signatures(source, folder):
    path, name = source
    results = validate_signatures(path)
    if not results:
        raise ToolError("FILE_NO_SIGNATURE")
    destination = folder / "signatures.txt"
    destination.write_text("\n\n".join(status.pretty_print_details() for status in results), encoding="utf-8")
    warnings = []
    if any(not status.intact or not status.valid for status in results):
        warnings.append("FILE_SIGNATURE_INVALID")
    if any(not status.trusted for status in results):
        warnings.append("FILE_CERTIFICATE_UNTRUSTED")
    return [report(destination, f"{Path(name).stem}-signatures.txt", warnings, signatures=len(results))]


def verify_facturx_rules(invoice):
    from importlib.resources import files
    from defusedxml.ElementTree import fromstring
    from defusedxml.common import DefusedXmlException
    from facturx.facturx import FACTURX_LEVEL2schematron, get_flavor, get_level
    from lxml import etree
    from saxonche import PySaxonApiError, PySaxonProcessor
    from xml.etree.ElementTree import ParseError

    try:
        fromstring(invoice)
        xml = etree.fromstring(invoice, parser=etree.XMLParser(resolve_entities=False, no_network=True))
        flavor = get_flavor(xml)
        if flavor != "factur-x":
            raise ToolError("FILE_FACTURX_INVALID")
        level = get_level(xml, flavor)
        stylesheet_name = FACTURX_LEVEL2schematron.get(level)
        if stylesheet_name is None:
            raise ToolError("FILE_FACTURX_INVALID")
        stylesheet = files("facturx").joinpath("xsd_and_schematron", stylesheet_name)
        with PySaxonProcessor(license=False) as saxon:
            saxon.set_configuration_property("http://saxon.sf.net/feature/allowedProtocols", "file")
            saxon.set_configuration_property("http://saxon.sf.net/feature/allow-external-functions", "false")
            source = saxon.parse_xml(xml_text=etree.tostring(xml, encoding="unicode"))
            xslt = saxon.new_xslt30_processor().compile_stylesheet(stylesheet_file=str(stylesheet))
            svrl = xslt.transform_to_string(xdm_node=source)
        report = fromstring(svrl)
    except (DefusedXmlException, etree.XMLSyntaxError, ParseError, PySaxonApiError, TypeError, ValueError) as error:
        raise ToolError("FILE_FACTURX_INVALID") from error
    svrl_namespace = "{http://purl.oclc.org/dsdl/svrl}"
    if (report.tag != svrl_namespace + "schematron-output" or
            any(element.tag in {svrl_namespace + "failed-assert", svrl_namespace + "successful-report"}
                for element in report.iter())):
        raise ToolError("FILE_FACTURX_INVALID")
    return level


def read_facturx(path):
    from defusedxml.ElementTree import fromstring
    from defusedxml.common import DefusedXmlException
    from facturx import get_facturx_xml_from_pdf
    from facturx.facturx import FACTURX_LEVEL2xmp, XML_AFRelationship
    from xml.etree.ElementTree import ParseError

    # Reject unsafe XML before giving recognized attachments to the schema validator.
    reader = open_pdf(path)
    try:
        attachments = [attachment for attachment in reader.attachment_list
                       if attachment.name.lower() in INVOICE_ATTACHMENTS]
        if len(attachments) != 1 or not attachments[0].content:
            raise ToolError("FILE_FACTURX_INVALID")
        fromstring(attachments[0].content)
        with path.open("rb") as document:
            filename, invoice = get_facturx_xml_from_pdf(document, check_xsd=True)
    except (DefusedXmlException, ParseError, TypeError, ValueError) as error:
        raise ToolError("FILE_FACTURX_INVALID") from error
    if not filename or not invoice:
        raise ToolError("FILE_FACTURX_INVALID")
    level = verify_facturx_rules(invoice)
    metadata = reader.root_object.get("/Metadata")
    if metadata is None:
        raise ToolError("FILE_FACTURX_METADATA")
    try:
        packet = fromstring(metadata.get_object().get_data())
    except (AttributeError, DefusedXmlException, ParseError) as error:
        raise ToolError("FILE_FACTURX_METADATA") from error
    expected = {"DocumentType": "INVOICE", "DocumentFileName": filename, "Version": "1.0",
                "ConformanceLevel": FACTURX_LEVEL2xmp[level]}
    relationship = str(attachments[0].associated_file_relationship).removeprefix("/").lower()
    if relationship not in XML_AFRelationship:
        raise ToolError("FILE_FACTURX_METADATA")
    for key, value in expected.items():
        tag = INVOICE_XMP + key
        found = [node.text for node in packet.iter(tag)] + [node.get(tag) for node in packet.iter() if tag in node.attrib]
        if key == "ConformanceLevel":
            found = [re.sub(r"\s+", "", entry or "").upper() for entry in found]
            value = value.replace(" ", "")
        if found != [value]:
            raise ToolError("FILE_FACTURX_METADATA")
    return invoice


def verify_pdfa(path, folder):
    from defusedxml.ElementTree import fromstring

    metadata = open_pdf(path).xmp_metadata
    part = metadata.pdfaid_part if metadata else None
    conformance = metadata.pdfaid_conformance.lower() if metadata and metadata.pdfaid_conformance else ""
    if part != "3" or conformance not in {"a", "b", "u"}:
        return False
    java = os.environ.get("ANYTHINGPDF_JAVA")
    jar = os.environ.get("ANYTHINGPDF_VERAPDF_JAR")
    if not java or not jar or not Path(jar).is_file():
        raise ToolError("FILE_MODULE_MISSING")
    try:
        result = subprocess.run([
            java, "-XX:ActiveProcessorCount=4", "-Djava.awt.headless=true", "-Dfile.encoding=UTF8",
            f"-Duser.home={folder}", f"-Djava.io.tmpdir={folder}",
            "--add-exports=java.base/sun.security.pkcs=ALL-UNNAMED", "-classpath", jar,
            "org.verapdf.apps.GreenfieldCliWrapper",
            "--flavour", f"3{conformance}", "--format", "xml", "--maxfailuresdisplayed", "5", str(path),
        ], cwd=folder, stdin=subprocess.DEVNULL, capture_output=True, timeout=240)
    except FileNotFoundError as error:
        raise ToolError("FILE_MODULE_MISSING") from error
    except subprocess.TimeoutExpired as error:
        raise ToolError("FILE_TOOL_TIMEOUT") from error
    if result.returncode not in (0, 1) or not result.stdout.strip():
        raise ToolError("FILE_VERIFY_FAILED")
    report = fromstring(result.stdout).find(".//validationReport")
    if report is None:
        raise ToolError("FILE_VERIFY_FAILED")
    return report.get("isCompliant") == "true"


def create_facturx(sources, folder):
    from facturx import generate_from_file

    pdfs = [(path, name) for path, name in sources if path.suffix.lower() == ".pdf"]
    xml = [path for path, _ in sources if path.suffix.lower() == ".xml"]
    if len(pdfs) != 1 or len(xml) != 1 or len(sources) != 2:
        raise ToolError("FILE_FACTURX_INPUTS")
    path, name = pdfs[0]
    reader = open_pdf(path)
    if has_signed_values(reader):
        raise ToolError("FILE_SIGNED_PDF")
    attachments = {}
    for attachment in reader.attachment_list:
        if attachment.name.lower() in INVOICE_ATTACHMENTS:
            raise ToolError("FILE_FACTURX_ALREADY_EMBEDDED")
        if attachment.name in attachments or attachment.content is None:
            raise ToolError("FILE_FACTURX_ATTACHMENTS")
        attachments[attachment.name] = {"filedata": attachment.content, "description": attachment.description or "",
                                        "afrelationship": str(attachment.associated_file_relationship or "").removeprefix("/").lower()}
    if not verify_pdfa(path, folder):
        raise ToolError("FILE_FACTURX_PDFA_REQUIRED")
    destination = folder / "factur-x.pdf"
    invoice = xml[0].read_bytes()
    verify_facturx_rules(invoice)
    try:
        generate_from_file(str(path), invoice, output_pdf_file=str(destination), check_xsd=True, attachments=attachments)
    except (TypeError, ValueError) as error:
        raise ToolError("FILE_FACTURX_INVALID") from error
    read_facturx(destination)
    if not verify_pdfa(destination, folder):
        raise ToolError("FILE_VERIFY_FAILED")
    verified = verify_pdf(destination, len(reader.pages))
    return [report(destination, f"{Path(name).stem}-factur-x.pdf", pages=len(verified.pages))]


def check_facturx(source, folder):
    path, name = source
    read_facturx(path)
    if not verify_pdfa(path, folder):
        raise ToolError("FILE_FACTURX_PDFA_REQUIRED")
    destination = folder / "facturx.txt"
    destination.write_text(f"{name}\nPDF/A-3 ✓\nFactur-X · XMP ✓ · XSD ✓ · Schematron ✓\n", encoding="utf-8")
    return [report(destination, f"{Path(name).stem}-validation.txt")]


def certify(operation, sources, options, folder, secret):
    if operation == "pdf_sign_certificate":
        return sign(sources[0], folder, secret)
    if operation == "pdf_validate_signature":
        return check_signatures(sources[0], folder)
    if operation == "facturx_create":
        return create_facturx(sources, folder)
    return check_facturx(sources[0], folder)
