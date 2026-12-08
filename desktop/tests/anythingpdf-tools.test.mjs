import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFileWorkspace } from "../engine/anythingpdf/workspace.mjs";
import { accepts, operations, validatePlan } from "../engine/anythingpdf/operations.mjs";
import { createModuleResolver, fileModulePath } from "../engine/anythingpdf/modules.mjs";
import { fileDigest } from "../engine/voiceme-assets.mjs";
import { PDFDocument, StandardFonts } from "pdf-lib";

const step = (operation, inputs = ["$all"], options = {}) => ({ operation, inputs, options });
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const python = process.env.ANYTHINGPDF_PYTHON || "python";

test("validate tool arguments, accepted sources and command-independent shape", () => {
  assert.throws(() => validatePlan([step("command", ["$all"], { command: "dir" })]), /FILE_PLAN_INVALID/);
  assert.throws(() => validatePlan([step("pdf_to_images", ["D:/sample.pdf"])]), /FILE_PLAN_INVALID/);
  assert.throws(() => validatePlan([step("video_convert", ["$all"], { format: "mp4", input: "http://example.com" })]), /FILE_PLAN_INVALID/);
  assert.throws(() => validatePlan([step("image_resize", ["$all"], { width: 20, unit: "mm" })]), /FILE_PLAN_INVALID/);
  assert.deepEqual(validatePlan([step("pdf_to_images", ["$all"], { format: "png", pages: [2] })]),
    [step("pdf_to_images", ["$all"], { format: "png", pages: [2] })]);
  assert.ok(accepts(operations.document_translate, "report.docx"));
  assert.ok(accepts(operations.document_translate, "report.pdf"));
  assert.equal(accepts(operations.document_translate, "report.xlsx"), false);
});

test("desktop workspace produces a numbered PDF under the requested size, renders a page and exports once", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-test-"));
  const incoming = join(tmp, "incoming");
  const exported = join(tmp, "export");
  await mkdir(incoming);
  await mkdir(exported);
  const photos = ["02.jpg", "01.png"].map(name => join(incoming, name));
  execFileSync(python, ["-c", "import sys; from PIL import Image, ImageDraw; [(lambda im, p: (ImageDraw.Draw(im).text((90,100),p[-6:],fill='black'),im.save(p)))(Image.new('RGB',(1100,800),'#aaccee'),p) for p in sys.argv[1:]]", ...photos]);
  const original = digest(await readFile(photos[0]));
  let authorizations = 0;
  const workspace = createFileWorkspace({
    root: join(tmp, "workspace"), pick: async () => [incoming], pickExport: async () => exported,
    progress: () => {}, authorize: async () => { authorizations++; }, locale: "fr",
  });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const attached = await workspace.invoke("choose", "directory");
  assert.deepEqual(attached.map(file => file.name), ["01.png", "02.jpg"]);
  const job = {
    jobId: randomUUID(), selected: attached.map(file => file.id),
    steps: [step("images_to_pdf", ["$all"], { paper: "a4", maxBytes: 500_000 }),
      step("pdf_numbers", ["$previous"], { start: 10 })],
  };
  const result = await workspace.invoke("run", job);
  assert.deepEqual(result.failures, []);
  assert.equal(result.outputs.length, 1);
  assert.equal(result.outputs[0].details.pages, 2);
  assert.ok(result.outputs[0].bytes < 500_000);
  const bytes = await workspace.invoke("preview", result.outputs[0].id);
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
  const rendered = await workspace.invoke("run", {
    jobId: randomUUID(), selected: [], previous: result.outputs.map(file => file.id),
    steps: [step("pdf_to_images", ["$previous"], { format: "png", dpi: 144, pages: [2] })],
  });
  assert.deepEqual(rendered.failures, []);
  assert.equal(rendered.outputs[0].details.width, 1191);
  assert.equal(await workspace.invoke("export", job.jobId), true);
  assert.equal(await workspace.invoke("export", job.jobId), true);
  assert.equal(authorizations, 1);
  assert.equal((await readdir(exported)).length, 2);
  assert.equal(digest(await readFile(photos[0])), original);
});

