import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";
import { appVersion, versionGuard, visibleCategories } from "@/app_store/vibetest/flags";
import { drawTopics } from "@/app_store/vibetest/language-server";
import { clearLanguageProgress, languageMemory } from "@/app_store/vibetest/language-progress";
import { practiceLanguageCodes, type PracticeLanguage } from "@/app_store/vibetest/languages";
import { recordTestMe } from "@/app_store/vibetest/telemetry";
import { boundedFormData, sameOrigin, errorResponse } from "@/app_store/vibetest/http";
import { setVisitorCookie, visitor } from "@/app_store/vibetest/quota";
import { preparationAccess } from "@/lib/vibetest-access";
import { MAX_CV_BYTES, prepareInterview, preparePractice, prepareSubject } from "@/app_store/vibetest/server";
import { practiceSchema } from "@/app_store/vibetest/practice-server";
import { MAX_COMPANY_NAME, MAX_JOB_TEXT, publicHttpsUrl } from "@/app_store/vibetest/research";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const outdated = versionGuard(request);
  if (outdated) return outdated;
  try {
    const identity = visitor(request);
    const access = await preparationAccess(request, identity.id);
    const length = Number(request.headers.get("content-length") || 0);
    if (length > MAX_CV_BYTES + 100_000) return Response.json({ error: "INVALID_CV" }, { status: 413 });
    const form = await boundedFormData(request, MAX_CV_BYTES + 100_000);
    const category = form.get("category");
    const locale = form.get("locale");
    if (locale !== "fr" && locale !== "en") throw new Error("INVALID_INPUT");
    if ((category === "test-my-language" || category === "test-on-my-subject") && !visibleCategories(access.userId)[category]) {
      return Response.json({ error: "CATEGORY_UNAVAILABLE" }, { status: 403 });
    }
    // « Effacer ma progression » goes through this existing operation, so the Desktop relay needs no new route.
    if (category === "test-my-language" && form.get("action") === "clear-progress") {
      const target = String(form.get("targetLanguage") || "");
      if (target && !(practiceLanguageCodes as string[]).includes(target)) throw new Error("INVALID_INPUT");
      const cleared = access.userId ? clearLanguageProgress(access.userId, (target || undefined) as PracticeLanguage | undefined) : 0;
      return Response.json({ cleared }, { headers: { "Cache-Control": "no-store" } });
    }
    // TestOnMySubject accepts documents, which the generic branch below refuses.
    if (category === "test-on-my-subject") {
      const input = practiceSchema.safeParse({ category, title: form.get("title") ?? undefined, style: form.get("style") ?? undefined, minutes: form.get("minutes") ?? undefined });
      const documents = form.getAll("documents");
      if (!input.success || input.data.category !== "test-on-my-subject" || documents.some((file) => !(file instanceof File)) ||
        ["cv", "role", "jobUrl", "jobDescription", "companyName", "brief"].some((field) => form.has(field))) throw new Error("INVALID_INPUT");
      const result = await prepareSubject(identity.id, locale, input.data, documents as File[], access.key, access.backupKey, access.providerUserId);
      recordTestMe("preparation_ready", { category, appVersion: appVersion(request.headers) });
      const response = Response.json(result, { headers: { "Cache-Control": "no-store" } });
      setVisitorCookie(response, identity.cookie);
      return response;
    }
    if (category !== null && category !== "job-interview") {
      if (form.has("documents")) throw new Error("INVALID_INPUT");
      const fields = Object.fromEntries([...form.entries()].filter(([name]) => name !== "topics" && name !== "memory"));
      const input = practiceSchema.safeParse({ ...fields, category });
      if (!input.success || ["cv", "role", "jobUrl", "jobDescription", "companyName"].some((field) => form.has(field))) throw new Error("INVALID_INPUT");
      const practice = input.data;
      if (practice.category === "test-my-language") {
        // Topics and memory come from the server only; guests practise without memory.
        const history = access.providerUserId ? languageMemory(access.providerUserId, practice.targetLanguage) : { memory: undefined, recentTopics: new Set<string>() };
        practice.topics = drawTopics(practice.level, history.recentTopics);
        practice.memory = history.memory;
      }
      const result = preparePractice(identity.id, locale, practice, access.providerUserId);
      recordTestMe("preparation_ready", { category: practice.category, appVersion: appVersion(request.headers) });
      const response = Response.json(result, { headers: { "Cache-Control": "no-store" } });
      setVisitorCookie(response, identity.cookie);
      return response;
    }
    const role = String(form.get("role") || "").trim();
    const jobDescription = String(form.get("jobDescription") || "").trim();
    const rawJobUrl = String(form.get("jobUrl") || "").trim();
    const companyName = String(form.get("companyName") || "").trim();
    const candidateFile = form.get("cv");
    const jobUrl = rawJobUrl ? publicHttpsUrl(rawJobUrl) : "";
    if ((!rawJobUrl && role.length < 3) || role.length > 120 ||
      jobDescription.length > MAX_JOB_TEXT || companyName.length > MAX_COMPANY_NAME ||
      Boolean(jobDescription && rawJobUrl) || (rawJobUrl && !jobUrl)) {
      return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    if (candidateFile !== null && !(candidateFile instanceof File)) return Response.json({ error: "INVALID_CV" }, { status: 400 });
    const file = candidateFile instanceof File ? candidateFile : null;
    if (file?.size === 0) return Response.json({ error: "INVALID_CV" }, { status: 400 });
    if (file && file.size > MAX_CV_BYTES) return Response.json({ error: "INVALID_CV" }, { status: 413 });
    const result = await prepareInterview(identity.id, role, locale, file, jobDescription, jobUrl || "", companyName, access.key, access.providerUserId, access.backupKey);
    recordTestMe("preparation_ready", { category: "job-interview", appVersion: appVersion(request.headers) });
    const response = Response.json(result, { headers: { "Cache-Control": "no-store" } });
    setVisitorCookie(response, identity.cookie);
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === "PAYLOAD_TOO_LARGE") return Response.json({ error: "INVALID_CV" }, { status: 413 });
    return errorResponse(error);
  }
}

export const POST = trackedRoute(handlePOST, "preparation_ready", "VibeTest");
