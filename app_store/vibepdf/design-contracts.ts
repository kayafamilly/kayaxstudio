import { z } from "zod";
import { visualReferenceSchema } from "./visual-contracts";
import {artworkSceneSchema} from "./artwork-schema";
import {artworkDrawings,richArtwork} from "./design-artwork";

export const DESIGN_LIMITS = { pages: 12, characters: 120000, blocks: 2000, duration: 360000 };
export const designRequirementsSchema=z.object({asymmetric:z.boolean().default(false),largeIllustration:z.boolean().default(false),maxRepeatedCards:z.number().int().min(0).max(20).optional()}).strict();
export type DesignRequirements=z.infer<typeof designRequirementsSchema>;
const id = z.string().regex(/^[a-zA-Z0-9:._-]{1,120}$/);
const pageNumber = z.number().int().min(1).max(500);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const box = { x: z.number().min(0), y: z.number().min(0), width: z.number().positive(), height: z.number().positive() };
export const designBlockSchema = z.object({
  id, page: pageNumber, kind: z.enum(["text", "graphic"]),
  text: z.string().max(10000), sourceIds: z.array(id).min(1).max(3000),
  role: z.enum(["title", "heading", "body", "graphic"]), ...box,
  cells: z.array(z.object({ row: z.number().int().nonnegative(), column: z.number().int().nonnegative(),
    text: z.string().max(10000), sourceIds: z.array(id).min(1), ...box }).strict()).min(4).max(400).optional(),
  fontSize: z.number().min(0), confidence: z.number().min(0).max(100),
}).strict();
export const designManifestSchema = z.object({
  revision: z.string().regex(/^[a-f0-9]{64}$/), scope: z.enum(["document", "page", "region"]),
  pages: z.array(z.object({ number: pageNumber, ...box }).strict()).min(1).max(12),
  blocks: z.array(designBlockSchema).min(1).max(2000), warnings: z.array(z.string().max(1000)).max(50),
  requirements:designRequirementsSchema.optional(),
  preserveType: z.literal(true).optional(),
  alignInlineMarks: z.literal(true).optional(),
  displayTypography: z.literal(true).optional(),
  replaceBackgrounds: z.boolean().optional(),
  output: z.object({ count: z.number().int().min(1).max(12).optional(), width: z.number().positive().max(2000), height: z.number().positive().max(2000) }).strict().optional(),
}).strict().superRefine((manifest, ctx) => {
  if (manifest.output && manifest.scope !== "document") ctx.addIssue({ code: "custom", message: "DESIGN_OUTPUT_SCOPE" });
  if (manifest.replaceBackgrounds && manifest.scope === "region") ctx.addIssue({ code: "custom", message: "DESIGN_BACKGROUND_SCOPE" });
  if (manifest.blocks.reduce((sum, block) => sum + block.text.length + (block.cells?.reduce((size, cell) => size + cell.text.length, 0) || 0), 0) > DESIGN_LIMITS.characters)
    ctx.addIssue({ code: "custom", message: "DESIGN_CONTENT_LIMIT" });
  if (new Set(manifest.blocks.map(block => block.id)).size !== manifest.blocks.length || new Set(manifest.pages.map(page => page.number)).size !== manifest.pages.length)
    ctx.addIssue({ code: "custom", message: "DESIGN_DUPLICATE_ID" });
  if (manifest.blocks.some(block => !manifest.pages.some(page => page.number === block.page)))
    ctx.addIssue({ code: "custom", message: "DESIGN_PAGE_MISSING" });
});
export type DesignManifest = z.infer<typeof designManifestSchema>;
export type DesignBlock = z.infer<typeof designBlockSchema>;
export function designArea(manifest: DesignManifest, number: number) {
  return manifest.output
    ? { number, x: 0, y: 0, width: manifest.output.width, height: manifest.output.height }
    : manifest.pages.find(page => page.number === number)!;
}

