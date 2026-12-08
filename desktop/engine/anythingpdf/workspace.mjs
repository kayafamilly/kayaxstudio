import { randomUUID } from "node:crypto";
import { copyFile, lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, parse, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { accepts, fileExtension, knownExtension, MAX_FILE_BATCH as MAX_FILES, operations, validatePlan } from "./operations.mjs";
import { runTool, transformMedia } from "./media.mjs";

const MAX_FILE_BYTES = 16 * 1024 ** 3;
const MAX_PREVIEW_BYTES = 30 * 1024 ** 2;
const idPattern = /^[a-f0-9-]{36}$/;
const runtime = fileURLToPath(new URL("./runtime/run.py", import.meta.url))
  .replace(/([\\/])app\.asar([\\/])/, "$1app.asar.unpacked$2");
const unavailable = (error) => /^FILE_[A-Z_]+$/.test(error?.message) ? error.message : "FILE_TOOL_FAILED";

function displayName(name) {
  const extension = fileExtension(name).slice(0, 8).replace(/[^a-z0-9]/g, "");
  const stem = parse(basename(name)).name.normalize("NFC")
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_").trim().replace(/[ .]+$/g, "").slice(0, 132);
  const safe = !stem || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(stem) ? `fichier-${stem}` : stem;
  return extension ? `${safe}.${extension}` : safe;
}

function fileDescriptor(file) {
  const { id, name, bytes, attachmentId, details, warnings } = file;
  return { id, name, bytes, ...(attachmentId && { attachmentId }), ...(details && { details }), ...(warnings?.length && { warnings }) };
}

function fileRevision(info) {
  return `${info.dev}:${info.ino}:${info.mtimeMs}:${info.ctimeMs}`;
}

function sameRevision(file, info) {
  return info.isFile() && info.size === file.bytes && file.revision === fileRevision(info);
}

async function assertCurrent(file) {
  const [info, path] = await Promise.all([stat(file.path), realpath(file.path)]).catch(() => []);
  if (!info || resolve(path) !== resolve(file.path) || !sameRevision(file, info)) throw new Error("FILE_INPUT_CHANGED");
}

async function collectFiles(paths) {
  const found = new Map();
  let visited = 0;
  async function visit(path, depth) {
    if (depth > 32 || ++visited > 10_000 || found.size >= MAX_FILES + 1) throw new Error("FILE_BATCH_LIMIT");
    const info = await lstat(path);
    if (info.isSymbolicLink()) return;
    if (info.isDirectory()) {
      const entries = await readdir(path, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      for (const entry of entries) {
        if (entry.isDirectory() || entry.isFile() && knownExtension(entry.name)) await visit(join(path, entry.name), depth + 1);
      }
      return;
    }
    if (info.isFile() && knownExtension(path) && info.size > 0 && info.size <= MAX_FILE_BYTES) {
      const canonical = await realpath(path);
      found.set(canonical.toLowerCase(), {
        id: randomUUID(), name: displayName(basename(path)), path: canonical, bytes: info.size,
        revision: fileRevision(info),
      });
    }
  }
  for (const path of paths) await visit(path, 0);
  if (found.size > MAX_FILES) throw new Error("FILE_BATCH_LIMIT");
  if (paths.length && !found.size) throw new Error("FILE_UNSUPPORTED");
  return [...found.values()];
}

function defaultBinaries() {
  return {
    python: process.env.ANYTHINGPDF_PYTHON || "python",
    ffmpeg: process.env.ANYTHINGPDF_FFMPEG || "ffmpeg",
    ffprobe: process.env.ANYTHINGPDF_FFPROBE || "ffprobe",
    resvg: process.env.ANYTHINGPDF_RESVG || "resvg",
    qpdf: process.env.ANYTHINGPDF_QPDF || "",
    office: process.env.ANYTHINGPDF_OFFICE || "",
    pandoc: process.env.ANYTHINGPDF_PANDOC || "",
    env: process.env.ANYTHINGPDF_RUNTIME_SITE ? { ANYTHINGPDF_RUNTIME_SITE: process.env.ANYTHINGPDF_RUNTIME_SITE } : undefined,
  };
}

async function callRuntime(operation, inputs, options, folder, locale, secret, binaries, signal) {
  const pythonArgs = binaries.env?.ANYTHINGPDF_RUNTIME_SITE ? ["-I", "-S", "-B", runtime] : ["-B", runtime];
  const body = await runTool(binaries.python, pythonArgs, {
    input: JSON.stringify({ operation, inputs, options, folder, locale, secret }), cwd: folder, signal,
    env: {
      ...process.env, ...binaries.env, PYTHONIOENCODING: "utf-8", PYTHONDONTWRITEBYTECODE: "1",
      ANYTHINGPDF_RESVG: binaries.resvg || "", ANYTHINGPDF_OFFICE: binaries.office || "",
      ANYTHINGPDF_PANDOC: binaries.pandoc || "", ANYTHINGPDF_QPDF: binaries.qpdf || "",
    },
    timeout: 20 * 60 * 1000,
  });
  const response = JSON.parse(body);
  if (response.error) throw new Error(response.error);
  if (!Array.isArray(response.outputs) || !response.outputs.length || response.outputs.length > MAX_FILES ||
      response.outputs.some(output => typeof output.file !== "string" || !/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(output.file))) {
    throw new Error("FILE_VERIFY_FAILED");
  }
  return response.outputs.map(({ file, ...output }) => ({ ...output, path: join(folder, file) }));
}

export function createFileWorkspace({ root, pick, pickExport, pickCertificate, authorize, progress, resolveBinaries = defaultBinaries, locale }) {
  const sources = new Map();
  const attachments = new Map();
  const jobs = new Map();
  let studyDirectory;
  let running;
  let closed = false;
  let exporting = false;

  function folder() {
    studyDirectory ??= mkdir(root, { recursive: true }).then(() => mkdtemp(join(root, "session-"))).then(realpath).catch(error => {
      studyDirectory = undefined;
      throw error;
    });
    return studyDirectory;
  }

  function file(id) {
    const entry = sources.get(id);
    if (!entry) throw new Error("FILE_INPUT_MISSING");
    return entry;
  }

  async function add(paths) {
    if (!Array.isArray(paths) || paths.length > MAX_FILES || paths.some(path => typeof path !== "string" || !isAbsolute(path))) {
      throw new Error("FILE_PLAN_INVALID");
    }
    const added = await collectFiles(paths);
    if (closed) throw new Error("FILE_CANCELLED");
    const selected = [];
    for (const entry of added) {
      const key = entry.path.toLowerCase();
      const existing = attachments.get(key);
      if (existing?.revision === entry.revision) {
        selected.push(fileDescriptor(existing));
        continue;
      }
      entry.attachmentId = existing?.attachmentId ?? entry.id;
      attachments.set(key, entry);
      sources.set(entry.id, entry);
      selected.push(fileDescriptor(entry));
    }
    return selected;
  }

  async function importPdf(value) {
    if (!(value?.bytes instanceof Uint8Array) || value.bytes.length > MAX_PREVIEW_BYTES ||
        Buffer.from(value.bytes.subarray(0, 1024)).indexOf("%PDF-") < 0) throw new Error("FILE_UNSUPPORTED");
    const id = randomUUID();
    const path = join(await folder(), id + ".pdf");
    await writeFile(path, value.bytes, { flag: "wx" });
    const revision = fileRevision(await stat(path));
    if (closed) throw new Error("FILE_CANCELLED");
    const name = String(value.name || "document.pdf");
    const entry = { id, path, bytes: value.bytes.length, revision, name: displayName(fileExtension(name) === "pdf" ? name : name + ".pdf") };
    sources.set(id, entry);
    return fileDescriptor(entry);
  }

  function validateRequest(request) {
    if (!Array.isArray(request.selected) ||
        request.selected.length > MAX_FILES || request.selected.some(id => !sources.has(id))) throw new Error("FILE_PLAN_INVALID");
    const previous = request.previous ?? [];
    if (!Array.isArray(previous) || previous.length > MAX_FILES || previous.some(id => !sources.has(id))) throw new Error("FILE_PLAN_INVALID");
    const steps = validatePlan(request.steps).map((step, index) => {
      const inputs = step.inputs.flatMap(id => id === "$all" ? request.selected : id);
      if (!inputs.length || inputs.some(id => id === "$previous" ? !index && !previous.length : !sources.has(id))) {
        throw new Error("FILE_INPUT_MISSING");
      }
      return { ...step, inputs: [...new Set(inputs)] };
    });
    return structuredClone({ steps, previous });
  }

  async function execute(request, retry = false) {
    if (running || exporting || closed) throw new Error("FILE_BUSY");
    if (typeof request?.jobId !== "string" || !idPattern.test(request.jobId)) throw new Error("FILE_PLAN_INVALID");
    const saved = jobs.get(request.jobId);
    if (retry ? !saved?.canRetry : saved) throw new Error("FILE_PLAN_INVALID");
    const plan = retry ? saved.plan : validateRequest(request);
    const { steps } = plan;
    const controller = new AbortController();
    const signal = controller.signal;
    const current = { controller, done: null };
    running = current;
    current.done = (async () => {
      const base = await mkdtemp(join(await folder(), "work-"));
      const issued = [];
      const leaves = new Set();
      let completed = false;
      try {
        let previous = plan.previous;
        let previousIncomplete = false;
        const failures = [];
        for (let at = 0; at < steps.length; at++) {
          const step = steps[at];
          const tool = operations[step.operation];
          const all = [...new Set(step.inputs.flatMap(id => id === "$previous" ? previous : id))].map(file);
          const inputs = retry && at === 0 ? all.filter(input => saved.failures.some(failure => failure.id === input.id)) : all;
          const inheritsFailure = step.inputs.includes("$previous") && previousIncomplete;
          previous = [];
          previousIncomplete = inheritsFailure;
          const groups = tool.group ? [inputs] : inputs.map(input => [input]);
          if (!inputs.length) continue;
          function recordFailure(group, code) {
            previousIncomplete = true;
            failures.push(...group.map(file => ({ id: file.id, name: file.name, code, step: at })));
          }
          if (tool.group && inheritsFailure) {
            recordFailure(inputs, "FILE_DEPENDENCY_FAILED");
            continue;
          }
          if (inputs.length > MAX_FILES) {
            recordFailure(inputs, "FILE_BATCH_LIMIT");
            continue;
          }
          const provided = typeof request.secret?.password === "string" && request.secret.password.length <= 1024
            ? request.secret.password : undefined;
          let binaries;
          let secret = provided;
          try {
            binaries = await resolveBinaries(tool.module, signal, {
              inputs: inputs.map(item => fileExtension(item.name)), options: step.options,
            });
            signal.throwIfAborted();
            if (tool.secret === "certificate") {
              const path = await pickCertificate?.();
              if (!path) throw new Error("FILE_CERTIFICATE_REQUIRED");
              secret = { password: provided, path };
            }
          } catch (error) {
            signal.throwIfAborted();
            recordFailure(inputs, unavailable(error));
            continue;
          }
          let done = 0;
          async function produce(group) {
            signal.throwIfAborted();
            const work = await mkdtemp(join(base, "item-"));
            try {
              if (group.some(item => !accepts(tool, item.name))) throw new Error("FILE_UNSUPPORTED");
              await Promise.all(group.map(assertCurrent));
              if (tool.secret === "password" && !secret) throw new Error("FILE_PASSWORD_REQUIRED");
              const output = tool.module === "media"
                ? await transformMedia(step.operation, group[0], step.options, work, binaries, signal)
                : await callRuntime(step.operation, group, step.options, work, locale, secret, binaries, signal);
              await Promise.all(group.map(assertCurrent));
              const descriptors = [];
              for (const artifact of output) {
                const info = await lstat(artifact.path);
                if (!info.isFile() || !info.size || info.size > MAX_FILE_BYTES || dirname(artifact.path) !== work) {
                  throw new Error("FILE_VERIFY_FAILED");
                }
                descriptors.push({ ...artifact, id: randomUUID(), name: displayName(artifact.name), bytes: info.size,
                  revision: fileRevision(info) });
              }
              signal.throwIfAborted();
              return { group, descriptors, work };
            } catch (error) {
              const code = unavailable(error);
              await rm(work, { recursive: true, force: true }).catch(() => {});
              return { group, code };
            } finally {
              progress?.({ jobId: request.jobId, step: at + 1, steps: steps.length, file: ++done, files: groups.length });
            }
          }
          const parallel = ["documents", "ocr"].includes(tool.module) && !tool.secret ? 3 : 1;
          for (let start = 0; start < groups.length; start += parallel) {
            // Keep the input order even when individual files complete at different speeds.
            const handled = await Promise.allSettled(groups.slice(start, start + parallel).map(produce));
            signal.throwIfAborted();
            for (const item of handled) {
              if (item.status === "rejected") throw item.reason;
              const { group, descriptors, code, work } = item.value;
              if (code) {
                recordFailure(group, code);
                continue;
              }
              const replaced = group.filter(file => leaves.has(file.id)).length;
              if ((saved?.outputs.length ?? 0) + leaves.size - replaced + descriptors.length > MAX_FILES) {
                recordFailure(group, "FILE_BATCH_LIMIT");
                await rm(work, { recursive: true, force: true }).catch(() => {});
                continue;
              }
              group.forEach(input => leaves.delete(input.id));
              for (const descriptor of descriptors) {
                sources.set(descriptor.id, descriptor);
                issued.push(descriptor.id);
                previous.push(descriptor.id);
                leaves.add(descriptor.id);
              }
            }
          }
        }
        signal.throwIfAborted();
        // A retry uses the same export authorization and keeps previously successful outputs.
        const outputs = [...(saved?.outputs ?? []), ...leaves];
        const result = { plan, outputs, failures, authorized: saved?.authorized ?? false,
          canRetry: steps.length === 1 && !operations[steps[0].operation].group && failures.length > 0 };
        jobs.set(request.jobId, result);
        completed = true;
        return { jobId: request.jobId, outputs: outputs.map(id => fileDescriptor(file(id))), failures, canRetry: result.canRetry };
      } finally {
        if (!completed) {
          issued.forEach(id => sources.delete(id));
          await rm(base, { recursive: true, force: true }).catch(() => {});
        }
      }
    })();
    try {
      return await current.done;
    } catch (error) {
      if (signal.aborted) throw new Error("FILE_CANCELLED");
      throw error;
    } finally {
      if (running === current) running = undefined;
    }
  }

  async function exportJob(id) {
    const job = jobs.get(id);
    if (!job?.outputs.length || exporting || running || closed) throw new Error("FILE_BUSY");
    exporting = true;
    let staging;
    try {
      const destination = await pickExport();
      if (!destination || closed) return false;
      const output = join(destination, "AnythingFile-" + randomUUID().slice(0, 8));
      staging = await mkdtemp(join(destination, ".anythingpdf-"));
      const names = new Set();
      for (const result of job.outputs.map(file)) {
        const { name, ext } = parse(result.name);
        let candidate = result.name;
        for (let suffix = 2; names.has(candidate.toLowerCase()); suffix++) candidate = `${name}-${suffix}${ext}`;
        names.add(candidate.toLowerCase());
        await copyFile(result.path, join(staging, candidate));
      }
      if (!job.authorized) {
        await authorize(id);
        job.authorized = true;
      }
      await rename(staging, output);
      staging = undefined;
      return true;
    } finally {
      if (staging) await rm(staging, { recursive: true, force: true }).catch(() => {});
      exporting = false;
    }
  }

  return {
    async invoke(action, value) {
      if (closed) throw new Error("FILE_CANCELLED");
      switch (action) {
        case "choose": return add(await pick(value === "directory"));
        case "add": return add(value);
        case "import-pdf": return importPdf(value);
        case "run": return execute(value);
        case "retry": return execute(value, true);
        case "cancel": running?.controller.abort(); return;
        case "export": return exportJob(value);
        case "preview": {
          const entry = file(value);
          if (entry.bytes > MAX_PREVIEW_BYTES) throw new Error("FILE_PREVIEW_TOO_LARGE");
          await assertCurrent(entry);
          const handle = await open(entry.path, "r").catch(() => { throw new Error("FILE_INPUT_CHANGED"); });
          try {
            if (!sameRevision(entry, await handle.stat())) throw new Error("FILE_INPUT_CHANGED");
            const buffer = new Uint8Array(entry.bytes);
            let offset = 0;
            while (offset < buffer.length) {
              const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
              if (!bytesRead) throw new Error("FILE_INPUT_CHANGED");
              offset += bytesRead;
            }
            if (!sameRevision(entry, await handle.stat())) throw new Error("FILE_INPUT_CHANGED");
            return buffer;
          } finally {
            await handle.close();
          }
        }
        default: throw new Error("FILE_PLAN_INVALID");
      }
    },
    async close() {
      closed = true;
      running?.controller.abort();
      await running?.done?.catch(() => {});
      if (studyDirectory) {
        const directory = await studyDirectory.catch(() => undefined);
        if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}
