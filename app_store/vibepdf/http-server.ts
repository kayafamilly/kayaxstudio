import "server-only";
export function pdfError(error: unknown) {
  const code = error instanceof Error ? error.message : "SERVICE_UNAVAILABLE";
  const statuses: Record<string, number> = {
    FORBIDDEN: 403, ACCOUNT_REQUIRED: 403, SIGN_IN_REQUIRED: 403, EMAIL_NOT_VERIFIED: 403, API_KEY_REQUIRED: 403, SUBSCRIPTION_REQUIRED: 403,
    INVALID_SESSION: 409, SESSION_BUSY: 409, SESSION_LIMIT: 409,
    INVALID_INPUT: 400, PAYLOAD_TOO_LARGE: 413,
    PROVIDER_QUOTA: 429, AGENT_UNAVAILABLE: 503, DESIGN_CREATIVE_QUALITY:422, DESIGN_VERIFICATION_FAILED:422,
    FREE_QUOTA: 429, FREE_BUDGET: 429, DESIGN_JOB_EXPIRED: 409, DESIGN_CANCELLED:409, AGENT_STEP_LIMIT: 409,
  };
  // Provider errors may contain API keys and document text. Never log or relay them.
  const known = Object.hasOwn(statuses, code);
  return Response.json({ error: known ? code : "SERVICE_UNAVAILABLE" }, { status: known ? statuses[code] : 503, headers: { "Cache-Control": "private, no-store" } });
}
