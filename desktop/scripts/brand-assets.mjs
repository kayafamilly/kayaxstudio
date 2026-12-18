// Generates each Store app's icon and cover with Nano Banana (Gemini image models, through OpenRouter),
// in the Prisme brand style. Optimised outputs go to ui/assets/app-<id>-{icon,cover}.webp and are listed in
// kx-ui/brand-assets.json, which the renderer reads (apps without an entry keep their generated SVG art).
//
//   node scripts/brand-assets.mjs --dry-run            prompts and estimated cost, no request
//   node scripts/brand-assets.mjs                      everything missing, within --max-cost (default 3 USD)
//   node scripts/brand-assets.mjs --only shadow --force --kind icon
//
// The key is OPENROUTER_NANO_BANANA, from the environment or from the .env given by --env (default: repo root).
// It is never printed or written anywhere.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, all) => {
  if (value.startsWith("--")) pairs.push([value.slice(2), all[index + 1] && !all[index + 1].startsWith("--") ? all[index + 1] : true]);
  return pairs;
}, []));

const models = {
  // Nano Banana 2 for the icons (they are small and must read instantly), Nano Banana 2 Lite for the covers.
  icon: args["icon-model"] || "google/gemini-3.1-flash-image",
  cover: args["cover-model"] || "google/gemini-3.1-flash-lite-image",
};
// Rough price of one 1K image, used for the budget until OpenRouter reports the real cost.
const estimate = (model) => model.includes("lite") ? 0.04 : model.includes("pro") ? 0.14 : 0.08;
const maxCost = Number(args["max-cost"] || 3);
const kinds = args.kind ? [args.kind] : ["icon", "cover"];
const only = typeof args.only === "string" ? new Set(args.only.split(",")) : null;
const apps = JSON.parse(await readFile(path("../kx-ui/brand-apps.json"), "utf8")).filter((app) => !only || only.has(app.id));
const manifestFile = path("../kx-ui/brand-assets.json");
const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
const logFile = path("../branding/apps/generation-log.json");
const log = existsSync(logFile) ? JSON.parse(await readFile(logFile, "utf8")) : [];
const rawDir = path("../.local/brand-assets/");
await mkdir(rawDir, { recursive: true });
await mkdir(path("../branding/apps/"), { recursive: true });

const style = [
  "kayaXstudio \"Prisme\" brand style: premium, minimal, modern software brand art.",
  "Deep ink background (#08090f) with a soft volumetric glow behind the subject.",
  "Glossy translucent glass and smooth enamel materials, soft studio rim light, subtle reflections, clean vector-like 3D forms with rounded edges.",
  "Brand signature: a few small square pixels detach from the top-right of the main shape and float away, exactly like the pixels escaping the K in the kayaXstudio logo reference.",
  "Use the logo reference only for its material, lighting and pixel motif: never draw the letter K.",
  "Absolutely no text, letters, numbers, words, brand logos or watermark. No people, no hands, no UI screenshots.",
].join(" ");

const iconPrompt = (app) => [
  `App icon symbol for "${app.name}", ${app.concept}.`,
  `One bold, instantly readable symbol: ${app.icon}. Centered, about 60% of the frame, front view with a slight 3/4 depth.`,
  `Made of glossy gradient glass from ${app.colors[0]} to ${app.colors[1]}, with a soft inner glow, with the same glossy finish as the kayaXstudio logo reference.`,
  "Full-bleed square: the dark background fills the whole canvas edge to edge. No rounded tile, no border, no frame.",
  "Crisp silhouette that stays readable at 48 pixels.",
  style,
].join(" ");

const coverPrompt = (app) => [
  `Wide cinematic key visual for "${app.name}", ${app.concept}.`,
  "The first reference image is this app's icon: keep its exact symbol, colours and glass material.",
  `Show that symbol as a large 3D glass object slightly left of center, with ${app.scene}, and small square pixels drifting off to the upper right.`,
  `Soft gradient light in ${app.colors[0]} and ${app.colors[1]}, calm negative space on the right third, subtle reflection on a dark glossy floor.`,
  style,
].join(" ");

function loadKey() {
  if (process.env.OPENROUTER_NANO_BANANA) return process.env.OPENROUTER_NANO_BANANA.trim();
  const file = typeof args.env === "string" ? args.env : path("../../.env");
  if (!existsSync(file)) return null;
  const line = readFileSync(file, "utf8").split(/\r?\n/).find((entry) => /^\s*(export\s+)?OPENROUTER_NANO_BANANA\s*=/.test(entry));
  return line ? line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "") : null;
}

