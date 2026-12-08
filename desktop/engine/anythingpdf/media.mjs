import { execFile } from "node:child_process";
import { rm, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { basename, extname, join } from "node:path";

const exec = promisify(execFile);
const localProtocols = "file,pipe";
const localDemuxers = "mov,matroska,webm,avi,mpeg,mpegts,mp3,wav,aac,flac,ogg,gif,image2,png_pipe,jpeg_pipe";

export async function runTool(executable, args, { cwd, signal, env, input, timeout = 180_000 } = {}) {
  signal?.throwIfAborted();
  const clock = AbortSignal.timeout(timeout);
  const cancellation = signal ? AbortSignal.any([signal, clock]) : clock;
  const windows = process.platform === "win32";
  let stop;
  try {
    const running = exec(executable, args, {
      cwd, env, signal: windows ? undefined : cancellation, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
    });
    if (windows) {
      stop = () => {
        const child = running.child;
        if (!child.pid || child.exitCode !== null) return;
        const taskkill = join(process.env.SystemRoot || "C:/Windows", "System32", "taskkill.exe");
        execFile(taskkill, ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 6000 }, () => {
          if (child.exitCode === null) child.kill();
        });
      };
      cancellation.addEventListener("abort", stop, { once: true });
      if (cancellation.aborted) stop();
    }
    if (input !== undefined) {
      running.child.stdin.on("error", () => {});
      running.child.stdin.end(input);
    }
    const output = (await running).stdout;
    cancellation.throwIfAborted();
    return output;
  } catch (error) {
    signal?.throwIfAborted();
    if (error.code === "ENOENT") throw new Error("FILE_MODULE_MISSING");
    if (clock.aborted || error.killed) throw new Error("FILE_TOOL_TIMEOUT");
    throw new Error("FILE_TOOL_FAILED");
  } finally {
    if (stop) cancellation.removeEventListener("abort", stop);
  }
}

export async function probeMedia(path, binaries, signal) {
  const text = await runTool(binaries.ffprobe, [
    "-v", "error", "-protocol_whitelist", localProtocols, "-format_whitelist", localDemuxers,
    "-show_format", "-show_streams", "-of", "json", path,
  ], { signal, timeout: 30_000 });
  const probe = JSON.parse(text);
  const video = probe.streams.find(stream => stream.codec_type === "video" && !stream.disposition?.attached_pic);
  const audio = probe.streams.find(stream => stream.codec_type === "audio");
  return {
    video, audio, duration: Number(probe.format?.duration) || undefined, format: probe.format?.format_name,
  };
}

function chooseAudio(format, bitrate) {
  const codec = { mp3: "libmp3lame", wav: "pcm_s16le", aac: "aac", flac: "flac", m4a: "aac", ogg: "libvorbis", opus: "libopus" }[format];
  return ["-c:a", codec, ...(["wav", "flac"].includes(format) ? [] : ["-b:a", `${bitrate}k`])];
}