test("desktop workspace retains both independent FFmpeg outputs", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-media-"));
  const media = join(tmp, "example.mov");
  execFileSync(process.env.ANYTHINGPDF_FFMPEG || "ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=360x240:rate=30",
    "-f", "lavfi", "-i", "sine=frequency=600", "-c:v", "libx264", "-c:a", "aac", "-t", "2", media,
  ]);
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "en" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const attached = await workspace.invoke("add", [media]);
  const result = await workspace.invoke("run", {
    jobId: randomUUID(), selected: attached.map(file => file.id),
    steps: [step("video_convert", ["$all"], { format: "mp4", width: 180 }),
      step("audio_convert", ["$all"], { format: "mp3" })],
  });
  assert.deepEqual(result.failures, []);
  assert.equal(result.outputs.length, 2);
  assert.equal(result.outputs[0].details.video, "h264");
  assert.equal(result.outputs[0].details.width, 180);
  assert.equal(result.outputs[0].details.height, 120);
  assert.equal(result.outputs[1].details.audio, "mp3");
  assert.equal(result.outputs[1].details.video, undefined);
});

test("video compression meets the byte cap without shortening the requested clip", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-video-cap-"));
  const input = join(tmp, "sample.webm");
  execFileSync(process.env.ANYTHINGPDF_FFMPEG || "ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x200:rate=24",
    "-f", "lavfi", "-i", "sine=frequency=330", "-t", "3", "-c:v", "libvpx-vp9", "-c:a", "libopus", input,
  ]);
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "en" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const attached = await workspace.invoke("add", [input]);
  const result = await workspace.invoke("run", {
    jobId: randomUUID(), selected: attached.map(file => file.id),
    steps: [step("video_convert", ["$all"], { format: "mp4", width: 200, start: 0.48, end: 1.82, maxBytes: 90_000 })],
  });
  assert.deepEqual(result.failures, []);
  const [output] = result.outputs;
  assert.ok(output.bytes <= 90_000);
  assert.equal(output.details.width, 200);
  assert.ok(Math.abs(output.details.duration - 1.34) < 0.16);
});

test("desktop workspace retries only invalid batch items", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-retry-"));
  const valid = join(tmp, "correct.csv");
  const invalid = join(tmp, "wrong.json");
  await writeFile(valid, "name,total\nhello,15\n");
  await writeFile(invalid, "[[1,2]]");
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "en" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const attached = await workspace.invoke("add", [valid, invalid]);
  const job = { jobId: randomUUID(), selected: attached.map(file => file.id), steps: [step("data_convert", ["$all"], { format: "xlsx" })] };
  const result = await workspace.invoke("run", job);
  assert.equal(result.outputs.length, 1);
  assert.equal(result.failures.length, 1);
  assert.equal(result.canRetry, true);
  const retry = await workspace.invoke("retry", job);
  assert.deepEqual(retry, result);
  const unchangedPlan = await workspace.invoke("retry", {
    ...job, steps: [step("data_convert", ["$all"], { format: "csv" })],
  });
  assert.deepEqual(unchangedPlan, result);

  await writeFile(invalid, '{"name":"new","total":17}');
  await assert.rejects(workspace.invoke("preview", attached[1].id), /FILE_INPUT_CHANGED/);
  const [revised] = await workspace.invoke("add", [invalid]);
  assert.notEqual(revised.id, attached[1].id);
  assert.equal(revised.attachmentId, attached[1].attachmentId);
  assert.deepEqual(await workspace.invoke("add", [invalid]), [revised]);
  const reprocessed = await workspace.invoke("run", { ...job, jobId: randomUUID(), selected: [revised.id] });
  assert.deepEqual(reprocessed.failures, []);
  assert.equal(reprocessed.outputs.length, 1);
});

