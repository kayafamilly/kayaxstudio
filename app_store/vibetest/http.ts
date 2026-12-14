import type { NextRequest } from "next/server";

async function boundedBody(request: Request, maxBytes: number): Promise<Buffer> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("PAYLOAD_TOO_LARGE");
  if (!request.body) throw new Error("INVALID_INPUT");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try { await reader.cancel(); } catch { /* The payload limit still applies if cancellation fails. */ }
        throw new Error("PAYLOAD_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

export async function boundedJson(request: Request, maxBytes: number): Promise<unknown> {
  const body = await boundedBody(request, maxBytes);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new Error("INVALID_INPUT");
  }
}

export async function boundedFormData(request: Request, maxBytes: number): Promise<FormData> {
  const contentType = request.headers.get("content-type") || "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) throw new Error("INVALID_INPUT");
  const body = await boundedBody(request, maxBytes);
  try {
    return await new Request(request.url, { method: "POST", headers: { "content-type": contentType }, body: new Uint8Array(body) }).formData();
  } catch {
    throw new Error("INVALID_INPUT");
  }
}

export function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host");
  if (!host) return false;
  const protocol = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.slice(0, -1);
  try {
    const source = new URL(origin);
    return source.host === host && source.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}

export function errorResponse(error: unknown): Response {
  const message = error instanceof Error ? error.message : "";
  if (message === "PAYLOAD_TOO_LARGE") return Response.json({ error: "INVALID_INPUT" }, { status: 413 });
  if (message === "INVALID_INPUT") return Response.json({ error: message }, { status: 400 });
  if (message === "INVALID_DOCUMENT" || message === "UNREADABLE_DOCUMENT" || message === "PPT_NOT_SUPPORTED") return Response.json({ error: message }, { status: 400 });
  if (message === "DOCUMENTS_TOO_LARGE") return Response.json({ error: message }, { status: 413 });
  if (message === "SUBJECT_NOT_FOUND") return Response.json({ error: message }, { status: 422 });
  if (message === "INVALID_CV" || message === "UNREADABLE_CV") {
    return Response.json({ error: message }, { status: 400 });
  }
  if (message === "UNREADABLE_JOB" || message === "JOB_SOURCE_BLOCKED") return Response.json({ error: message }, { status: 422 });
  if (message.includes("Failed to parse body as FormData")) {
    return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  if (message === "PREPARATION_FAILED" || message === "FEEDBACK_FAILED") {
    return Response.json({ error: message }, { status: 502 });
  }
  if (message === "COMMENT_FAILED") return Response.json({ error: message }, { status: 502 });
  if (message === "INVALID_SESSION") {
    return Response.json({ error: message }, { status: 409 });
  }
  if (message === "SIGN_IN_REQUIRED" || message === "EMAIL_NOT_VERIFIED" || message === "ACCOUNT_REQUIRED" || message === "API_KEY_REQUIRED" || message === "SUBSCRIPTION_REQUIRED") {
    return Response.json({ error: message }, { status: 403 });
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return Response.json({ error: "PROVIDER_QUOTA" }, { status: 429 });
  }
  if (message === "SERVICE_UNAVAILABLE") return Response.json({ error: message }, { status: 503 });
  if (message === "PROVIDER_BUSY" || /503|UNAVAILABLE|high demand/i.test(message)) {
    return Response.json({ error: "PROVIDER_BUSY" }, { status: 503 });
  }
  if (/AbortError|aborted|timeout/i.test(message)) return Response.json({ error: "PROVIDER_BUSY" }, { status: 503 });
  console.error("VibeTest request failed", error instanceof Error ? `${error.name}: ${message.slice(0, 240)}` : "Unknown error");
  return Response.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
}