// Frames and drawings use normalized coordinates inside the declared page/region.
const unit = z.number().min(0).max(1).describe("Normalized fraction 0..1; NEVER PDF points. Example .08 means 8 percent.");
const frameBox = { x: unit, y: unit, width: unit.positive(), height: unit.positive() };
const drawingBox={x:unit,y:unit,width:unit,height:unit};
const illustrationSchema=z.object({kind:z.enum(["rectangle","ellipse","line","path","spark","leaf","book","briefcase"]),layer:z.enum(["background","illustration"]).default("illustration"),color,fill:color.optional(),strokeWidth:z.number().min(.1).max(6).optional(),points:z.array(z.object({x:unit,y:unit}).strict()).max(100),x:unit.default(0),y:unit.default(0),width:unit.default(1),height:unit.default(1)}).strict().superRefine((drawing,ctx)=>{if(drawing.x+drawing.width>1.00001||drawing.y+drawing.height>1.00001||drawing.kind==="path"&&drawing.points.length<2||drawing.layer==="background"&&drawing.kind!=="rectangle"||((drawing.kind==="line"||drawing.kind==="path")?drawing.width+drawing.height===0:!drawing.width||!drawing.height))ctx.addIssue({code:"custom",message:"Drawing must fit its area; backgrounds are opaque rectangles, lines need length, shapes need area and paths need two points"});});
const designFrameSchema=z.object({ ...frameBox, blockIds:z.array(id).min(1).max(2000), gap:z.number().min(0).max(24), decoration:z.enum(["none","timeline","cards"]),figureHeight:z.number().positive().max(20000).optional() }).strict();
export const measuredBandsSchema = z.array(z.object({
  height: z.number().min(.01).max(10),
  cells: z.array(z.object({
    weight: z.number().min(.01).max(10),
    blockIds: z.array(id).min(1).max(2000),
    background: color.optional(),
  }).strict()).min(1).max(3),
}).strict()).min(1).max(2000);
export const flowPageSchema=z.object({
  mode:z.enum(["flow","canvas"]).default("flow"),
  frames:z.array(designFrameSchema).max(2000).default([]),
  columns:z.number().int().min(1).max(3),lockColumns:z.boolean().default(false),headerIds:z.array(id).max(20),
  sections:z.array(z.object({blockIds:z.array(id).min(1).max(2000),column:z.number().int().min(1).max(3),group:id.optional(),decoration:z.enum(["none","timeline","cards"]),layout:z.enum(["stack","inline","auto"]).default("auto"),figureSize:z.enum(["small","normal","large"]).default("normal")}).strict()).max(2000),
  illustrations:z.array(illustrationSchema).max(30),
}).strict();
export const designSpecSchema = z.object({
  message: z.string().min(1).max(3000), revision: z.string().regex(/^[a-f0-9]{64}$/),
  font: z.enum(["sans", "serif"]), background: color, foreground: color, accent: color,
  styles: z.array(z.object({blockId:id,role:z.enum(["title","heading","body"]),fontSize:z.number().min(9).max(72).optional(),color:color.optional(),align:z.enum(["left","center","right"]).optional(),text:z.string().max(10000).optional()}).strict()).max(2000).default([]).describe("Per-block hierarchy, size in points, color and alignment. Optional text may adjust whitespace only, preserving every other character."),
  bodySize: z.number().min(9).max(16).describe("Body font in points, 9..16 inclusive"), headingSize: z.number().min(12).max(30).describe("Heading font in points, 12..30 inclusive"), titleSize: z.number().min(18).max(42).describe("Title font in points, 18..42 inclusive"),
  pages: z.array(z.object({
    number: pageNumber,
    measuredBands: measuredBandsSchema.optional(),
    flow:flowPageSchema.optional(),
    frames: z.array(designFrameSchema).max(2000),
    drawings: z.array(illustrationSchema.safeExtend(drawingBox)).max(120),
    artwork:z.array(artworkSceneSchema).max(2).optional(),
    adaptiveTypography:z.boolean().optional(),
  }).strict()).min(1).max(12),
}).strict();
export type DesignSpec = z.input<typeof designSpecSchema>;
export function designCardColor(spec:DesignSpec){
  const tint="#"+[1,3,5].map(i=>Math.round(parseInt(spec.background.slice(i,i+2),16)*.96+parseInt(spec.accent.slice(i,i+2),16)*.04).toString(16).padStart(2,"0")).join("");
  return contrast(spec.foreground,tint)>=4.5&&contrast(spec.accent,tint)>=4.5?tint:spec.background;
}
export function designFrameBackgrounds(spec:DesignSpec,page:DesignSpec["pages"][number],frame:DesignSpec["pages"][number]["frames"][number]){
  if(frame.decoration==="cards")return [designCardColor(spec)];
  let colors=[spec.background];
  for(const drawing of page.flow?.mode==="canvas"?page.flow.illustrations:page.drawings){
    if(drawing.layer!=="background")continue;
    const x=drawing.x??0,y=drawing.y??0,width=drawing.width??1,height=drawing.height??1;
    if(Math.min(x+width,frame.x+frame.width)<=Math.max(x,frame.x)||Math.min(y+height,frame.y+frame.height)<=Math.max(y,frame.y))continue;
    const color=drawing.fill??drawing.color;
    if(x<=frame.x&&y<=frame.y&&x+width>=frame.x+frame.width&&y+height>=frame.y+frame.height)colors=[color];else colors.push(color);
  }
  return [...new Set(colors)];
}
export const designFlowSchema=designSpecSchema.omit({revision:true,pages:true}).extend({pages:z.array(flowPageSchema.extend({number:pageNumber})).min(1).max(12)});
const visualDefects = ["CROWDED_CONTENT", "EMPTY_PANEL", "DISCONNECTED_SECTION", "LEGACY_DECORATION", "UNCLEAR_HIERARCHY", "MISSED_DIRECTION"] as const;
const reviewBox = z.object({ x: unit, y: unit, width: unit.positive(), height: unit.positive() }).strict()
  .refine(box => box.x + box.width <= 1.00001 && box.y + box.height <= 1.00001);