test("independent results survive earlier input failures and a later engine download failure", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-independent-"));
  const first = join(tmp, "first.pdf");
  const second = join(tmp, "second.pdf");
  const invalid = join(tmp, "invalid.csv");
  const media = join(tmp, "movie.mp4");
  const document = await PDFDocument.create();
  document.addPage();
  const bytes = await document.save();
  await Promise.all([writeFile(first, bytes), writeFile(second, bytes), writeFile(invalid, "name,total\nStudio,42"),
    writeFile(media, "fake media payload")]);
  const workspace = createFileWorkspace({
    root: join(tmp, "workspace"), locale: "en", resolveBinaries: module => {
      if (module === "media") throw new Error("FILE_MODULE_DOWNLOAD");
      return { python, env: { ANYTHINGPDF_RUNTIME_SITE: process.env.ANYTHINGPDF_RUNTIME_SITE } };
    },
  });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const [bad, one, two, movie] = await workspace.invoke("add", [invalid, first, second, media]);
  const result = await workspace.invoke("run", {
    jobId: randomUUID(), selected: [],
    steps: [step("pdf_numbers", [bad.id]), step("pdf_numbers", [one.id, two.id]), step("pdf_merge", ["$previous"]),
      step("video_convert", [movie.id], { format: "mp4" })],
  });
  assert.equal(result.outputs.length, 1);
  assert.equal(result.outputs[0].details.pages, 2);
  assert.deepEqual(result.failures.map(({ code, step }) => [code, step]), [["FILE_UNSUPPORTED", 0], ["FILE_MODULE_DOWNLOAD", 3]]);
  assert.equal(result.canRetry, false);
  await assert.rejects(workspace.invoke("retry", { jobId: result.jobId }), /FILE_PLAN_INVALID/);
  await assert.rejects(workspace.invoke("run", {
    jobId: randomUUID(), selected: [], steps: [step("pdf_merge", ["$previous"])],
  }), /FILE_INPUT_MISSING/);
});

test("a new password can unlock the original PDF on retry", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-password-retry-"));
  const source = join(tmp, "example.pdf");
  const document = await PDFDocument.create();
  document.addPage();
  await writeFile(source, await document.save());
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "en" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const [attached] = await workspace.invoke("add", [source]);
  const locked = await workspace.invoke("run", { jobId: randomUUID(), selected: [attached.id],
    steps: [step("pdf_protect")], secret: { password: "fixture password" } });
  assert.deepEqual(locked.failures, []);
  const jobId = randomUUID();
  const failed = await workspace.invoke("run", { jobId, selected: [], previous: [locked.outputs[0].id],
    steps: [step("pdf_unlock", ["$previous"])], secret: { password: "wrong password" } });
  assert.equal(failed.failures[0].code, "FILE_PASSWORD_REQUIRED");
  assert.equal(failed.canRetry, true);
  const result = await workspace.invoke("retry", { jobId, secret: { password: "fixture password" } });
  assert.deepEqual(result.failures, []);
  assert.equal((await PDFDocument.load(await workspace.invoke("preview", result.outputs[0].id))).getPageCount(), 1);
});

test("cancelling a request during engine preparation keeps the attachment available", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-cancel-"));
  const input = join(tmp, "sample.csv");
  await writeFile(input, "Name,Amount\nStudio,42\n");
  const ready = Promise.withResolvers();
  const workspace = createFileWorkspace({
    root: join(tmp, "workspace"), locale: "en",
    resolveBinaries: (_name, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      ready.resolve();
    }),
  });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const [attachment] = await workspace.invoke("add", [input]);
  const running = workspace.invoke("run", {
    jobId: randomUUID(), selected: [attachment.id],
    steps: [step("data_convert", ["$all"], { format: "xlsx" })],
  });
  const cancelled = assert.rejects(running, /FILE_CANCELLED/);
  await ready.promise;
  await workspace.invoke("cancel");
  await cancelled;
  assert.equal(new TextDecoder().decode(await workspace.invoke("preview", attachment.id)), "Name,Amount\nStudio,42\n");
});

