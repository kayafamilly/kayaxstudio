import JSZip from "jszip";

/**
 * Text of a PowerPoint PPTX (a ZIP of XML files), shared by the Desktop agent and the server.
 * Slides come in number order, each prefixed « Diapositive N » / « Slide N », followed by its speaker notes.
 * Diagrams and pictures without text are not read.
 */
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity: string) => {
    if (entity[0] !== "#") return entities[entity.toLowerCase()] ?? "";
    const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** One line per paragraph (a:p), with the runs (a:t) of that paragraph joined. */
function drawingText(xml: string): string {
  return xml.split(/<\/a:p>/).map((paragraph) => [...paragraph.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map((match) => decode(match[1])).join(""))
    .map((line) => line.trim()).filter(Boolean).join("\n");
}

function slideNumber(path: string): number {
  return Number(/(\d+)\.xml$/.exec(path)?.[1] ?? 0);
}

export async function pptxText(data: ArrayBuffer | Uint8Array, options: { label?: string; notesLabel?: string; limit?: number } = {}): Promise<string> {
  const { label = "Diapositive", notesLabel = "Notes", limit = 120_000 } = options;
  const zip = await JSZip.loadAsync(data);
  const slides = Object.keys(zip.files).filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path)).sort((a, b) => slideNumber(a) - slideNumber(b));
  if (!slides.length) throw new Error("UNREADABLE_DOCUMENT");
  let text = "";
  for (const path of slides) {
    if (text.length >= limit) break;
    const body = drawingText(await zip.file(path)!.async("string"));
    // Notes are linked from the slide's relationships, not by file number.
    const rels = await zip.file(path.replace("slides/", "slides/_rels/") + ".rels")?.async("string");
    const target = rels && /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(rels)?.[1];
    const notesXml = target ? await zip.file(`ppt/notesSlides/${target}`)?.async("string") : undefined;
    // The notes page repeats the slide number and thumbnail text; keep only its body placeholder.
    const notes = notesXml ? drawingText(notesXml.split(/<p:sp>/).filter((shape) => /type="body"/.test(shape)).join("")) : "";
    text += `${label} ${slideNumber(path)}\n${body}${notes ? `\n${notesLabel} : ${notes}` : ""}\n\n`;
  }
  return text.slice(0, limit).trim();
}