const diagnosticSchema = z.object({
  code: z.enum(["COVERAGE", "OVERFLOW", "COLLISION", "CONTRAST", "REVISION", "READABILITY", "COMPOSITION", "VISUAL_REVIEW"]),
  page: pageNumber.optional(), blockIds: z.array(id).max(2000).optional(),
  requiredHeight: z.number().min(0).max(20000).optional(), availableHeight: z.number().min(0).max(20000).optional(),
  reason: z.enum(["REPEATED_CARDS", "NO_ASYMMETRY", "SMALL_ARTWORK", "GENERIC_ARTWORK", "BODY_SIZE_REGRESSION", ...visualDefects]).optional(),
  note: z.string().max(260).optional(),
  area: reviewBox.optional(),
}).strict();
export type DesignDiagnostic = z.infer<typeof diagnosticSchema>;
const requestIdentity = {
  documentId: z.string().regex(/^[a-f0-9]{64}$/),
  sessionId: z.string().uuid(), jobId: z.string().uuid(), prompt: z.string().trim().min(1).max(4000), locale: z.enum(["fr", "en"]),
};
export const designRequestSchema = z.object({
  ...requestIdentity,
  manifest: designManifestSchema, previous: designSpecSchema.optional(),
  reviewed: z.literal(true).optional(),
  reference: visualReferenceSchema.optional(),
  diagnostics: z.array(diagnosticSchema).max(100).optional(),
}).strict();

export const REVIEW_IMAGE_LIMIT = 360_000;
const reviewImage = visualReferenceSchema.strict().extend({ data: visualReferenceSchema.shape.data.max(REVIEW_IMAGE_LIMIT) });
export const designReviewRequestSchema = z.object({
  ...requestIdentity,
  stage: z.literal("review"), scope: z.enum(["page", "region"]),
  before: reviewImage, after: reviewImage,
  headingColors: z.array(color).max(12).optional(),
}).strict().refine(({ before, after, scope }) => scope === "region"
  ? (["page", "x", "y", "width", "height"] as const).every(field => before.region[field] === after.region[field])
  : [before, after].every(image => image.region.x === 0 && image.region.y === 0));
export const designReviewSchema = z.object({
  issues: z.array(z.object({ reason: z.enum(visualDefects), note: z.string().trim().min(1).max(260), area: reviewBox }).strict()).max(3),
}).strict();
export type DesignReview = z.infer<typeof designReviewSchema>;

