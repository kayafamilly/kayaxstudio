// Runs tests/windows-smoke.mjs against TestMe built from the current sources.
// Usage: node tests/testme-local-smoke.mjs [category ...]
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createFixture, sampleApp } from "./local-fixture.mjs";

const categories = process.argv.slice(2).length ? process.argv.slice(2) : ["job-interview", "business-pitch", "test-my-language", "test-on-my-subject"];
const smoke = fileURLToPath(new URL("./windows-smoke.mjs", import.meta.url));
const fixture = await createFixture();
let failed = false;
try {
  const release = await fixture.release("release", [await fixture.testmePackage(), await sampleApp()]);
  for (const category of categories) {
    console.log(`\n=== TestMe Windows smoke: ${category}`);
    const result = spawnSync(process.execPath, [smoke], {
      stdio: "inherit",
      env: { ...process.env, KAYAX_TEST_SHELL: fixture.shell, KAYAX_DESKTOP_RELEASE: release, KAYAX_TEST_CATEGORY: category },
    });
    if (result.status !== 0) { failed = true; console.error(`FAILED: ${category}`); }
  }
} finally {
  await fixture.cleanup();
}
process.exit(failed ? 1 : 0);
