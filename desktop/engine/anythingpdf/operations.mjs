export const MAX_FILE_BATCH = 500;
// A request can describe two full batches, including UTF-8 names and chat context.
export const MAX_FILE_PLAN_BYTES = 640_000;

export const formats = Object.freeze({
  pdf: ["pdf"],
  image: ["jpg", "jpeg", "png", "webp", "heic", "heif", "avif", "tif", "tiff", "bmp", "gif", "svg"],
  office: ["doc", "docx", "odt", "rtf", "xls", "xlsx", "ods", "ppt", "pptx", "odp", "epub", "md", "html", "htm", "txt"],
  text_document: ["doc", "docx", "odt", "rtf"],
  data: ["xlsx", "csv", "json", "xml"],
  invoice_xml: ["xml"],
  media: ["mov", "mp4", "mkv", "webm", "avi", "m4v", "mpeg", "3gp", "mp3", "wav", "aac", "flac", "m4a", "ogg", "opus"],
});

const outputImage = ["jpg", "png", "webp", "avif", "tiff", "bmp", "gif"];
const outputVideo = ["mp4", "webm", "mkv", "mov", "gif"];
const outputAudio = ["mp3", "wav", "aac", "flac", "m4a", "ogg", "opus"];
const number = (min, max, integer = true) => ({ type: integer ? "integer" : "number", min, max });
const choice = (...values) => ({ type: "enum", values });
const size = number(1_000, 4_000_000_000);
const dim = number(1, 20_000);
const pages = { type: "pages" };
const box = { type: "box" };
const string = { type: "string" };
const flag = { type: "boolean" };
const pdf = (fr, en, options = {}, extra = {}) => ({ input: "pdf", module: "documents", fr, en, options, ...extra });
const image = (fr, en, options = {}, extra = {}) => ({ input: "image", module: "documents", fr, en, options, ...extra });
const media = (fr, en, options = {}, extra = {}) => ({ input: "media", module: "media", fr, en, options, ...extra });