test("a workspace can recover after its temporary directory could not be created", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-workspace-recovery-"));
  const root = join(tmp, "workspace");
  const input = join(tmp, "sample.csv");
  await Promise.all([writeFile(root, "blocks folder creation"), writeFile(input, "name,total\nStudio,42\n")]);
  const workspace = createFileWorkspace({ root, locale: "en" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const [source] = await workspace.invoke("add", [input]);
  const job = { jobId: randomUUID(), selected: [source.id], steps: [step("data_convert", ["$all"], { format: "xlsx" })] };
  await assert.rejects(workspace.invoke("run", job), { code: "EEXIST" });
  await rm(root);
  const result = await workspace.invoke("run", job);
  assert.deepEqual(result.failures, []);
  assert.equal(result.outputs[0].name, "sample.xlsx");
});

test("OCR makes a French scan searchable and preserves its visible pixels", async (t) => {
  assert.ok(process.env.TESSDATA_PREFIX, "Set TESSDATA_PREFIX to the French and English trained data");
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-ocr-"));
  const source = join(tmp, "scan.png");
  const font = new URL("../../scripts/vibepdf-resources/NotoSans-Regular.ttf", import.meta.url);
  execFileSync(python, ["-c", [
    "from PIL import Image, ImageDraw, ImageFont",
    "from urllib.request import url2pathname",
    "from urllib.parse import urlsplit",
    "import sys",
    "image=Image.new('RGB',(1150,640),'white')",
    "font=ImageFont.truetype(url2pathname(urlsplit(sys.argv[2]).path),42)",
    "draw=ImageDraw.Draw(image)",
    "draw.multiline_text((74,80),'ATELIER RIVAGE\\nRéférence de commande 18427\\nMontant de la facture 125,00 euros',font=font,spacing=15,fill='black')",
    "image.save(sys.argv[1])",
  ].join("\n"), source, font.href]);
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "fr" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const attached = await workspace.invoke("add", [source]);
  const scan = await workspace.invoke("run", {
    jobId: randomUUID(), selected: attached.map(file => file.id),
    steps: [step("images_to_pdf", ["$all"], { paper: "original", dpi: 180 })],
  });
  assert.deepEqual(scan.failures, []);
  const result = await workspace.invoke("run", {
    jobId: randomUUID(), selected: [], previous: scan.outputs.map(file => file.id),
    steps: [step("document_ocr", ["$previous"], { format: "pdf", language: "fra" })],
  });
  assert.deepEqual(result.failures, []);
  const bytes = await workspace.invoke("preview", result.outputs[0].id);
  const output = join(tmp, "result.pdf");
  const original = join(tmp, "before.pdf");
  await writeFile(output, bytes);
  await writeFile(original, await workspace.invoke("preview", scan.outputs[0].id));
  const text = execFileSync(python, ["-c",
    "from pypdf import PdfReader; from pypdfium2 import PdfDocument; import sys; a,b=map(PdfDocument,sys.argv[1:]); assert a[0].render().to_pil().tobytes()==b[0].render().to_pil().tobytes(); print(PdfReader(sys.argv[2]).pages[0].extract_text())",
    original, output], { encoding: "utf8" });
  assert.match(text, /ATELIER\s+RIVAGE/i);
  assert.match(text, /18427/);
  assert.match(text, /125,00/);
});

test("150 local invoices produce auditable numeric Excel rows and identify duplicates", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-invoices-"));
  const incoming = join(tmp, "incoming");
  await mkdir(incoming);
  for (let index = 1; index <= 149; index++) {
    const invoice = await PDFDocument.create();
    const page = invoice.addPage();
    page.drawText(`Fournisseur: Atelier ${index}\nFacture n° F-${index}\nDate: 02/12/2026\nTotal HT: 100,00 EUR\nTVA: 20,00 EUR\nTotal TTC: 120,00 EUR`,
      { x: 80, y: 700, font: await invoice.embedFont(StandardFonts.Helvetica), size: 13, lineHeight: 22 });
    await writeFile(join(incoming, `invoice-${index}.pdf`), await invoice.save());
  }
  await writeFile(join(incoming, "invoice-150.pdf"), await readFile(join(incoming, "invoice-1.pdf")));
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "fr" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const selected = await workspace.invoke("add", [incoming]);
  const result = await workspace.invoke("run", {
    jobId: randomUUID(), selected: selected.map(file => file.id),
    steps: [step("invoice_extract")],
  });
  assert.deepEqual(result.failures, []);
  assert.equal(result.outputs[0].details.rows, 150);
  const target = join(tmp, "factures.xlsx");
  await writeFile(target, await workspace.invoke("preview", result.outputs[0].id));
  const data = JSON.parse(execFileSync(python, ["-c", [
    "import json,sys",
    "from openpyxl import load_workbook",
    "print(json.dumps(list(load_workbook(sys.argv[1], read_only=True).active.values)))",
  ].join("\n"), target], { encoding: "utf8" }));
  assert.equal(data.length, 151);
  for (const row of data.slice(1, 150)) assert.deepEqual(row.slice(4, 7), [100, 20, 120]);
  assert.equal(data.at(-1)[7], "Doublon exact");
});