export function designDiagnostics(manifest: DesignManifest, spec: DesignSpec): DesignDiagnostic[] {
  const errors: DesignDiagnostic[] = [];
  if (spec.revision !== manifest.revision) errors.push({ code: "REVISION" });
  const pageFrames=(page:DesignSpec["pages"][number])=>page.flow?.mode==="canvas"?page.flow.frames||[]:page.frames;
  const pageBlocks=(page:DesignSpec["pages"][number])=>page.flow&&page.flow.mode!=="canvas"?[...page.flow.headerIds,...page.flow.sections.flatMap(s=>s.blockIds)]:pageFrames(page).flatMap(frame=>frame.blockIds);
  const ids = spec.pages.flatMap(pageBlocks);
  const required = new Set(manifest.blocks.map(block => block.id));
  const styles=spec.styles||[];
  const invalidStyles=styles.filter(s=>styles.filter(other=>other.blockId===s.blockId).length>1||!manifest.blocks.some(b=>b.id===s.blockId&&b.kind==="text")||s.text!==undefined&&s.text.normalize("NFC").replace(/\s+/gu,"")!==manifest.blocks.find(b=>b.id===s.blockId)?.text.normalize("NFC").replace(/\s+/gu,""));
  if(invalidStyles.length)errors.push({code:"COVERAGE",blockIds:[...new Set(invalidStyles.map(s=>s.blockId))]});
  const invalid = [...required].filter(id => ids.filter(candidate => candidate === id).length !== 1);
  if (ids.some(id => !required.has(id)) || invalid.length) errors.push({ code: "COVERAGE", blockIds: invalid });
  const invalidPageSequence = manifest.output
    ? (manifest.output.count !== undefined && spec.pages.length !== manifest.output.count) || spec.pages.some((page, index) => page.number !== index + 1)
    : spec.pages.length !== manifest.pages.length || spec.pages.some(page => !manifest.pages.some(source => source.number === page.number));
  if (invalidPageSequence || new Set(spec.pages.map(page => page.number)).size !== spec.pages.length) errors.push({ code: "COVERAGE" });
  for (const page of spec.pages) {
    const frames=pageFrames(page);
    for(const scene of page.artwork||[]){
      const invalid=scene.sourceBlockIds.filter(id=>!manifest.blocks.some(block=>block.id===id&&(manifest.output||block.page===page.number)));
      if(invalid.length)errors.push({code:"COVERAGE",page:page.number,blockIds:invalid});
      if(frames.some(frame=>Math.min(frame.x+frame.width,scene.x+scene.width)-Math.max(frame.x,scene.x)>.001&&Math.min(frame.y+frame.height,scene.y+scene.height)-Math.max(frame.y,scene.y)>.001))errors.push({code:"COLLISION",page:page.number});
    }
    if(manifest.requirements&&frames.length){
      const titleIds=new Set(manifest.blocks.filter(b=>(spec.styles?.find(s=>s.blockId===b.id)?.role??b.role)==="title").map(b=>b.id));
      const bodyFrames=frames.filter(frame=>!frame.blockIds.some(id=>titleIds.has(id))&&frame.blockIds.some(id=>manifest.blocks.find(b=>b.id===id)?.kind==="text"));
      if(manifest.requirements.asymmetric&&bodyFrames.length>1&&Math.max(...bodyFrames.map(f=>f.width))-Math.min(...bodyFrames.map(f=>f.width))<.06)errors.push({code:"COMPOSITION",page:page.number,reason:"NO_ASYMMETRY"});
      if(manifest.requirements.maxRepeatedCards!==undefined){const counts=new Map<number,number>();for(const frame of frames.filter(f=>f.decoration==="cards")){const width=Math.round(frame.width/.025);counts.set(width,(counts.get(width)||0)+1);}if([...counts.values()].some(n=>n>manifest.requirements!.maxRepeatedCards!))errors.push({code:"COMPOSITION",page:page.number,reason:"REPEATED_CARDS"});}
      const artwork=[...(page.flow?.mode==="canvas"?page.flow.illustrations:page.drawings),...artworkDrawings(page,spec)].filter(d=>d.layer!=="background");
      const custom=(page.flow?.mode==="canvas"?page.flow.illustrations:page.drawings).filter(d=>d.layer!=="background"&&d.kind==="path"&&d.points.length>=6);
      const contours=(page.flow?.mode==="canvas"?page.flow.illustrations:page.drawings).filter(d=>d.layer!=="background"&&d.kind==="path");
      // Perspective planes have five points; they are legitimate parts of a
      // scene with many contours and curved silhouettes, not empty geometry.
      const detailedCustom=custom.length>=4&&custom.reduce((sum,d)=>sum+d.points.length,0)>=40||contours.length>=10&&contours.reduce((sum,d)=>sum+d.points.length,0)>=60&&contours.filter(d=>d.points.length>=10).length>=2;
      const contourWidth=contours.length?Math.max(...contours.map(d=>(d.x??0)+(d.width??1)))-Math.min(...contours.map(d=>d.x??0)):0,contourHeight=contours.length?Math.max(...contours.map(d=>(d.y??0)+(d.height??1)))-Math.min(...contours.map(d=>d.y??0)):0;
      const substantialContours=contourWidth>=.16&&contourHeight>=.12&&contourWidth*contourHeight>=.045;
      const largeScene=(page.artwork||[]).some(scene=>(richArtwork(scene)||detailedCustom&&substantialContours&&contours.every(d=>(d.x??0)>=scene.x-.00001&&(d.y??0)>=scene.y-.00001&&(d.x??0)+(d.width??1)<=scene.x+scene.width+.00001&&(d.y??0)+(d.height??1)<=scene.y+scene.height+.00001))&&scene.width>=.16&&scene.height>=.12&&scene.width*scene.height>=.045);
      if(manifest.requirements.largeIllustration&&!largeScene&&(artwork.filter(d=>d.kind!=="line"&&(d.width??1)*(d.height??1)>.001).length<3||!artwork.some(d=>d.kind!=="line"&&(d.width??1)>=.16&&(d.height??1)>=.12&&(d.width??1)*(d.height??1)>=.045)))errors.push({code:"COMPOSITION",page:page.number,reason:"SMALL_ARTWORK"});
      if(manifest.requirements.largeIllustration&&!(page.artwork||[]).some(richArtwork)&&!detailedCustom)errors.push({code:"COMPOSITION",page:page.number,reason:"GENERIC_ARTWORK"});
    }
    if(page.flow?.mode==="canvas"&&(!frames.length||page.flow.headerIds.length||page.flow.sections.length))errors.push({code:"COVERAGE",page:page.number});
    if((!page.flow&&!page.frames.length)||page.flow?.sections.some(s=>s.column>page.flow!.columns))errors.push({code:"COVERAGE",page:page.number});
    if(page.flow?.sections.some(s=>s.group&&!page.flow!.sections.some(owner=>owner.group===s.group&&owner.blockIds.includes(s.group!))))errors.push({code:"COVERAGE",page:page.number});
    const pageIds=pageBlocks(page);
    if(!manifest.output&&pageIds.some(id=>manifest.blocks.find(b=>b.id===id)?.page!==page.number))errors.push({code:"COVERAGE",page:page.number});
    for (const frame of [...frames, ...page.drawings,...(page.flow?.mode==="canvas"?page.flow.illustrations:[])]) if ((frame.x??0) + (frame.width??1) > 1.00001 || (frame.y??0) + (frame.height??1) > 1.00001) errors.push({ code: "OVERFLOW", page: page.number });
    for (const frame of frames) if (!manifest.output && frame.blockIds.some(id => manifest.blocks.find(block => block.id === id)?.page !== page.number)) errors.push({ code: "COVERAGE", page: page.number });
    for(const frame of frames)for(const id of frame.blockIds){const block=manifest.blocks.find(b=>b.id===id);if(block?.kind!=="text")continue;const style=styles.find(s=>s.blockId===id),role=styles.length?style?.role||"body":block.role;const color=style?.color??(role==="body"?spec.foreground:spec.accent);if(designFrameBackgrounds(spec,page,frame).some(bg=>contrast(color,bg)<4.5))errors.push({code:"CONTRAST",page:page.number,blockIds:[id]});}
    for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
      const a = frames[i], b = frames[j];
      if (Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > .001 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > .001) errors.push({ code: "COLLISION", page: page.number,blockIds:[...a.blockIds,...b.blockIds].slice(0,20) });
    }
  }
  if (contrast(spec.foreground, spec.background) < 4.5 || contrast(spec.accent, spec.background) < 4.5) errors.push({ code: "CONTRAST" });
  return errors;
}
export function contrast(a: string, b: string) {
  const luminance = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