export const operations = Object.freeze({
  images_to_pdf: image("Réunir les images en PDF", "Combine images into a PDF", {
    paper: choice("original", "a4", "a5", "letter"), dpi: number(72, 1200), maxBytes: size,
  }, { group: true, output: "pdf" }),
  pdf_to_images: pdf("Exporter les pages en images", "Export pages as images", {
    format: choice("jpg", "png"), dpi: number(36, 600), pages,
  }, { output: ["jpg", "png"] }),
  pdf_extract_images: pdf("Extraire les images incorporées", "Extract embedded images", { pages }, { output: ["jpg", "png", "jp2", "tiff"] }),
  pdf_merge: pdf("Fusionner les PDF", "Merge PDFs", {}, { group: true, output: "pdf" }),
  pdf_split: pdf("Diviser le PDF", "Split PDF", { pages, groupSize: number(1, 500) }, { output: "pdf" }),
  pdf_pages: pdf("Organiser les pages", "Organize pages", {
    action: choice("extract", "reorder", "remove", "rotate", "duplicate"), pages, degrees: choice(90, 180, 270),
  }, { required: ["action", "pages"], output: "pdf" }),
  pdf_compress: pdf("Compresser le PDF", "Compress PDF", { maxBytes: size, quality: choice("preserve", "high", "balanced", "small") }, { output: "pdf" }),
  pdf_numbers: pdf("Numéroter les pages", "Number pages", { start: number(1, 100_000) }, { output: "pdf" }),
  pdf_watermark: pdf("Ajouter un filigrane", "Add a watermark", { text: string, pages }, { required: ["text"], output: "pdf" }),
  pdf_annotate: pdf("Ajouter une annotation", "Add an annotation", {
    text: string, pages, box, kind: choice("note", "text"),
  }, { required: ["text"], output: "pdf" }),
  pdf_metadata: pdf("Modifier les métadonnées", "Edit metadata", { title: string, author: string, clear: flag }, { output: "pdf" }),
  pdf_repair: pdf("Réparer la structure du PDF", "Repair PDF structure", {}, { output: "pdf" }),
  pdf_protect: pdf("Protéger le PDF par mot de passe", "Password-protect PDF", {}, { secret: "password", output: "pdf" }),
  pdf_unlock: pdf("Ouvrir avec un mot de passe", "Open with a password", {}, { secret: "password", output: "pdf" }),
  pdf_compare: pdf("Comparer les PDF", "Compare PDFs", {}, { group: true, output: ["txt", "png"] }),
  image_convert: image("Convertir les images", "Convert images", {
    format: choice(...outputImage), quality: number(1, 100), background: choice("white", "black"), keepMetadata: flag,
  }, { required: ["format"], output: outputImage }),
  image_resize: image("Redimensionner les images", "Resize images", {
    width: number(0.1, 20_000, false), height: number(0.1, 20_000, false),
    unit: choice("px", "percent", "cm", "mm"), dpi: number(36, 1200), fit: choice("inside", "cover", "stretch"),
    format: choice(...outputImage), quality: number(1, 100),
  }, { output: outputImage }),
  image_compress: image("Compresser les images", "Compress images", {
    format: choice(...outputImage), maxBytes: size, quality: number(1, 100), allowResize: flag,
  }, { output: outputImage }),
  image_crop: image("Recadrer les images", "Crop images", { box }, { required: ["box"], output: outputImage }),
  image_rotate: image("Tourner les images", "Rotate images", { degrees: choice(90, 180, 270) }, { required: ["degrees"], output: outputImage }),
  image_scan: image("Redresser et améliorer les scans", "Straighten and enhance scans", {
    mode: choice("color", "grayscale", "blackwhite"), straighten: flag,
  }, { output: "png" }),
  image_strip: image("Supprimer les métadonnées", "Strip image metadata", {}, { output: outputImage }),
  image_background: image("Détourer les images", "Remove backgrounds", {
    background: choice("transparent", "white", "black"),
  }, { module: "vision", output: "png" }),
  image_upscale: image("Agrandir avec restauration", "Upscale and restore", { scale: choice(2, 4) }, { module: "vision", output: "png" }),
  image_id_sheet: image("Préparer une planche de photos d’identité", "Prepare a photo ID sheet", {
    preset: choice("fr", "us", "uk", "ca"), width: number(10, 100, false), height: number(10, 100, false), copies: number(1, 12),
  }, { module: "vision", output: "pdf" }),
  office_convert: {
    input: "office", module: "office", fr: "Convertir les documents Office et EPUB", en: "Convert Office documents and EPUB",
    options: { format: choice("pdf", "docx", "odt", "xlsx", "ods", "pptx", "odp", "epub", "md", "html", "txt"), pdfProfile: choice("pdfa3b") },
    required: ["format"], output: ["pdf", "docx", "odt", "xlsx", "ods", "pptx", "odp", "epub", "md", "html", "txt"],
  },
  data_convert: {
    input: "data", module: "documents", fr: "Convertir les données tabulaires", en: "Convert tabular data",
    options: { format: choice("xlsx", "csv", "json", "xml"), sheet: string, delimiter: choice(",", ";", "\t") },
    required: ["format"], output: ["xlsx", "csv", "json", "xml"],
  },
  document_ocr: {
    input: ["pdf", "image"], module: "ocr", fr: "Reconnaître le texte", en: "Recognize text",
    options: { format: choice("txt", "pdf"), language: choice("fra", "eng", "fra+eng"), pages }, output: ["txt", "pdf"],
  },
  document_reconstruct: {
    input: ["pdf", "image"], module: "layout", fr: "Reconstruire un document éditable", en: "Reconstruct an editable document",
    options: { format: choice("docx", "xlsx", "pptx", "csv", "md", "txt"), pages },
    required: ["format"], output: ["docx", "xlsx", "pptx", "csv", "md", "txt"],
  },
  invoice_extract: pdf("Extraire les factures vers Excel", "Extract invoices to Excel", {}, { module: "ocr", group: true, output: "xlsx" }),
  document_translate: {
    input: ["pdf", "text_document"], module: "translation", fr: "Traduire le document", en: "Translate document",
    options: { from: choice("fr", "en"), to: choice("fr", "en"), format: choice("docx", "pdf", "both") },
    required: ["to"], output: ["docx", "pdf"],
  },
  pdf_sign_certificate: pdf("Signer avec un certificat", "Sign with a certificate", {}, { module: "signature", secret: "certificate", output: "pdf" }),
  pdf_validate_signature: pdf("Vérifier les signatures numériques", "Validate digital signatures", {}, { module: "signature", output: "txt" }),
  facturx_create: {
    input: ["pdf", "invoice_xml"], module: "signature", group: true, fr: "Créer une facture Factur-X", en: "Package a PDF/A-3 invoice with its Factur-X XML",
    options: {}, output: "pdf",
  },
  facturx_validate: pdf("Valider une facture Factur-X", "Validate a Factur-X invoice", {}, { module: "signature", output: "txt" }),
  video_convert: media("Convertir ou compresser les vidéos", "Convert or compress videos", {
    format: choice(...outputVideo), width: dim, height: dim, quality: number(0, 51),
    start: number(0, 86400, false), end: number(0, 86400, false), maxBytes: size,
  }, { output: outputVideo }),
  video_frame: media("Extraire une image de la vidéo", "Extract a video frame", {
    at: number(0, 86400, false), format: choice("jpg", "png"),
  }, { output: ["jpg", "png"] }),
  audio_convert: media("Extraire ou convertir l’audio", "Extract or convert audio", {
    format: choice(...outputAudio), bitrate: number(24, 320), start: number(0, 86400, false), end: number(0, 86400, false),
  }, { required: ["format"], output: outputAudio }),
});

