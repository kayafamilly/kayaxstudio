import assert from "node:assert/strict";
import { proposeChanges } from "../app_store/vibepdf/agent-server";
import type { DocumentContext } from "../app_store/vibepdf/contracts";
import { geminiFailure, ProviderRouting, providerRouting, vibepdfModels, vibepdfStudioKeys } from "../app_store/vibepdf/provider-routing";

async function main() {
const context: DocumentContext = { id: "a".repeat(64), revision: "b".repeat(64), pageCount: 1, currentPage: 1, fields: [], signed: false, pages: [{ number: 1, width: 420, height: 595, rotation: 0 }] };
const originalFetch = globalThis.fetch, originalModels = process.env.VIBEPDF_MODELS;
process.env.VIBEPDF_MODELS = "gemini-test,gemini-other";
let failureStatus = 429;
let allFail = false;
const calls: string[] = [];
const selectedModels: string[] = [];
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const key = request.headers.get("x-goog-api-key") || "";
  calls.push(key);
  selectedModels.push(new URL(request.url).pathname.match(/models\/([^:]+)/)?.[1] || "");
  if (key === "PRIMARY" || allFail) return Response.json({ error: { code: failureStatus, message: failureStatus === 400 ? "API key not valid" : "Synthetic provider failure", status: failureStatus === 429 ? "RESOURCE_EXHAUSTED" : "PERMISSION_DENIED" } }, { status: failureStatus });
  return Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "propose_pdf_changes", args: { message: "Ready", operations: [] } } }] }, finishReason: "STOP" }] });
};
try {
  for (failureStatus of [429, 402, 403, 400, 503, 504]) {
    providerRouting.clear();
    calls.length = 0;
    selectedModels.length = 0;
    const result = await proposeChanges("PRIMARY", "Test", "fr", context, Date.now() + 60000, [], undefined, "FALLBACK");
    assert.equal(result.model, "gemini-test");
    if (failureStatus === 503 || failureStatus === 504) {
      assert.deepEqual(calls, ["PRIMARY", "PRIMARY", "FALLBACK"]);
      assert.deepEqual(selectedModels, ["gemini-test", "gemini-other", "gemini-test"],
        "After a service failure or timeout, sample another model before repeating the same one on the alternate key");
    } else {
      assert.deepEqual(calls, ["PRIMARY", "FALLBACK"], "Try the second key on the requested model after a credential or project refusal");
    }
    calls.length = 0;
    await proposeChanges("PRIMARY", "Second message", "fr", context, Date.now() + 60000, [], undefined, "FALLBACK");
    assert.deepEqual(calls, ["FALLBACK"], "The next message reuses the healthy key, not the exhausted project");
  }
  failureStatus = 429;
  providerRouting.clear();
  calls.length = 0;
  await assert.rejects(proposeChanges("PRIMARY", "Test", "fr", context, Date.now() + 60000), /PROVIDER_QUOTA/);
  assert.deepEqual(calls, ["PRIMARY", "PRIMARY"], "Personal keys have no implicit platform fallback");
  providerRouting.clear();
  calls.length = 0;
  await assert.rejects(proposeChanges("PRIMARY", "Test", "fr", context, Date.now() + 60000, [], undefined, "PRIMARY"), /PROVIDER_QUOTA/);
  assert.equal(calls.length, 2, "Identical keys are not tried twice per model");
  providerRouting.clear();
  calls.length = 0;
  allFail = true;
  await assert.rejects(proposeChanges("PRIMARY", "Test", "fr", context, Date.now() + 60000, [], undefined, "FALLBACK"), /PROVIDER_QUOTA/);
  assert.deepEqual(calls, ["PRIMARY", "FALLBACK", "PRIMARY", "FALLBACK"]);
  calls.length = 0;
  await assert.rejects(proposeChanges("PRIMARY", "Repeat", "fr", context, Date.now() + 60000, [], undefined, "FALLBACK"), /PROVIDER_QUOTA/);
  assert.equal(calls.length, 0, "Recently exhausted routes are not hammered again");
  calls.length = 0;
  await assert.rejects(proposeChanges("PRIMARY", "Test", "fr", context, Date.now() - 1, [], undefined, "FALLBACK"), /INVALID_SESSION/);
  assert.equal(calls.length, 0, "Expired sessions never contact either provider");
  let now = 0;
  const routing = new ProviderRouting(() => now);
  const first = routing.order(["primary", "fallback"], ["model-a", "model-b"]);
  routing.failed(first.id, first.routes[0], 429);
  assert(!routing.order(["primary", "fallback"],["model-b","model-a"],"design").routes.some(route=>route.model==="model-a"&&route.keyIndex===0),'Reordering model preferences must not retry a known exhausted credential');
  const reordered=routing.order(["fallback","primary"],["model-a"],"design");
  assert.deepEqual(reordered.routes,[{model:"model-a",keyIndex:0}],'Quota follows the actual key, not its pool index; the other account remains usable');
  assert.deepEqual(routing.order(["primary", "fallback"], ["model-a", "model-b"]).routes[0], { model: "model-a", keyIndex: 1 });
  assert.equal(routing.order(["personal"], ["model-a", "model-b"]).routes.length, 2, "Independent BYOK keys do not share health state");
  routing.succeeded(first.id, { model: "model-b", keyIndex: 1 });
  assert.deepEqual(routing.order(["primary", "fallback"], ["model-a", "model-b"]).routes.slice(0, 2), [
    { model: "model-a", keyIndex: 1 }, { model: "model-b", keyIndex: 1 },
  ]);
  const designRouting = routing.order(["primary", "fallback"], ["model-a", "model-b"], "design");
  assert(!designRouting.routes.some(route=>route.model==="model-a"&&route.keyIndex===0), "A known quota is shared across workloads for the same key/model");
  routing.succeeded(designRouting.id, { model: "model-a", keyIndex: 1 });
  assert.deepEqual(routing.order(["primary", "fallback"], ["model-a", "model-b"]).routes[1], { model: "model-b", keyIndex: 1 }, "Design health must not override the chat's known working key");
  assert.deepEqual(routing.order(["primary", "fallback"], ["model-a", "model-b"], "design").routes[0], { model: "model-a", keyIndex: 1 }, "Independent workload preferences are preserved");
  routing.failed(first.id, {model:"model-b", keyIndex:0}, 503);
  assert(!routing.order(["primary", "fallback"], ["model-b"], "design").routes.some(route => route.keyIndex === 0), "Service failures are remembered across agent and design");
  routing.failed(first.id, {model:"model-a", keyIndex:1}, 504);
  assert(routing.order(["primary", "fallback"], ["model-a"], "design").routes.some(route => route.keyIndex === 1), "A local timeout does not disable another workload");
  routing.failed(first.id, {model:"model-a", keyIndex:1}, 402);
  assert(!routing.order(["fallback"], ["model-b"], "design").routes.length, "An unavailable billing account is not retried on each model");
  now = 300_001;
  assert.deepEqual(routing.order(["primary", "fallback"], ["model-a", "model-b"]).routes[0], { model: "model-a", keyIndex: 0 }, "Cooldown and preference expire; recovered providers can be retried");
  assert.deepEqual(vibepdfModels(false, ""), ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]);
  assert.equal(vibepdfModels(true, "")[0], "gemini-3.5-flash-lite");
  assert.deepEqual(vibepdfModels(false, "gemini-3.7-flash,gemini-3.8-flash,gemini-3.5-flash,gemini-3.6-flash,gemini-3.5-flash-lite"), [
    "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite",
  ]);
  const apiError = Object.assign(new Error(JSON.stringify({error: {details: [{
    "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "2.5s",
  }]}})), {status: 429});
  const failure = geminiFailure(apiError);
  const retryPlan = routing.order(["personal"], ["model-a"]);
  routing.failed(retryPlan.id, retryPlan.routes[0], failure.status, failure.retryAfterMs);
  now += 2_499;
  assert.equal(routing.order(["personal"], ["model-a"]).routes.length, 0);
  now++;
  assert.equal(routing.order(["personal"], ["model-a"]).routes.length, 1, "Use the server's retry delay when provided");
  const realNow = Date.now;
  const normalFetch = globalThis.fetch;
  let elapsed = 0;
  process.env.VIBEPDF_MODELS = "gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite";
  providerRouting.clear();
  selectedModels.length = 0;
  Date.now = () => realNow() + elapsed;
  const initialPlan = providerRouting.order(["PRIMARY","FALLBACK"], vibepdfModels());
  for (const route of initialPlan.routes.filter(route=>route.model === "gemini-3.5-flash-lite")) {
    providerRouting.failed(initialPlan.id, route, 503, 10_000);
  }
  globalThis.fetch = async (input, init) => {
    const model = new URL(new Request(input, init).url).pathname.match(/models\/([^:]+)/)?.[1];
    selectedModels.push(model || "");
    if (model === "gemini-4-hydrogen") {
      elapsed = 15_000;
      return Response.json({ error: { code: 504, message: "Deadline exceeded" } }, { status: 504 });
    }
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall: {
      name: "propose_pdf_changes", args: { message: "Ready", operations: [] },
    } }] }, finishReason: "STOP" }] });
  };
  try {
    assert.equal((await proposeChanges("PRIMARY","Test","fr",context,Date.now()+60_000,[],undefined,"FALLBACK")).model,"gemini-3.5-flash-lite");
    assert.deepEqual(selectedModels, ["gemini-4-hydrogen", "gemini-3.5-flash-lite"], "A slow first attempt can use an alternative that became available during the request");
  } finally {
    Date.now = realNow;
    globalThis.fetch = normalFetch;
  }
  const [primaryKey, alternateKey, thirdKey] = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_Fallback, process.env.GEMINI_API_KEY_Fallback2];
  try {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY_Fallback2;
    process.env.GEMINI_API_KEY_Fallback = " fallback ";
    assert.deepEqual(vibepdfStudioKeys(), ["fallback"], "The alternate key can serve as the only configured studio credential");
  } finally {
    if (primaryKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = primaryKey;
    if (alternateKey === undefined) delete process.env.GEMINI_API_KEY_Fallback; else process.env.GEMINI_API_KEY_Fallback = alternateKey;
    if (thirdKey === undefined) delete process.env.GEMINI_API_KEY_Fallback2; else process.env.GEMINI_API_KEY_Fallback2 = thirdKey;
  }
  console.log("PASS: fallback on quota/unavailability/invalid key, model order, BYOK isolation, deduplication, both exhausted, expiry");
} finally {
  globalThis.fetch = originalFetch;
  if (originalModels === undefined) delete process.env.VIBEPDF_MODELS;
  else process.env.VIBEPDF_MODELS = originalModels;
}

}
main().catch(error => { console.error(error); process.exitCode = 1; });
