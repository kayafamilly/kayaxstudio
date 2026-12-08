import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";

async function main() {
  const directory = await mkdtemp(join(tmpdir(), "kayax-desktop-account-"));
  const origin = "http://localhost:3000";
  const personalKey = "qa_personal_gemini_key_1234567890";
  const device = randomBytes(32).toString("hex");
  const documentId = randomBytes(32).toString("hex");
  const callbackURL = "/fr/account/desktop-verified?from=desktop-app&app=vibepdf";
  Object.assign(process.env, {
    KAYAX_ACCOUNT_DB_PATH: join(directory, "accounts.sqlite"),
    VIBETEST_DB_PATH: join(directory, "quota.sqlite"),
    PUBLIC_REVIEWS_DB_PATH: join(directory, "reviews.sqlite"),
    VIBETEST_SIGNING_SECRET: randomBytes(32).toString("hex"),
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    KAYAX_KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64url"),
    GEMINI_API_KEY: "qa_studio_key",
    GEMINI_API_KEY_Fallback: "qa_studio_fallback",
    BREVO_API_KEY: "qa_mail_transport",
    BETTER_AUTH_URL: origin,
    KAYAX_ANALYTICS_ENABLED: "false",
    VIBEPDF_LOCAL_MODE: "false",
  });

  const messages: string[] = [];
  const providerKeys: string[] = [];
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "api.brevo.com" && url.pathname === "/v3/smtp/email") {
      messages.push((await request.json()).textContent);
      return Response.json({ messageId: "qa-only" });
    }
    assert.equal(url.hostname, "generativelanguage.googleapis.com");
    providerKeys.push(request.headers.get("x-goog-api-key") || "");
    if (request.method === "GET") return Response.json({ name: url.pathname });
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{
        functionCall: { name: "propose_pdf_changes", args: { message: "Rotation", operations: [{ type: "rotate_pages", pages: [1], degrees: 90 }] } },
      }] } }],
    });
  };
  try {
    const { auth } = await import("../lib/auth");
    const { getMigrations } = await import("better-auth/db/migration");
    const { accountDb } = await import("../lib/account-db");
    const { preparationAccess } = await import("../lib/vibetest-access");
    const { visitor } = await import("../app_store/vibetest/quota");
    const desktop = await import("../app/api/desktop/access/route");
    const key = await import("../app/api/account/key/route");
    const video = await import("../app/api/desktop/oneforallvideo/route");
    const pdf = await import("../app/api/vibepdf/session/route");
    const agent = await import("../app/api/vibepdf/agent/route");
    await (await getMigrations(auth.options)).runMigrations();

    const request = (path: string, body: object, cookie = "", desktopDevice = device, method = "POST") => new NextRequest(origin + path, {
      method, headers: { host: "localhost:3000", origin, "content-type": "application/json", cookie, "x-kayax-desktop-device": desktopDevice },
      ...(method === "DELETE" ? {} : { body: JSON.stringify(body) }),
    });
    const error = async (response: Response, reason: string) => {
      assert.equal((await response.json()).error, reason);
    };
    const authPost = (path: string, payload: object) => auth.handler(request("/api/auth/" + path, payload));
    const access = (appId: string, action: string, cookie = "", desktopDevice = device) =>
      desktop.POST(request("/api/desktop/access", { appId, action }, cookie, desktopDevice));

    await error(await access("oneforallvideo", "open"), "VIDEO_ACCOUNT_REQUIRED");
    const guest = await pdf.POST(request("/api/vibepdf/session", { documentId }));
    assert.equal(guest.status, 200);
    const visitorCookie = guest.headers.getSetCookie()[0].split(";")[0];
    const previous = await guest.json();
    assert.equal((await access("voiceme", "consume", visitorCookie)).status, 200);
    await error(await access("vibetest", "open"), "ACCOUNT_REQUIRED");
    const freshGuest = await access("vibetest", "open", "", randomBytes(32).toString("hex"));
    assert.equal(freshGuest.status, 200);
    assert.equal((await freshGuest.json()).keySetupRequired, undefined);

    const email = "desktop-qa@example.test", password = "Test-only-password-2026";
    const signup = await authPost("sign-up/email", { email, password, name: "Desktop QA", acquisitionSource: "other", callbackURL });
    assert.equal(signup.status, 200);
    assert.equal(messages.length, 1);
    const unverified = await authPost("sign-in/email", { email, password, callbackURL });
    assert.equal((await unverified.json()).code, "EMAIL_NOT_VERIFIED");
    assert.equal(messages.length, 2);
    const verificationLink = messages.at(-1)?.split("\n").find(line => line.includes("/verify-email?"));
    assert(verificationLink);
    assert.equal(new URL(verificationLink).searchParams.get("callbackURL"), callbackURL);
    const verify = await auth.handler(new Request(verificationLink));
    assert.equal(new URL(verify.headers.get("location")!, origin).pathname, "/fr/account/desktop-verified");
    const login = await authPost("sign-in/email", { email, password, callbackURL });
    assert.equal(login.status, 200);
    const cookie = [visitorCookie, ...login.headers.getSetCookie().map(line => line.split(";")[0])].join("; ");

    assert.equal((await access("voiceme", "consume", cookie)).status, 200);
    for (const id of ["vibepdf", "vibetest", "oneforallvideo"]) {
      assert.deepEqual(await (await access(id, "open", cookie)).json(),
        { allowed: true, policy: 2, keySetupRequired: true });
    }
    assert.deepEqual(await (await access("voiceme", "open", cookie)).json(), { allowed: true, policy: 2 });
    const input = {
      sessionId: previous.sessionId, jobId: randomUUID(), locale: "fr", prompt: "Tourne la page 1 de 90 degrés",
      document: { id: documentId, pageCount: 1, pages: [{ number: 1, width: 400, height: 600, rotation: 0 }], fields: [], signed: false },
    };
    const signedRequest = (path: string, body: object) => request(path, body, cookie);
    const practice = signedRequest("/api/vibetest/prepare", {});
    await assert.rejects(preparationAccess(practice, visitor(practice).id), /API_KEY_REQUIRED/);
    await error(await video.POST(signedRequest("/api/desktop/oneforallvideo", {})), "API_KEY_REQUIRED");
    await error(await agent.POST(signedRequest("/api/vibepdf/agent", input)), "API_KEY_REQUIRED");
    assert.deepEqual(providerKeys, []);

    assert.equal((await key.POST(signedRequest("/api/account/key", { key: personalKey }))).status, 200);
    assert.deepEqual(await (await access("vibetest", "open", cookie)).json(), { allowed: true, policy: 2 });
    assert.equal((await preparationAccess(practice, visitor(practice).id)).key, personalKey);
    await error(await agent.POST(signedRequest("/api/vibepdf/agent", input)), "INVALID_SESSION");
    const next = await (await pdf.POST(signedRequest("/api/vibepdf/session", { documentId }))).json();
    assert(next.personal);
    assert.equal((await agent.POST(signedRequest("/api/vibepdf/agent", { ...input, sessionId: next.sessionId }))).status, 200);
    assert.equal((await video.POST(signedRequest("/api/desktop/oneforallvideo", {
      method: "generateContent", model: "gemini-3.8-flash", body: {
        systemInstruction: { parts: [{ text: "Test" }] },
        contents: [{ parts: [{ text: "Synthetic test" }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2048 },
      },
    }))).status, 200);
    assert.deepEqual(providerKeys, [personalKey, personalKey, personalKey]);
    assert.equal((await key.DELETE(request("/api/account/key", {}, cookie, device, "DELETE"))).status, 200);
    assert.equal((await (await access("vibepdf", "open", cookie)).json()).keySetupRequired, true);
    await error(await agent.POST(signedRequest("/api/vibepdf/agent", { ...input, sessionId: next.sessionId })), "API_KEY_REQUIRED");
    assert.deepEqual(providerKeys, [personalKey, personalKey, personalKey]);
    console.log("PASS Desktop signup and resend callback, shared trial survives new profile, local account use, guest PDF session invalidation, and personal-key revocation.");
    accountDb().close();
  } finally {
    globalThis.fetch = fetchBefore;
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
