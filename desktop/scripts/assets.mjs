import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const output = here("../ui/assets/");
await mkdir(output, { recursive: true });
await copyFile(here("../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"), output + "geist.woff2");
await copyFile(here("../node_modules/@fontsource-variable/geist/LICENSE"), output + "geist-license.txt");
const logo = await readFile(here("../branding/logo.png"));
await sharp(logo).resize(512, 512).ensureAlpha().png().toFile(output + "logo.png");
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = await Promise.all(sizes.map(size => sharp(logo).resize(size, size).ensureAlpha().png().toBuffer()));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let imageOffset = header.length;
for (const [index, size] of sizes.entries()) {
  const entryOffset = 6 + 16 * index;
  const image = images[index];
  // ICO stores a dimension of 256 as zero in the directory entry.
  header[entryOffset] = size % 256;
  header[entryOffset + 1] = size % 256;
  header.writeUInt16LE(1, entryOffset + 4);
  header.writeUInt16LE(32, entryOffset + 6);
  header.writeUInt32LE(image.length, entryOffset + 8);
  header.writeUInt32LE(imageOffset, entryOffset + 12);
  imageOffset += image.length;
}
await writeFile(output + "logo.ico", Buffer.concat([header, ...images]));