test("certificate signing uses the selected local PKCS#12 and validates the signed PDF", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-certificate-"));
  const certificate = join(tmp, "test.p12");
  const pdf = join(tmp, "original.pdf");
  const original = await PDFDocument.create();
  original.addPage().drawText("AnythingPDF test signature", { x: 80, y: 690 });
  await writeFile(pdf, await original.save());
  execFileSync(python, ["-c", [
    "from cryptography import x509",
    "from cryptography.hazmat.primitives import hashes, serialization",
    "from cryptography.hazmat.primitives.asymmetric import rsa",
    "from cryptography.hazmat.primitives.serialization.pkcs12 import serialize_key_and_certificates",
    "from datetime import datetime, timedelta, timezone",
    "from pathlib import Path",
    "import sys",
    "key = rsa.generate_private_key(public_exponent=65537, key_size=2048)",
    "now = datetime.now(timezone.utc)",
    "name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, 'AnythingPDF test certificate')])",
    "cert = x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=1)).add_extension(x509.KeyUsage(digital_signature=True, content_commitment=True, key_encipherment=False, data_encipherment=False, key_agreement=False, key_cert_sign=False, crl_sign=False, encipher_only=False, decipher_only=False), critical=True).sign(key, hashes.SHA256())",
    "Path(sys.argv[1]).write_bytes(serialize_key_and_certificates(b'test', key, cert, None, serialization.BestAvailableEncryption(b'test-password')))",
  ].join("\n"), certificate]);
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "en", pickCertificate: async () => certificate });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const selected = await workspace.invoke("add", [pdf]);
  const job = { jobId: randomUUID(), selected: selected.map(file => file.id), steps: [step("pdf_sign_certificate")],
    secret: { password: "test-password" } };
  const result = await workspace.invoke("run", job);
  assert.deepEqual(result.failures, []);
  assert.equal(result.outputs[0].details.pages, 1);
  assert.deepEqual(result.outputs[0].warnings, ["FILE_CERTIFICATE_UNTRUSTED"]);
  const validation = await workspace.invoke("run", {
    jobId: randomUUID(), selected: [], previous: result.outputs.map(file => file.id), steps: [step("pdf_validate_signature", ["$previous"])],
  });
  assert.deepEqual(validation.failures, []);
  assert.equal(validation.outputs[0].details.signatures, 1);
  assert.deepEqual(validation.outputs[0].warnings, ["FILE_CERTIFICATE_UNTRUSTED"]);
});

test("Office files round-trip through editable DOCX and searchable PDF", async (t) => {
  assert.ok(process.env.ANYTHINGPDF_OFFICE && process.env.ANYTHINGPDF_OFFICE_FONTS && process.env.ANYTHINGPDF_PANDOC,
    "Configure the development paths for the packaged Office engines and font cache");
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-office-"));
  const source = join(tmp, "report.md");
  await writeFile(source, "# Atelier Rivage\n\nRéférence 18427.\n\n| Article | Prix |\n| --- | ---: |\n| Papier | 125 |\n");
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "fr" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const selected = await workspace.invoke("add", [source]);
  const office = await workspace.invoke("run", {
    jobId: randomUUID(), selected: selected.map(file => file.id), steps: [step("office_convert", ["$all"], { format: "docx" })],
  });
  assert.deepEqual(office.failures, []);
  const docx = join(tmp, "report.docx");
  await writeFile(docx, await workspace.invoke("preview", office.outputs[0].id));
  execFileSync(python, ["-c",
    "from docx import Document; import sys; d=Document(sys.argv[1]); assert any('18427' in p.text for p in d.paragraphs); assert d.tables[0].cell(1,1).text=='125'",
    docx]);
  const converted = await workspace.invoke("run", {
    jobId: randomUUID(), selected: [], previous: office.outputs.map(file => file.id),
    steps: [step("office_convert", ["$previous"], { format: "pdf" })],
  });
  assert.deepEqual(converted.failures, []);
  const pdf = join(tmp, "report.pdf");
  await writeFile(pdf, await workspace.invoke("preview", converted.outputs[0].id));
  const text = execFileSync(python, ["-c",
    "from pypdf import PdfReader; import sys; print(PdfReader(sys.argv[1]).pages[0].extract_text(extraction_mode='layout'))", pdf],
  { encoding: "utf8" });
  assert.match(text, /Atelier\s*Rivage/);
  assert.match(text, /18427/);
  assert.match(text, /125/);
});