export const fileExtension = (name) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() || "";
export const knownExtension = (name) => Object.values(formats).some(values => values.includes(fileExtension(name)));
export const accepts = (tool, name) => [tool.input].flat().some(kind => formats[kind].includes(fileExtension(name)));

function validOption(value, rule) {
  if (rule.type === "enum") return rule.values.includes(value);
  if (rule.type === "boolean") return typeof value === "boolean";
  if (rule.type === "string") return typeof value === "string" && value.trim().length > 0 && value.length <= 250;
  if (rule.type === "pages") return Array.isArray(value) && value.length > 0 && value.length <= 500 &&
    value.every(page => Number.isInteger(page) && page >= 1 && page <= 500);
  if (rule.type === "box") return Array.isArray(value) && value.length === 4 &&
    value.every(item => Number.isFinite(item) && item >= 0 && item <= 20_000) && value[2] >= 1 && value[3] >= 1;
  return Number.isFinite(value) && value >= rule.min && value <= rule.max &&
    (rule.type !== "integer" || Number.isInteger(value));
}

export function validatePlan(value) {
  if (!Array.isArray(value) || !value.length || value.length > 12) throw new Error("FILE_PLAN_INVALID");
  return value.map((step) => {
    if (!step || typeof step !== "object" || !Object.hasOwn(operations, step.operation)) throw new Error("FILE_PLAN_INVALID");
    if (!Array.isArray(step.inputs) || !step.inputs.length || step.inputs.length > MAX_FILE_BATCH ||
        step.inputs.some(id => typeof id !== "string" || !/^(\$previous|\$all|[a-f0-9-]{36})$/.test(id)) ||
        new Set(step.inputs).size !== step.inputs.length) throw new Error("FILE_PLAN_INVALID");
    const tool = operations[step.operation];
    const options = step.options ?? {};
    if (!options || typeof options !== "object" || Array.isArray(options) ||
        Object.entries(options).some(([name, parameter]) => !Object.hasOwn(tool.options, name) || !validOption(parameter, tool.options[name])) ||
        tool.required?.some(name => !Object.hasOwn(options, name))) throw new Error("FILE_PLAN_INVALID");
    if ((step.operation === "image_resize" && ((!options.width && !options.height) ||
      (["cm", "mm"].includes(options.unit) && !options.dpi))) ||
      (options.pdfProfile && options.format !== "pdf") ||
      (options.end !== undefined && options.end <= (options.start ?? 0))) throw new Error("FILE_PLAN_INVALID");
    return { operation: step.operation, inputs: [...step.inputs], options: { ...options } };
  });
}