const dataUrl = async (input, size = 512) => `data:image/png;base64,${(await sharp(input).resize(size, size, { fit: "cover" }).png().toBuffer()).toString("base64")}`;

async function request(key, { model, prompt, aspect, references }) {
  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "kayaXstudio Desktop" };
  const images = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST", headers,
    body: JSON.stringify({ model, prompt, n: 1, aspect_ratio: aspect, resolution: "1K",
      input_references: references.map((url) => ({ type: "image_url", image_url: { url } })) }),
  });
  if (images.ok) {
    const body = await images.json();
    const item = body.data?.[0];
    if (!item) throw new Error("no image in the response");
    const bytes = item.b64_json ? Buffer.from(item.b64_json, "base64") : Buffer.from(await (await fetch(item.url)).arrayBuffer());
    return { bytes, cost: body.usage?.cost };
  }
  if (![404, 405].includes(images.status)) throw new Error(`OpenRouter ${images.status}: ${(await images.text()).slice(0, 400)}`);
  // Older accounts: the same models through chat completions.
  const chat = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST", headers,
    body: JSON.stringify({ model, modalities: ["image", "text"], image_config: { aspect_ratio: aspect }, usage: { include: true },
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...references.map((url) => ({ type: "image_url", image_url: { url } }))] }] }),
  });
  if (!chat.ok) throw new Error(`OpenRouter ${chat.status}: ${(await chat.text()).slice(0, 400)}`);
  const body = await chat.json();
  const url = body.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url) throw new Error("no image in the response");
  return { bytes: Buffer.from(url.split(",")[1], "base64"), cost: body.usage?.cost };
}

const plan = [];
for (const app of apps) {
  for (const kind of kinds) {
    const file = `assets/app-${app.id}-${kind}.webp`;
    if (!args.force && manifest[app.id]?.[kind] && existsSync(path(`../ui/${file}`))) continue;
    plan.push({ app, kind, file, model: models[kind], prompt: kind === "icon" ? iconPrompt(app) : coverPrompt(app) });
  }
}
const planned = plan.reduce((sum, item) => sum + estimate(item.model), 0);
console.log(`${plan.length} image(s) to generate, about ${planned.toFixed(2)} USD (cap ${maxCost} USD).`);
if (args["dry-run"]) {
  for (const item of plan) console.log(`\n[${item.app.id} ${item.kind}] ${item.model}\n${item.prompt}`);
  process.exit(0);
}
if (!plan.length) process.exit(0);
const key = loadKey();
if (!key) throw new Error("OPENROUTER_NANO_BANANA is missing: set it in the environment or pass --env <path to .env>.");

const logo = await dataUrl(path("../branding/logo.png"));
let spent = 0;
for (const item of plan) {
  const cost = estimate(item.model);
  if (spent + cost > maxCost) { console.log(`Stopping: the next image would pass the ${maxCost} USD cap.`); break; }
  const iconFile = path(`../ui/assets/app-${item.app.id}-icon.webp`);
  // Covers reuse the app's icon so both share one symbol; icons follow the K logo.
  const references = item.kind === "cover" && existsSync(iconFile) ? [await dataUrl(iconFile), logo] : [logo];
  process.stdout.write(`${item.app.id} ${item.kind}… `);
  try {
    const result = await request(key, { model: item.model, prompt: item.prompt, aspect: item.kind === "icon" ? "1:1" : "16:9", references });
    spent += result.cost ?? cost;
    await writeFile(`${rawDir}${item.app.id}-${item.kind}.png`, await sharp(result.bytes).png().toBuffer());
    const output = item.kind === "icon"
      ? sharp(result.bytes).resize(512, 512, { fit: "cover" }).webp({ quality: 88, effort: 6 })
      : sharp(result.bytes).resize(1280, 720, { fit: "cover", position: "attention" }).webp({ quality: 80, effort: 6 });
    await output.toFile(path(`../ui/${item.file}`));
    manifest[item.app.id] = { ...manifest[item.app.id], [item.kind]: item.file };
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    log.push({ id: item.app.id, kind: item.kind, model: item.model, cost: result.cost ?? null, date: new Date().toISOString(), prompt: item.prompt });
    await writeFile(logFile, JSON.stringify(log, null, 2) + "\n");
    console.log(`ok${result.cost != null ? ` (${result.cost.toFixed(3)} USD)` : ""}`);
  } catch (error) {
    console.log(`failed: ${error.message}`);
  }
}
console.log(`Spent about ${spent.toFixed(2)} USD in this run.`);