test("500 HEIC photos resize to JPEG in their original batch order", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-heic-"));
  const incoming = join(tmp, "incoming");
  await mkdir(incoming);
  const seed = join(tmp, "seed.heic");
  execFileSync(python, ["-c",
    "from PIL import Image; from pillow_heif import register_heif_opener; import sys; register_heif_opener(); Image.new('RGB',(320,240),'#c79956').save(sys.argv[1])",
    seed]);
  const photo = await readFile(seed);
  for (let index = 1; index <= 500; index++) await writeFile(join(incoming, `photo-${index}.heic`), photo);
  const workspace = createFileWorkspace({ root: join(tmp, "workspace"), locale: "en" });
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  const attached = await workspace.invoke("add", [incoming]);
  assert.equal(attached.length, 500);
  const result = await workspace.invoke("run", {
    jobId: randomUUID(), selected: attached.map(file => file.id),
    steps: [step("image_resize", ["$all"], { format: "jpg", width: 160 })],
  });
  assert.deepEqual(result.failures, []);
  assert.equal(result.outputs.length, 500);
  assert.equal(result.outputs[0].name, "photo-1-resize.jpg");
  assert.equal(result.outputs.at(-1).name, "photo-500-resize.jpg");
  assert.ok(result.outputs.every(file => file.details.width === 160 && file.details.height === 120));
});

test("a clean Windows profile verifies, retries and reuses the FFmpeg module", { skip: process.platform !== "win32" }, async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "anythingpdf-module-"));
  const assets = join(tmp, "assets");
  const root = join(tmp, "installed");
  const archivePath = process.env.ANYTHINGPDF_QA_MEDIA_ARCHIVE;
  const zip = archivePath || join(tmp, "media.zip");
  if (!archivePath) {
    assert.ok(process.env.ANYTHINGPDF_FFMPEG && process.env.ANYTHINGPDF_FFPROBE, "Use explicit FFmpeg and FFprobe binary paths");
    await mkdir(join(assets, "bin"), { recursive: true });
    await copyFile(process.env.ANYTHINGPDF_FFMPEG, join(assets, "bin", "ffmpeg.exe"));
    await copyFile(process.env.ANYTHINGPDF_FFPROBE, join(assets, "bin", "ffprobe.exe"));
    await writeFile(join(assets, "LICENSES.txt"), "Local test fixture for FFmpeg. https://ffmpeg.org/legal.html\n");
    const tar = join(process.env.SystemRoot, "System32", "tar.exe");
    execFileSync(tar, ["-a", "-cf", zip, "-C", assets, "."]);
  }
  const descriptor = { size: (await stat(zip)).size, sha256: await fileDigest(zip), version: "1.0.0" };
  let transfers = 0;
  const server = createServer((request, response) => {
    assert.equal(request.url, "/" + fileModulePath("media", descriptor));
    if (++transfers === 1) return response.end(Buffer.alloc(120));
    response.setHeader("Content-Length", descriptor.size);
    const archive = createReadStream(zip);
    archive.on("error", () => response.destroy());
    archive.pipe(response);
  });
  await new Promise(ready => server.listen(0, "127.0.0.1", ready));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(ready => server.close(ready));
    await rm(tmp, { recursive: true, force: true });
  });
  const createResolver = () => createModuleResolver({
    root, feed: `http://127.0.0.1:${server.address().port}/`, entries: { media: descriptor },
  });
  const resolver = createResolver();
  await assert.rejects(resolver("media"), /FILE_MODULE_DOWNLOAD/);
  assert.deepEqual(await readdir(root), []);
  const binaries = await resolver("media");
  assert.match(execFileSync(binaries.ffmpeg, ["-version"], { encoding: "utf8" }), /ffmpeg version/);
  assert.equal((await createResolver()("media")).ffprobe, binaries.ffprobe);
  assert.equal(transfers, 2);
  await rm(binaries.ffprobe);
  assert.equal((await resolver("media")).ffprobe, binaries.ffprobe);
  assert.match(execFileSync(binaries.ffprobe, ["-version"], { encoding: "utf8" }), /ffprobe version/);
  assert.equal(transfers, 3);
});
