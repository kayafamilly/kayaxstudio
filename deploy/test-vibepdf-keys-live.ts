import assert from "node:assert/strict";
import { proposeChanges } from "../app_store/vibepdf/agent-server";
import { providerRouting } from "../app_store/vibepdf/provider-routing";
import type { DocumentContext } from "../app_store/vibepdf/contracts";

async function main() {
  const fallback = process.env.GEMINI_API_KEY_Fallback;
  assert(fallback, "Configure the second server Gemini key");
  assert.notEqual(process.env.GEMINI_API_KEY, fallback, "The two configured credentials are distinct");
  const document: DocumentContext = { id: "a".repeat(64), pageCount: 1, currentPage: 1, pages: [{ number: 1, width: 420, height: 595, rotation: 0 }], fields: [], signed: false };
  const prompt = "Réponds prêt, sans aucune opération.";
  const real = await proposeChanges("INVALID_PRIMARY_FOR_TEST", prompt, "fr", document, Date.now() + 180000, [], undefined, fallback);
  assert.deepEqual(real.operations, []);
  console.log(`PASS: actual rejected primary key switches to the real second account (${real.model})`);

  // Controlled quota failure, followed by an actual network request with the second key.
  const originalFetch = globalThis.fetch, calls: string[] = [];
  providerRouting.clear();
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (request.headers.get("x-goog-api-key") === "CONTROLLED_QUOTA") {
      calls.push("controlled-quota");
      return Response.json({ error: { code: 429, message: "Controlled quota failure", status: "RESOURCE_EXHAUSTED" } }, { status: 429 });
    }
    assert.equal(request.headers.get("x-goog-api-key"), fallback);
    calls.push("real-fallback");
    return originalFetch(input, init);
  };
  try {
    const first = await proposeChanges("CONTROLLED_QUOTA", prompt, "fr", document, Date.now() + 180000, [], undefined, fallback);
    assert.deepEqual(first.operations, []);
    assert.deepEqual(calls.slice(0, 2), ["controlled-quota", "real-fallback"]);
    calls.length = 0;
    await proposeChanges("CONTROLLED_QUOTA", prompt, "fr", document, Date.now() + 180000, [], undefined, fallback);
    assert.equal(calls[0], "real-fallback", "The next message reuses the healthy second key");
    assert(!calls.includes("controlled-quota"));
    console.log(`PASS: controlled 429 -> real second account, then healthy-key reuse (${first.model})`);
  } finally { globalThis.fetch = originalFetch; }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Live key verification failed"); process.exitCode = 1; });
