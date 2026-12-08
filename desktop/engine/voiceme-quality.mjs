import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { availableParallelism } from "node:os";
import { encodeWav, pcm16, trimEdges, verificationWav } from "./voiceme-wav.mjs";

export const voiceTones = {
  calm: { speed: 0.92, pause: 360 },
  neutral: { speed: 1, pause: 260 },
  energetic: { speed: 1.08, pause: 170 },
};
const silence = (ms) => Buffer.alloc(Math.round(ms * 24) * 2);
const wordPattern = /[\p{L}\p{N}]+(?:['’\p{Pd}][\p{L}\p{N}]+)*/gu;
const countWords = (text) => (text.match(wordPattern) || []).length;
const maxWords = 22;

function sentences(text, language) {
  return Array.from(new Intl.Segmenter(language, { granularity: "sentence" }).segment(text), ({ segment }) => segment.trim())
    .filter(Boolean);
}

function splitSentence(sentence) {
  const words = Array.from(sentence.matchAll(wordPattern));
  if (words.length <= maxWords) return [sentence];
  const pieces = [];
  let start = 0;
  let first = 0;
  while (first + maxWords < words.length) {
    let boundary = first + maxWords;
    for (let i = boundary; i >= first + 10; i--) {
      const previous = words[i - 1];
      if (/[,;:.!?…]/u.test(sentence.slice(previous.index + previous[0].length, words[i].index))) {
        boundary = i;
        break;
      }
    }
    pieces.push(sentence.slice(start, words[boundary].index).trim());
    start = words[boundary].index;
    first = boundary;
  }
  pieces.push(sentence.slice(start).trim());
  return pieces;
}

export function voiceBlocks(text, language) {
  const blocks = [];
  for (const paragraph of text.trim().split(/\r?\n(?:[\t ]*\r?\n)+/u)) {
    const pieces = sentences(paragraph, language).flatMap(splitSentence);
    let current = "";
    for (const piece of pieces) {
      const words = countWords(piece);
      const total = countWords(current) + words;
      if (current && total > maxWords && (words > 4 || total > maxWords + 4)) {
        blocks.push({ text: current, paragraphEnd: false });
        current = "";
      }
      current = current ? current + " " + piece : piece;
    }
    if (current) blocks.push({ text: current, paragraphEnd: true });
  }
  if (!blocks.length || blocks.every((block) => !countWords(block.text))) throw new Error("INVALID_INPUT");
  return blocks;
}

const numberWords = {
  fr: "zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize",
  en: "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen",
};
const negations = {
  fr: new Set(["pas", "jamais", "sans"]),
  en: new Set(["not", "never", "without"]),
};
function tokens(text, language) {
  const numbers = numberWords[language].split(" ");
  let normalized = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (language === "en") {
    normalized = normalized.replace(/\bcan['’]t\b/g, "can not").replace(/\bwon['’]t\b/g, "will not")
      .replace(/n['’]t\b/g, " not");
  }
  return (normalized.match(/[\p{L}\p{N}]+/gu) || [])
    .map((word) => {
      if (word === "zero") return "0";
      const number = numbers.indexOf(word);
      return number > 1 ? String(number) : word;
    });
}

function similar(expected, spoken) {
  if (expected === spoken) return true;
  if (Math.min(expected.length, spoken.length) < 5 || Math.abs(expected.length - spoken.length) > 1) return false;
  let a = expected;
  let b = spoken;
  if (a.length > b.length) [a, b] = [b, a];
  let j = 0;
  let edits = 0;
  for (let i = 0; i < a.length; i++, j++) {
    if (a[i] === b[j]) continue;
    if (++edits > 1) return false;
    if (a.length < b.length) i--;
  }
  return edits + b.length - j <= 1;
}

export function compareVoiceTranscript(text, transcript, language) {
  const groups = sentences(text, language).map((sentence) => tokens(sentence, language));
  const original = groups.flat();
  const spoken = tokens(transcript, language);
  const rows = Array.from({ length: original.length + 1 }, () => new Uint16Array(spoken.length + 1));
  for (let i = original.length; i >= 0; i--) {
    rows[i][spoken.length] = (original.length - i) * 2;
    if (i === original.length) {
      for (let j = 0; j < spoken.length; j++) rows[i][j] = (spoken.length - j) * 2;
    } else {
      for (let j = spoken.length - 1; j >= 0; j--) {
        rows[i][j] = Math.min(
          rows[i + 1][j + 1] + (similar(original[i], spoken[j]) ? 0 : 3),
          rows[i + 1][j] + 2,
          rows[i][j + 1] + 2,
        );
      }
    }
  }
  const deleted = new Set();
  let matched = 0;
  for (let i = 0, j = 0; i < original.length;) {
    const same = j < spoken.length && similar(original[i], spoken[j]);
    if (j < spoken.length && rows[i][j] === rows[i + 1][j + 1] + (same ? 0 : 3)) {
      if (same) matched++;
      i++;
      j++;
    } else if (rows[i][j] === rows[i + 1][j] + 2) {
      deleted.add(i++);
    } else {
      j++;
    }
  }
  const missing = new Set();
  let run = [];
  for (let i = 0; i <= original.length; i++) {
    if (deleted.has(i)) {
      run.push(i);
      if (negations[language].has(original[i])) missing.add(i);
    }
    else {
      if (run.length >= 3) for (const index of run) missing.add(index);
      run = [];
    }
  }
  let start = 0;
  for (const group of groups) {
    const indexes = group.map((_, i) => start + i);
    if (indexes.length && indexes.every((i) => deleted.has(i))) {
      for (const index of indexes) missing.add(index);
    }
    start += group.length;
  }
  if (matched === 0 && original.length > 1) {
    for (const index of original.keys()) missing.add(index);
  }
  return { matched, missing };
}

function withoutSilence(wav) {
  const pcm = pcm16(wav);
  return trimEdges(pcm) || Buffer.alloc(0);
}

function retryPieces(text, language) {
  const parts = sentences(text, language);
  if (parts.length < 2) return [text];
  const midpoint = Math.ceil(parts.length / 2);
  const first = parts.slice(0, midpoint).join(" ");
  const second = parts.slice(midpoint).join(" ");
  return countWords(first) >= 7 && countWords(second) >= 7 ? [first, second] : [text];
}

const audioLimit = 32 * 1024 * 1024;
export async function generateVerifiedVoice({ text, tone, language, paths, quality, temp, signal, run }) {
  const blocks = voiceBlocks(text, language);
  const settings = voiceTones[tone];
  async function synthesize(text, filename, retry = false) {
    const output = join(temp, filename);
    await run(paths.executable, ["generate", "--text", "-", "--voice", paths.profile, "--output-path", output,
      "--config", paths.config, "--max-tokens", retry ? "24" : "38", "--temperature", retry ? "0.25" : "0.3",
      "--sampler-decode-steps", retry ? "3" : "1", "--quiet"], paths.directory, signal, text);
    if ((await stat(output)).size > audioLimit) throw new Error("SYNTHESIS_FAILED");
    return withoutSilence(await readFile(output));
  }
  async function verify(candidates) {
    for (let offset = 0; offset < candidates.length; offset += 12) {
      const batch = candidates.slice(offset, offset + 12);
      const argumentsForFiles = [];
      for (const candidate of batch) {
        if (!candidate.pcm.length) {
          candidate.check = compareVoiceTranscript(candidate.text, "", language);
          continue;
        }
        const input = candidate.name + ".qc.wav";
        await writeFile(join(temp, input), verificationWav(candidate.pcm), { signal });
        argumentsForFiles.push("-f", input, "-of", candidate.name);
      }
      if (!argumentsForFiles.length) continue;
      try {
        await run(quality.verifier, ["-m", relative(temp, quality.weights), "-l", language, "-t",
          String(Math.min(4, availableParallelism())), "-mc", "0", "-ng", "-nf", "-oj", "-np", ...argumentsForFiles], temp, signal);
        for (const candidate of batch) {
          if (candidate.check) continue;
          const data = JSON.parse(await readFile(join(temp, candidate.name + ".json"), "utf8"));
          if (!Array.isArray(data.transcription) ||
              data.transcription.some((part) => typeof part?.text !== "string")) throw new Error("VERIFICATION_FAILED");
          candidate.check = compareVoiceTranscript(candidate.text, data.transcription.map((part) => part.text).join(" "), language);
        }
      } catch (error) {
        signal.throwIfAborted();
        throw new Error("VERIFICATION_FAILED", { cause: error });
      }
    }
  }

  const candidates = [];
  let audioBytes = 0;
  for (const [index, block] of blocks.entries()) {
    const name = "block-" + index;
    const pcm = await synthesize(block.text, name + ".wav");
    audioBytes += pcm.length;
    if (audioBytes > audioLimit) throw new Error("SYNTHESIS_FAILED");
    candidates.push({ ...block, name, pcm });
  }
  await verify(candidates);
  const retries = [];
  for (const [index, candidate] of candidates.entries()) {
    if (!candidate.check.missing.size) continue;
    const name = "retry-" + index;
    const pieces = [];
    for (const [part, text] of retryPieces(candidate.text, language).entries()) {
      if (part > 0) pieces.push(silence(200));
      pieces.push(await synthesize(text, name + "-" + part + ".wav", true));
    }
    retries.push({ name, text: candidate.text, pcm: Buffer.concat(pieces), index });
  }
  await verify(retries);
  for (const retry of retries) {
    const original = candidates[retry.index];
    if (!retry.pcm.length || retry.check.missing.size) return { suspect: original.text };
    original.pcm = retry.pcm;
  }

  const output = [];
  let bytes = 44;
  for (const [index, candidate] of candidates.entries()) {
    if (!candidate.pcm.length) return { suspect: candidate.text };
    if (settings.speed !== 1) {
      const input = join(temp, candidate.name + ".pcm");
      const target = join(temp, candidate.name + "-tempo.pcm");
      await writeFile(input, candidate.pcm, { signal });
      await run(quality.tempo, [String(settings.speed), basename(input), basename(target)], temp, signal);
      candidate.pcm = await readFile(target);
      if (!candidate.pcm.length || candidate.pcm.length % 2) throw new Error("SYNTHESIS_FAILED");
    }
    const pause = index === candidates.length - 1 ? 0 : settings.pause + (candidate.paragraphEnd ? 190 : 0);
    bytes += candidate.pcm.length + pause * 48;
    if (bytes > audioLimit) throw new Error("SYNTHESIS_FAILED");
    output.push(candidate.pcm, silence(pause));
  }
  return { wav: encodeWav(Buffer.concat(output, bytes - 44)) };
}