export async function transformMedia(operation, source, options, directory, binaries, signal) {
  const from = await probeMedia(source.path, binaries, signal);
  if ((operation === "audio_convert" && !from.audio) || (operation !== "audio_convert" && !from.video)) {
    throw new Error("FILE_NO_TRACK");
  }
  const format = options.format ?? (operation === "video_frame" ? "png" : "mp4");
  const suffix = operation === "audio_convert" ? "audio" : operation === "video_frame" ? "frame" : "video";
  const name = `${basename(source.name, extname(source.name))}-${suffix}.${format}`;
  let path = join(directory, `result.${format}`);
  const start = options.at ?? options.start ?? 0;
  if (from.duration && (start >= from.duration || (options.end ?? 0) > from.duration + 0.05)) {
    throw new Error("FILE_TIME_OUTSIDE");
  }
  const duration = (options.end ?? from.duration) - start;
  const args = [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
    "-protocol_whitelist", localProtocols, "-format_whitelist", localDemuxers, "-i", source.path,
    "-map_metadata", "-1", "-map_chapters", "-1",
    ...(start ? ["-ss", String(start)] : []),
    ...(options.end !== undefined ? ["-t", String(duration)] : []),
  ];
  let videoRate;
  let rateOption;
  const bitrateOptions = rate => ["-b:v", String(rate), "-maxrate", String(rate), "-bufsize", String(rate * 2)];
  if (operation === "audio_convert") {
    args.push("-map", `0:${from.audio.index}`, "-vn", ...chooseAudio(format, options.bitrate ?? 192));
  } else if (operation === "video_frame") {
    args.push("-map", `0:${from.video.index}`, "-frames:v", "1", "-update", "1");
  } else {
    const codec = format === "webm" ? "libvpx-vp9" : "libx264";
    const filters = [];
    args.push("-map", `0:${from.video.index}`);
    if (format === "gif") {
      filters.push("fps=12", `scale=${options.width || "min(640\\,iw)"}:${options.height || -1}:force_original_aspect_ratio=decrease`);
      filters.push("split[a][b];[a]palettegen[p];[b][p]paletteuse");
      if (!options.end) args.push("-t", "15");
      args.push("-an");
    } else {
      if (options.width || options.height) {
        filters.push(`scale=${options.width ?? -2}:${options.height ?? -2}${options.width && options.height ? ":force_original_aspect_ratio=decrease:force_divisible_by=2" : ""}`);
      }
      filters.push("pad=ceil(iw/2)*2:ceil(ih/2)*2");
      args.push("-c:v", codec, "-pix_fmt", "yuv420p");
      if (format !== "webm") args.push("-preset", "medium");
      if (options.maxBytes) {
        if (!Number.isFinite(duration) || duration <= 0) throw new Error("FILE_TIME_OUTSIDE");
        const audioBits = from.audio ? 96_000 : 0;
        videoRate = Math.floor(options.maxBytes * 8 * 0.92 / duration - audioBits);
        if (videoRate < 25_000) throw new Error("FILE_TARGET_IMPOSSIBLE");
        rateOption = args.length;
        args.push(...bitrateOptions(videoRate));
      } else {
        args.push("-crf", String(options.quality ?? 23));
        if (format === "webm") args.push("-b:v", "0");
      }
      if (from.audio) args.push("-map", `0:${from.audio.index}`, "-c:a", format === "webm" ? "libopus" : "aac", "-b:a", options.maxBytes ? "96k" : "160k");
      if (["mp4", "mov"].includes(format)) args.push("-movflags", "+faststart");
    }
    if (filters.length) args.push("-vf", filters.join(","));
  }
  const deadline = Date.now() + 30 * 60 * 1000;
  async function encode(destination) {
    await runTool(binaries.ffmpeg, [...args, destination], { signal, cwd: directory, timeout: Math.max(1, deadline - Date.now()) });
    return stat(destination);
  }
  let info = await encode(path);
  let encodedSize = info.size;
  for (let attempt = 1; videoRate > 25_000 && info.size > options.maxBytes && attempt <= 3; attempt++) {
    const correction = Math.min(0.86, options.maxBytes / encodedSize * 0.92);
    videoRate = Math.max(25_000, Math.floor(videoRate * correction));
    args.splice(rateOption, 6, ...bitrateOptions(videoRate));
    const candidate = join(directory, `size-${attempt}.${format}`);
    const measured = await encode(candidate);
    encodedSize = measured.size;
    if (measured.size < info.size) {
      await rm(path);
      path = candidate;
      info = measured;
    } else {
      await rm(candidate);
    }
  }
  const output = await probeMedia(path, binaries, signal);
  if (!info.size || (operation === "audio_convert" ? !output.audio : !output.video)) throw new Error("FILE_VERIFY_FAILED");
  if (operation === "audio_convert" && output.video) throw new Error("FILE_VERIFY_FAILED");
  if (operation !== "video_frame" && format !== "gif" && Number.isFinite(duration) &&
      (!output.duration || Math.abs(output.duration - duration) > Math.max(0.3, from.video ? 2 / (Number(from.video.avg_frame_rate?.split("/")[0]) || 30) : 0))) {
    throw new Error("FILE_VERIFY_FAILED");
  }
  const warnings = [];
  if (options.maxBytes && info.size > options.maxBytes) warnings.push("FILE_TARGET_EXCEEDED");
  if (format === "gif" && !options.end && duration > 15) warnings.push("FILE_GIF_TRIMMED");
  return [{ name, path, warnings, details: {
    duration: output.duration, width: output.video?.width, height: output.video?.height,
    video: output.video?.codec_name, audio: output.audio?.codec_name,
  } }];
}
