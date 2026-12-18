import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { paperShaderStyle } from "../engine/csp.mjs";

test("the Store CSP allows the exact style block Paper Shaders injects", async () => {
  const source = await readFile(new URL("../node_modules/@paper-design/shaders/dist/shader-mount.js", import.meta.url), "utf8");
  const style = source.match(/const defaultStyle = `([\s\S]*?)`;/)?.[1];
  assert.ok(style, "Paper Shaders no longer declares defaultStyle: check how it injects its styles");
  assert.equal(paperShaderStyle, `'sha256-${createHash("sha256").update(style).digest("base64")}'`);
});

test("React Aria finds the Store's marker and never injects its pressable <style>", async () => {
  const source = await readFile(new URL("../node_modules/react-aria/dist/private/interactions/usePress.mjs", import.meta.url), "utf8");
  const id = source.match(/STYLE_ID = '([^']+)'/)?.[1];
  const attribute = source.match(/PRESSABLE_ATTRIBUTE = '([^']+)'/)?.[1];
  assert.ok(id && attribute, "React Aria changed how usePress injects its style: check it against the Store CSP");
  assert.match(await readFile(new URL("../ui/index.html", import.meta.url), "utf8"), new RegExp(`id="${id}"`));
  assert.match(await readFile(new URL("../kx-ui/base.css", import.meta.url), "utf8"), new RegExp(`\\[${attribute}\\]`));
});
