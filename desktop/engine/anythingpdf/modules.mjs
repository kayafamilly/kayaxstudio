import { lstat, mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { downloadVerified } from "../voiceme-assets.mjs";
import { runTool } from "./media.mjs";

export const moduleNames = ["documents", "media", "office", "ocr", "vision", "layout", "translation", "signature"];
const fields = {
  documents: ["python/python.exe", "bin/resvg.exe", "bin/qpdf.exe", "site", "site/PIL/__init__.py", "site/pypdf/__init__.py"],
  media: ["bin/ffmpeg.exe", "bin/ffprobe.exe"],
  office: ["converter/x2t.exe", "converter/doctrenderer.dll", "converter/DoctRenderer.config",
    "converter/msvcp140.dll", "converter/vcruntime140.dll", "converter/vcruntime140_1.dll",
    "converter/fonts", "converter/sdkjs/word/sdk-all.bin", "converter/sdkjs/cell/sdk-all.bin",
    "converter/sdkjs/slide/sdk-all.bin", "bin/pandoc.exe"],
  ocr: ["site", "tessdata/fra.traineddata", "tessdata/eng.traineddata", "tessdata/osd.traineddata"],
  vision: ["site", "site/onnxruntime/__init__.py", "models/u2netp.onnx", "models/face-yunet.onnx", "models/realesrgan-x2.onnx", "models/realesrgan-x4.onnx"],
  layout: ["site", "models", "site/docling/document_converter.py", "models/docling-project--docling-layout-heron/model.safetensors",
    "models/docling-project--docling-models/model_artifacts/tableformer/accurate/tableformer_accurate.safetensors"],
  translation: ["site", "site/argostranslate/translate.py", "models/translate-en_fr-1_9/model/model.bin", "models/translate-en_fr-1_9/minisbd/en.onnx",
    "models/translate-fr_en-1_9/model/model.bin", "models/translate-fr_en-1_9/minisbd/fr.onnx"],
  signature: ["site", "site/facturx/__init__.py", "java/bin/java.exe", "verapdf/verapdf.jar"],
};
function dependencies(name, options, inputs) {
  if (name === "layout") return ["ocr"];
  if (name === "office" && options?.pdfProfile === "pdfa3b") return ["signature"];
  if (name !== "translation") return [];
  const translatedPdf = !options?.format || options.format !== "docx";
  const sourcePdf = inputs?.includes("pdf");
  const officeInput = inputs?.some(extension => ["doc", "odt", "rtf"].includes(extension));
  return [...(sourcePdf ? ["ocr", "layout"] : []), ...(translatedPdf || officeInput ? ["office"] : [])];
}
const maximum = 4 * 1024 ** 3;
const validDigest = /^[a-f0-9]{64}$/;
const validVersion = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const lockedFile = error => ["EACCES", "EBUSY", "EPERM"].includes(error.code);

async function renameRuntime(from, to, signal) {
  // Windows may briefly hold newly extracted executables open for scanning.
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (!lockedFile(error) || attempt >= 9) throw error;
      await delay(Math.min(50 * 2 ** attempt, 700), undefined, { signal });
    }
  }
}

export function readFileModules(bundle) {
  const descriptor = bundle.files["runtimes.json"];
  if (!descriptor) return null;
  const modules = JSON.parse(Buffer.from(descriptor, "base64").toString("utf8"));
  if (modules?.format !== 1 || modules?.platform !== "win32-x64" ||
      !modules.entries || Object.keys(modules.entries).length !== moduleNames.length) throw new Error("INVALID_PACKAGE");
  for (const name of moduleNames) {
    const file = modules.entries[name];
    if (!file || typeof file.version !== "string" || typeof file.sha256 !== "string" ||
        !validVersion.test(file.version) || !validDigest.test(file.sha256) ||
        !Number.isSafeInteger(file.size) || file.size < 1 || file.size > maximum) throw new Error("INVALID_PACKAGE");
  }
  return modules.entries;
}

export function fileModulePath(name, file) {
  return `runtimes/anythingpdf/${name}/${file.version}/${file.sha256}.zip`;
}

export async function validFileModuleFolder(folder, name) {
  if (!Object.hasOwn(fields, name)) return false;
  const entries = await Promise.all([...fields[name], "LICENSES.txt"].map(value => lstat(join(folder, value)).catch(() => null)));
  return entries.every((entry, index) => entry && (["site", "models", "converter/fonts"].includes(fields[name][index])
    ? entry.isDirectory() : entry.isFile() && entry.size > 0));
}

export function createModuleResolver({ root, entries, feed, progress }) {
  const installs = new Map();
  const installed = new Map();
  const tar = join(process.env.SystemRoot || "C:/Windows", "System32", "tar.exe");
  let fontPreparation;

  async function prepareOfficeFonts(office, signal) {
    const fonts = join(office, "font-cache");
    const ready = async () => (await Promise.all(["AllFonts.js", "font_selection.bin"].map(name =>
      stat(join(fonts, name)).catch(() => null)))).every(info => info?.isFile() && info.size > 0);
    if (await ready()) return fonts;
    if (fontPreparation) return fontPreparation;

    fontPreparation = (async () => {
      const temporary = await mkdtemp(join(office, "fonts-"));
      const invalid = temporary + "-invalid";
      try {
        const converter = join(office, "converter");
        await runTool(join(converter, "x2t.exe"), ["-create-allfonts", temporary, join(converter, "fonts")],
          { cwd: temporary, signal, timeout: 120_000 });
        signal?.throwIfAborted();
        if (await ready()) return fonts;
        await renameRuntime(fonts, invalid, signal).catch(error => {
          if (error.code !== "ENOENT") throw lockedFile(error) ? new Error("FILE_MODULE_BUSY") : error;
        });
        try {
          await renameRuntime(temporary, fonts, signal);
        } catch (error) {
          if (!await ready()) throw lockedFile(error) ? new Error("FILE_MODULE_BUSY") : error;
        }
        if (!await ready()) throw new Error("FILE_MODULE_INVALID");
        return fonts;
      } finally {
        await rm(temporary, { recursive: true, force: true }).catch(() => {});
        await rm(invalid, { recursive: true, force: true }).catch(() => {});
      }
    })();
    try { return await fontPreparation; }
    finally { fontPreparation = undefined; }
  }

  async function install(name, signal) {
    const file = entries?.[name];
    if (!file || process.platform !== "win32" || process.arch !== "x64") throw new Error("FILE_MODULE_MISSING");
    const key = `${name}-${file.version}-${file.sha256}`;
    const destination = join(root, key);
    if (await validFileModuleFolder(destination, name)) return destination;
    if (installs.has(name)) return installs.get(name);
    const pending = (async () => {
      signal?.throwIfAborted();
      await mkdir(root, { recursive: true });
      const temporary = await mkdtemp(join(root, "install-"));
      try {
        const zip = join(temporary, "runtime.zip");
        const unpacked = join(temporary, "runtime");
        await mkdir(unpacked);
        try {
          await downloadVerified(new URL(fileModulePath(name, file), feed), zip, signal, file,
            (percent) => progress?.({ module: name, percent, bytes: file.size }));
        } catch {
          signal?.throwIfAborted();
          throw new Error("FILE_MODULE_DOWNLOAD");
        }
        // The exact archive bytes are authorized by the Store signature before extraction.
        await runTool(tar, ["-xf", zip, "-C", unpacked], { cwd: temporary, signal, timeout: 30 * 60 * 1000 });
        if (!await validFileModuleFolder(unpacked, name)) throw new Error("FILE_MODULE_INVALID");
        signal?.throwIfAborted();
        if (await stat(destination).then(() => true, () => false)) {
          if (await validFileModuleFolder(destination, name)) return destination;
          try {
            await renameRuntime(destination, join(temporary, "invalid-cache"), signal);
          } catch (error) {
            signal?.throwIfAborted();
            if (await validFileModuleFolder(destination, name)) return destination;
            if (error.code !== "ENOENT") throw new Error(lockedFile(error) ? "FILE_MODULE_BUSY" : "FILE_MODULE_INVALID");
          }
        }
        try {
          await renameRuntime(unpacked, destination, signal);
        } catch (error) {
          signal?.throwIfAborted();
          if (!["EEXIST", "ENOTEMPTY"].includes(error.code) && !lockedFile(error)) throw error;
          if (!await validFileModuleFolder(destination, name)) throw lockedFile(error) ? new Error("FILE_MODULE_BUSY") : error;
        }
        return destination;
      } finally {
        await rm(temporary, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
      }
    })();
    installs.set(name, pending);
    try { return await pending; }
    finally { installs.delete(name); }
  }

  return async (name, signal = AbortSignal.timeout(30 * 60 * 1000), context) => {
    const required = name === "media" ? ["media"] : ["documents", ...dependencies(name, context?.options, context?.inputs), name]
      .filter((module, index, modules) => modules.indexOf(module) === index);
    for (const dependency of required) {
      const cached = installed.get(dependency);
      if (!cached || !await validFileModuleFolder(cached, dependency)) {
        installed.set(dependency, await install(dependency, signal));
      }
    }
    const folder = (module, ...paths) => installed.has(module) ? join(installed.get(module), ...paths) : undefined;
    const sites = required.filter(module => fields[module].includes("site")).map(module => folder(module, "site"));
    const office = required.includes("office") ? folder("office") : undefined;
    const officeFonts = office ? await prepareOfficeFonts(office, signal) : undefined;
    return {
      python: folder("documents", "python", "python.exe"),
      ffmpeg: folder("media", "bin", "ffmpeg.exe"),
      ffprobe: folder("media", "bin", "ffprobe.exe"),
      office: office && join(office, "converter", "x2t.exe"),
      pandoc: folder("office", "bin", "pandoc.exe"),
      resvg: folder("documents", "bin", "resvg.exe"),
      qpdf: folder("documents", "bin", "qpdf.exe"),
      env: {
        ANYTHINGPDF_RUNTIME_SITE: sites.join(delimiter),
        ...(officeFonts && { ANYTHINGPDF_OFFICE_FONTS: officeFonts }),
        ...(folder("ocr") && { TESSDATA_PREFIX: folder("ocr", "tessdata") }),
        ...(folder("layout") && { ANYTHINGPDF_LAYOUT_MODELS: folder("layout", "models") }),
        ...(folder("vision") && { ANYTHINGPDF_VISION_MODELS: folder("vision", "models") }),
        ...(folder("translation") && { ARGOS_PACKAGES_DIR: folder("translation", "models") }),
        ...(folder("signature") && {
          ANYTHINGPDF_JAVA: folder("signature", "java", "bin", "java.exe"),
          ANYTHINGPDF_VERAPDF_JAR: folder("signature", "verapdf", "verapdf.jar"),
        }),
      },
    };
  };
}
