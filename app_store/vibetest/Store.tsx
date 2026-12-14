"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Bot, Check, FileText, Languages, Mail, MessageSquareText, Mic, Scan, Smartphone, ThumbsUp, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Locale } from "@/lib/site";
import { vibeCopy } from "./copy";
import { VibeTestLive, liveMicrophoneConstraints, type LiveModel } from "./live";
import { prepareFeedbackTranscript } from "./feedback-transcript";
import type { InterviewFeedback, InterviewLocale, TranscriptTurn } from "./types";
import { telemetry } from "@/lib/management/telemetry-client";

type Stage = "store" | "access" | "intro" | "setup" | "preparing" | "ready" | "live" | "experience" | "feedbackLoading" | "feedback";
type PreparedResponse = { id: string; role: string; companyName: string | null; posting: { title: string; employer: string | null; url: string } | null; companyResearch: "none" | "unavailable" | "wikidata" | "official"; companySourceUrl: string | null; rome: { code: string; title: string; source: string; sourceUrl: string; updated: string } | null; providerQuotaWarning?: boolean };
type LabAppName = "VibeTest" | "VibeAR" | "GmailVibe" | "VibePDF" | "Shadow" | "Vocalia" | "VibeMobileStudio" | "Recruitment Agent";
const appLabel = (app: LabAppName) => app === "VibeTest" ? "TestMe" : app;
type PublicReview = { id: string; quote: string; author: string; locale: Locale; createdAt: number };
type ReviewFeed = { counts: Record<"VibeTest" | "GmailVibe", number>; reviews: Record<"VibeTest" | "GmailVibe", PublicReview[]> };
type LikeFeed = Record<LabAppName, { count: number; liked: boolean }>;

function reviewCount(locale: Locale, count: number) {
  return locale === "fr" ? `${count} avis` : `${count} ${count === 1 ? "review" : "reviews"}`;
}

function ReviewCount({ locale, app, count, onOpen }: { locale: Locale; app: LabAppName; count: number | null; onOpen: (app: LabAppName, trigger: HTMLButtonElement) => void }) {
  return (
    <button type="button" onClick={(event) => onOpen(app, event.currentTarget)} aria-label={`${vibeCopy[locale].reviewsOpen} ${appLabel(app)} — ${count === null ? "…" : reviewCount(locale, count)}`} className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f4f1ea] px-3 py-1.5 text-xs font-semibold text-[#0d0e12] shadow-sm transition-colors hover:text-[#4c5cff]">
      <MessageSquareText size={14} aria-hidden="true" />{count === null ? "…" : reviewCount(locale, count)}
    </button>
  );
}

function CardSocial({ locale, app, count, like, onOpen, onLike }: { locale: Locale; app: LabAppName; count: number | null; like: { count: number; liked: boolean } | undefined; onOpen: (app: LabAppName, trigger: HTMLButtonElement) => void; onLike: (app: LabAppName) => void }) {
  return <div className="absolute right-8 top-20 z-20 flex items-center gap-2 sm:top-8">
    <ReviewCount locale={locale} app={app} count={count} onOpen={onOpen} />
    <button type="button" onClick={() => onLike(app)} aria-pressed={like?.liked || false} aria-label={`${like?.liked ? locale === "fr" ? "Retirer le like" : "Unlike" : locale === "fr" ? "Aimer" : "Like"} ${appLabel(app)}`} className={`inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f4f1ea] px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors hover:text-[#4c5cff] ${like?.liked ? "text-[#4c5cff]" : "text-[#0d0e12]"}`}><ThumbsUp size={14} aria-hidden="true" />{like?.count ?? 0}</button>
  </div>;
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function Store({ locale, gmailPublic, detectorTester = false }: { locale: Locale; gmailPublic: boolean; detectorTester?: boolean }) {
  const router = useRouter();
  const c = vibeCopy[locale];
  const gmailCard = <>
    <span className="w-fit rounded-full border border-white/30 px-3 py-1 text-xs font-semibold">{gmailPublic ? c.gmailBadge : locale === "fr" ? "En développement" : "In development"}</span>
    <div className="mt-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15"><Mail size={31} /></div>
    <h2 className="mt-6 font-display text-4xl tracking-[-0.06em]">GmailVibe</h2>
    <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/75">{gmailPublic ? c.gmailDescription : locale === "fr" ? "Les tests publics de GmailVibe sont suspendus pendant son développement." : "Public testing of GmailVibe is paused during development."}</p>
    <span className="mt-7 inline-flex items-center gap-2 text-sm font-bold">{gmailPublic ? c.gmailAction : locale === "fr" ? "En cours de développement" : "In development"}{gmailPublic && <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />}</span>
  </>;
  const developingProjects = [
    { name: "VibePDF", description: locale === "fr" ? "Dites simplement ce que vous voulez changer dans votre PDF : supprimer une page, remettre les pages dans l’ordre, ajouter du texte ou remplir un formulaire. VibePDF prépare les modifications, vous les validez, puis vous téléchargez le résultat." : "Simply say what you want to change in your PDF: remove a page, reorder pages, add text or fill in a form. VibePDF prepares the changes for your approval, then you download the result.", badge: c.projectBadge, Icon: FileText },
    { name: "Shadow", description: c.shadowDescription, badge: c.mobileProjectBadge, Icon: Smartphone },
    { name: "Vocalia", description: c.vocaliaDescription, badge: c.mobileProjectBadge, Icon: Languages },
    { name: "VibeMobileStudio", description: c.vibeMobileDescription, badge: c.projectBadge, Icon: Smartphone },
    { name: "Recruitment Agent", description: c.recruitmentDescription, badge: c.projectBadge, Icon: Bot },
  ] as const;
  const [stage, setStage] = useState<Stage>("store");
  const [selectedReviews, setSelectedReviews] = useState<LabAppName | null>(null);
  const [reviewFeed, setReviewFeed] = useState<ReviewFeed | null>(null);
  const [likes, setLikes] = useState<LikeFeed | null>(null);
  const [accessReason, setAccessReason] = useState<"account" | "key">("account");
  const [quotaNotice, setQuotaNotice] = useState(false);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState(false);
  const [role, setRole] = useState("");
  const [jobMode, setJobMode] = useState<"manual" | "url">("url");
  const [jobDescription, setJobDescription] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [language, setLanguage] = useState<InterviewLocale>(locale);
  const [cv, setCv] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState("");
  const [prepared, setPrepared] = useState<PreparedResponse | null>(null);
  const [status, setStatus] = useState<"connecting" | "connected" | "reconnecting" | "failed">("connecting");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([]);
  const [feedback, setFeedback] = useState<InterviewFeedback | null>(null);
  const [comment, setComment] = useState("");
  const [publishComment, setPublishComment] = useState(false);
  const [reviewAuthor, setReviewAuthor] = useState("");
  const [commentError, setCommentError] = useState("");
  const [commentSending, setCommentSending] = useState(false);
  const liveRef = useRef<VibeTestLive | null>(null);
  const recoveryRef = useRef("");
  const liveModelRef = useRef<LiveModel | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const startingRef = useRef(false);
  const finishingRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const reviewCloseRef = useRef<HTMLButtonElement>(null);
  const quotaCloseRef = useRef<HTMLButtonElement>(null);
  const reviewTriggerRef = useRef<HTMLButtonElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const fetchReviews = useCallback(() => {
    return fetch("/api/reviews", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("REVIEWS_UNAVAILABLE");
        return await response.json() as ReviewFeed;
      })
      .then((result) => {
        if (!Array.isArray(result.reviews?.VibeTest) || !Array.isArray(result.reviews?.GmailVibe) ||
          typeof result.counts?.VibeTest !== "number" || typeof result.counts?.GmailVibe !== "number") throw new Error("REVIEWS_UNAVAILABLE");
        setReviewFeed(result);
        setReviewsError(false);
      })
      .catch(() => setReviewsError(true))
      .finally(() => setReviewsLoading(false));
  }, []);

  const loadReviews = useCallback(() => {
    setReviewsLoading(true);
    void fetchReviews();
  }, [fetchReviews]);

  useEffect(() => { void fetchReviews(); }, [fetchReviews]);
  useEffect(() => {
    void fetch("/api/labs/likes", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((value) => { if (value?.likes) setLikes(value.likes); }).catch(() => undefined);
  }, []);

  async function toggleProjectLike(app: LabAppName) {
    try {
      const response = await fetch("/api/labs/likes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app }) });
      if (!response.ok) return;
      const result = await response.json() as { count: number; liked: boolean };
      setLikes((previous) => previous ? { ...previous, [app]: result } : previous);
    } catch { /* Counts remain unchanged while the network is unavailable. */ }
  }

  async function openVibeTest() {
    telemetry("app_open", "VibeTest");
    try {
      const response = await fetch("/api/vibetest/access", { cache: "no-store" });
      const access = await response.json() as { signedIn: boolean; verificationRequired: boolean; keyConnected: boolean; trialAvailable: boolean };
      if (response.ok && access.signedIn && !access.verificationRequired && !access.keyConnected) {
        router.push(`/${locale}/account/onboarding`);
        return;
      }
      if (response.ok && (access.verificationRequired || !access.signedIn && !access.trialAvailable)) {
        setAccessReason("account");
        setStage("access");
        return;
      }
    } catch { /* The server routes still enforce access. */ }
    setStage("intro");
  }

  const closeReviews = useCallback(() => {
    setSelectedReviews(null);
    reviewTriggerRef.current?.focus();
  }, []);
  const openReviews = useCallback((app: LabAppName, trigger: HTMLButtonElement) => {
    telemetry("reviews_open", app);
    reviewTriggerRef.current = trigger;
    setSelectedReviews(app);
    void loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    if (!selectedReviews) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    reviewCloseRef.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeReviews();
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", escape);
    };
  }, [selectedReviews, closeReviews]);

  const mapError = useCallback((code: string) => {
    if (code === "INVALID_CV" || code === "UNREADABLE_CV") return c.errorCv;
    if (code === "UNREADABLE_JOB") return c.errorJobUnreadable;
    if (code === "JOB_SOURCE_BLOCKED") return c.errorJobBlocked;
    if (code === "DAILY_LIMIT") return c.errorQuota;
    if (code === "ACCOUNT_REQUIRED" || code === "API_KEY_REQUIRED") return locale === "fr" ? "Connectez votre compte et votre clé Google AI Studio pour continuer." : "Connect your account and Google AI Studio key to continue.";
    if (code === "PROVIDER_QUOTA") return c.errorProvider;
    if (code === "PROVIDER_BUSY") return c.errorBusy;
    return c.errorGeneric;
  }, [c, locale]);

  useEffect(() => {
    if (!["access", "intro", "setup", "preparing", "ready", "experience"].includes(stage)) return;
    if (stage === "experience") commentRef.current?.focus();
    else closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && (stage === "access" || stage === "intro" || stage === "setup" || stage === "ready")) setStage("store");
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", escape);
    };
  }, [stage]);

  useEffect(() => {
    if (!quotaNotice) return;
    quotaCloseRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setQuotaNotice(false); };
    document.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", escape); };
  }, [quotaNotice]);

  const finish = useCallback(async () => {
    if (finishingRef.current || !prepared) return;
    finishingRef.current = true;
    telemetry("session_ended", "VibeTest", prepared.id);
    const live = liveRef.current;
    liveRef.current = null;
    await live?.close();
    const turns = live?.getTranscript() || [];
    setTranscript(turns);
    setComment("");
    setPublishComment(false);
    setReviewAuthor("");
    setCommentError("");
    setStage("experience");
  }, [prepared]);

  useEffect(() => {
    if (stage !== "live") return;
    const interval = window.setInterval(() => {
      if (startedAtRef.current !== null) setSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [stage]);

  useEffect(() => () => { void liveRef.current?.close(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (jobMode === "manual" && (role.trim().length < 3 || role.trim().length > 120)) { setError(c.errorRole); return; }
    if (jobMode === "url" && (!jobUrl.trim().startsWith("https://") || jobUrl.trim().length > 2048)) { setError(c.errorJobUrl); return; }
    if (cv && cv.size > 5 * 1024 * 1024) { setError(c.errorCv); return; }
    setStage("preparing");
    setLoading(cv ? c.loadingCv : c.loadingRole);
    try {
      const form = new FormData();
      form.set("role", jobMode === "manual" ? role.trim() : "");
      form.set("locale", language);
      if (jobMode === "manual" && jobDescription.trim()) form.set("jobDescription", jobDescription.trim());
      if (jobMode === "url" && jobUrl.trim()) form.set("jobUrl", jobUrl.trim());
      if (companyName.trim()) form.set("companyName", companyName.trim());
      if (cv) form.set("cv", cv);
      const preparation = await fetch("/api/vibetest/prepare", { method: "POST", body: form });
      const preparationData = await preparation.json();
      if (!preparation.ok) throw new Error(preparationData.error || "SERVICE_UNAVAILABLE");
      const details = preparationData as PreparedResponse;
      setPrepared(details);
      recoveryRef.current = "";
      liveModelRef.current = null;
      setRole(details.role);
      setStage("ready");
      if (details.providerQuotaWarning) setQuotaNotice(true);
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : "";
      if (code === "API_KEY_REQUIRED") { router.push(`/${locale}/account/onboarding`); setStage("store"); return; }
      if (code === "ACCOUNT_REQUIRED" || code === "SIGN_IN_REQUIRED") { setAccessReason("account"); setStage("access"); return; }
      if (code === "UNREADABLE_JOB" || code === "JOB_SOURCE_BLOCKED") { setJobMode("manual"); setRole(""); }
      if (code === "PROVIDER_QUOTA") setQuotaNotice(true);
      setError(code === "PROVIDER_QUOTA" ? "" : code === "MIC_DENIED" ? c.micError : mapError(code));
      setStage("setup");
    }
  }

  async function startInterview() {
    if (!prepared || startingRef.current) return;
    startingRef.current = true;
    setError("");
    setLoading(c.loadingMic);
    setStage("preparing");
    let stream: MediaStream | null = null;
    let live: VibeTestLive | null = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: liveMicrophoneConstraints });
      } catch { throw new Error("MIC_DENIED"); }
      setLoading(c.loadingLive);
      const resume = recoveryRef.current && liveModelRef.current;
      const data = resume
        ? { id: prepared.id, recovery: recoveryRef.current, model: resume, resume: false, transcript: [] }
        : { id: prepared.id, extendedThinking: true, liveProtocol: 2 };
      const session = await fetch(resume ? "/api/vibetest/reconnect" : "/api/vibetest/session", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      const sessionData = await session.json();
      if (!session.ok) throw new Error(sessionData.error || "SERVICE_UNAVAILABLE");
      recoveryRef.current = sessionData.recovery || recoveryRef.current;
      liveModelRef.current = sessionData.model;
      setSeconds(0);
      setTranscript([]);
      setFeedback(null);
      finishingRef.current = false;
      live = new VibeTestLive(sessionData.token, sessionData.model, prepared.id, recoveryRef.current, stream, {
        onStatus: (value) => {
          setStatus(value);
          if (value === "connected") telemetry("session_connected", "VibeTest", prepared.id);
        },
        onTurn: (turn) => setTranscript((previous) => [...previous, turn]),
        onLevel: setLevel,
        onFailure: (reason) => {
          telemetry(reason === "PROVIDER_QUOTA" ? "quota_blocked" : "app_error", "VibeTest", prepared.id);
          if (reason === "API_KEY_REQUIRED") { void liveRef.current?.close(); router.push(`/${locale}/account/onboarding`); return; }
          if (reason === "SIGN_IN_REQUIRED") { void liveRef.current?.close(); setAccessReason("account"); setStage("access"); return; }
          if (reason === "PROVIDER_QUOTA") setQuotaNotice(true);
          void finishRef.current?.();
        },
        onComplete: () => { void finishRef.current?.(); },
      }, false, { lifecycle: sessionData.lifecycle, fallbacks: sessionData.fallbacks, opening: sessionData.opening, resumePrompt: sessionData.resumePrompt });
      liveRef.current = live;
      await live.start();
      startedAtRef.current = Date.now();
      setStage("live");
    } catch (caught) {
      await live?.close();
      stream?.getTracks().forEach((track) => track.stop());
      if (liveRef.current === live) liveRef.current = null;
      const code = caught instanceof Error ? caught.message : "";
      if (code === "API_KEY_REQUIRED") { router.push(`/${locale}/account/onboarding`); setStage("store"); return; }
      if (code === "ACCOUNT_REQUIRED" || code === "SIGN_IN_REQUIRED") { setAccessReason("account"); setStage("access"); return; }
      if (code === "PROVIDER_QUOTA") setQuotaNotice(true);
      setError(code === "PROVIDER_QUOTA" ? "" : code === "MIC_DENIED" ? c.micError : mapError(code));
      setStage(code === "INVALID_SESSION" ? "setup" : "ready");
    } finally {
      startingRef.current = false;
    }
  }

  // The Live failure callback is created during preparation, before the final
  // prepared state update has rendered. Keep the latest finish action in a ref.
  const finishRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => { finishRef.current = finish; }, [finish]);

  async function retryFeedback() {
    if (!prepared) return;
    const turns = prepareFeedbackTranscript(transcript);
    if (!turns.some((turn) => turn.speaker === "candidate")) {
      setError(c.noAnswers);
      setStage("feedback");
      return;
    }
    setStage("feedbackLoading");
    setError("");
    let accessChanged = false;
    try {
      const response = await fetch("/api/vibetest/feedback", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: prepared.id, recovery: recoveryRef.current, transcript: turns }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "FEEDBACK_FAILED");
      setFeedback(payload as InterviewFeedback);
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : "";
      if (code === "API_KEY_REQUIRED") { accessChanged = true; router.push(`/${locale}/account/onboarding`); return; }
      if (code === "SIGN_IN_REQUIRED") { accessChanged = true; setAccessReason("account"); setStage("access"); return; }
      if (code === "PROVIDER_QUOTA") setQuotaNotice(true);
      setError(code === "PROVIDER_QUOTA" ? "" : code === "PROVIDER_BUSY" ? c.errorBusy : c.errorFeedback);
    } finally {
      if (!accessChanged) setStage("feedback");
    }
  }

  async function showFeedback() {
    if (!transcript.some((turn) => turn.speaker === "candidate")) {
      setError(c.noAnswers);
      setStage("feedback");
      return;
    }
    await retryFeedback();
  }

  async function submitComment() {
    if (!prepared || !comment.trim() || commentSending) return;
    setCommentSending(true);
    setCommentError("");
    try {
      const response = await fetch("/api/vibetest/comment", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: prepared.id, recovery: recoveryRef.current, comment: comment.trim(), publish: publishComment, author: reviewAuthor.trim() }),
      });
      if (!response.ok) throw new Error("COMMENT_FAILED");
      if (publishComment) void loadReviews();
      await showFeedback();
    } catch {
      setCommentError(c.errorComment);
    } finally {
      setCommentSending(false);
    }
  }

  function reset() {
    void liveRef.current?.close();
    liveRef.current = null;
    setStage("store"); setRole(""); setJobMode("url"); setJobDescription(""); setJobUrl(""); setCompanyName(""); setCv(null); setPrepared(null); setFeedback(null); recoveryRef.current = "";
    liveModelRef.current = null;
    setTranscript([]); setSeconds(0); startedAtRef.current = null; setError(""); setComment(""); setPublishComment(false); setReviewAuthor(""); setCommentError(""); setCommentSending(false); setQuotaNotice(false); finishingRef.current = false;
  }

  const selectedReviewList = selectedReviews === "VibeTest" || selectedReviews === "GmailVibe" ? reviewFeed?.reviews[selectedReviews] ?? [] : [];
  const countFor = (app: LabAppName): number | null => app === "VibeTest" || app === "GmailVibe" ? (reviewsError ? null : reviewFeed?.counts[app] ?? null) : 0;
  const selectedReviewInDevelopment = selectedReviews !== "VibeTest" && (selectedReviews !== "GmailVibe" || !gmailPublic);

  return (
    <main className="min-h-screen bg-[#f4f1ea] pt-28 text-[#0d0e12]">
      <div className="editorial-container pb-24">
        <Link href={`/${locale}`} className="inline-flex items-center gap-2 text-xs font-semibold text-black/50 transition hover:text-black"><ArrowLeft size={15} />{c.back}</Link>
        {!["live", "experience", "feedbackLoading", "feedback"].includes(stage) ? (
          <>
            <div className="mt-20 max-w-3xl"><p className="eyebrow text-[#4c5cff]">{c.eyebrow}</p><h1 className="brand-wordmark mt-5 text-[clamp(3.5rem,8vw,7.8rem)] leading-[0.92] tracking-[-0.075em]" aria-label={c.title}>kaya<span>X</span>labs</h1><p className="mt-7 max-w-xl text-lg text-black/60">{c.subtitle}</p></div>
            <div className="mt-16 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              <div className="group relative">
                <button type="button" onClick={() => void openVibeTest()} className="relative min-h-[380px] w-full overflow-hidden rounded-[2rem] bg-[#0d0e12] p-8 text-left text-white shadow-2xl shadow-black/10 transition-transform hover:-translate-y-1">
                  <span className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold">{c.cardBadge}</span>
                  <div className="mt-20 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#4c5cff]"><Mic size={31} /></div>
                  <h2 className="mt-6 font-display text-4xl tracking-[-0.06em]">{c.cardTitle}</h2>
                  <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/60">{c.cardDescription}</p>
                  <span className="mt-7 inline-flex items-center gap-2 text-sm font-bold text-[#aab0ff]">{c.cardAction}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></span>
                </button>
                <CardSocial locale={locale} app="VibeTest" count={countFor("VibeTest")} like={likes?.VibeTest} onOpen={openReviews} onLike={(app) => void toggleProjectLike(app)} />
              </div>
              <div className="relative flex min-h-[380px] flex-col overflow-hidden rounded-[2rem] border border-black/10 bg-white/70 p-8">
                <span className="w-fit rounded-full border border-black/15 px-3 py-1 text-xs font-semibold text-black/55">{c.vibeArBadge}</span>
                <div className="mt-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#e7e3da]"><Scan size={31} className="text-[#4c5cff]" /></div>
                <h2 className="mt-6 font-display text-4xl tracking-[-0.06em]">VibeAR</h2>
                <p className="mt-3 max-w-sm text-sm leading-relaxed text-black/55">{c.vibeArDescription}</p>
                <span className="mt-7 text-sm font-bold text-black/45">{c.vibeArAction}</span>
                <CardSocial locale={locale} app="VibeAR" count={0} like={likes?.VibeAR} onOpen={openReviews} onLike={(app) => void toggleProjectLike(app)} />
              </div>
              <div className="group relative">
                {gmailPublic ? <Link href={`/${locale}/labs/gmailvibe`} className="relative flex min-h-[380px] flex-col overflow-hidden rounded-[2rem] bg-[#4c5cff] p-8 text-left text-white shadow-xl shadow-[#4c5cff]/15 transition-transform hover:-translate-y-1">{gmailCard}</Link> : <div className="relative flex min-h-[380px] flex-col overflow-hidden rounded-[2rem] bg-[#4c5cff] p-8 text-left text-white shadow-xl shadow-[#4c5cff]/15">{gmailCard}</div>}
                <CardSocial locale={locale} app="GmailVibe" count={countFor("GmailVibe")} like={likes?.GmailVibe} onOpen={openReviews} onLike={(app) => void toggleProjectLike(app)} />
              </div>
              {detectorTester && <Link href={`/${locale}/labs/vibedetector`} className="group relative flex min-h-[380px] flex-col rounded-[2rem] border border-[#4c5cff]/30 bg-white p-8 transition-transform hover:-translate-y-1"><span className="w-fit rounded-full border border-[#4c5cff]/30 px-3 py-1 text-xs font-semibold text-[#4c5cff]">{locale === "fr" ? "MVP · tests privés" : "MVP · private testing"}</span><div className="mt-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#4c5cff]/10"><Scan size={31} className="text-[#4c5cff]" /></div><h2 className="mt-6 font-display text-4xl tracking-[-0.06em]">VibeDetector</h2><p className="mt-3 text-sm leading-relaxed text-black/60">{locale === "fr" ? "Testez la détection d’images générées et retouchées par IA avec vos photos de référence." : "Test detection of AI-generated and edited images with your reference photos."}</p><span className="mt-7 inline-flex items-center gap-2 text-sm font-bold text-[#4c5cff]">{locale === "fr" ? "Ouvrir le MVP" : "Open MVP"}<ArrowRight size={16} /></span></Link>}
              {developingProjects.map(({ name, description, badge, Icon }) => (
                <div key={name} className="relative flex min-h-[380px] flex-col overflow-hidden rounded-[2rem] border border-black/10 bg-white/70 p-8">
                  <span className="w-fit rounded-full border border-black/15 px-3 py-1 text-xs font-semibold text-black/55">{badge}</span>
                  <div className="mt-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#e7e3da]"><Icon size={31} className="text-[#4c5cff]" /></div>
                  <h2 className="mt-6 font-display text-4xl tracking-[-0.06em]">{name}</h2>
                  <p className="mt-3 max-w-sm text-sm leading-relaxed text-black/55">{description}</p>
                  <span className="mt-7 text-sm font-bold text-black/45">{c.developmentAction}</span>
                  <CardSocial locale={locale} app={name} count={0} like={likes?.[name]} onOpen={openReviews} onLike={(app) => void toggleProjectLike(app)} />
                </div>
              ))}
            </div>
          </>
        ) : null}

        {selectedReviews && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <button type="button" tabIndex={-1} aria-label={c.reviewsClose} onClick={closeReviews} className="absolute inset-0 bg-[#0d0e12]/75" />
            <section role="dialog" aria-modal="true" aria-labelledby="labs-reviews-title" className="relative z-10 w-full max-w-xl rounded-[2rem] bg-[#f4f1ea] p-6 shadow-2xl sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <p className="eyebrow text-[#4c5cff]">{c.reviewsTitle}</p>
                <button ref={reviewCloseRef} type="button" onClick={closeReviews} aria-label={c.reviewsClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-black/15 transition-colors hover:bg-[#e7e3da]"><X size={18} aria-hidden="true" /></button>
              </div>
              <h2 id="labs-reviews-title" className="mt-4 font-display text-3xl tracking-[-0.05em]">{appLabel(selectedReviews)}</h2>
              <p className="mt-2 text-sm font-semibold text-black/50">{reviewsLoading || (reviewsError && !selectedReviewInDevelopment) ? "…" : reviewCount(locale, selectedReviews ? countFor(selectedReviews) ?? 0 : 0)}</p>
              <div className="mt-7 max-h-[55vh] space-y-5 overflow-y-auto">
                {reviewsError && !selectedReviewInDevelopment ? <p role="alert" className="text-sm text-red-700">{c.reviewsUnavailable}</p> : reviewsLoading && !selectedReviewInDevelopment ? <p className="text-sm text-black/55">{c.reviewsLoading}</p> : selectedReviewList.length ? selectedReviewList.map((review) => <blockquote key={review.id} className="rounded-2xl border border-black/10 bg-white/70 p-5"><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">“{review.quote}”</p><cite className="mt-3 block text-xs not-italic text-black/50">— {review.author} · {review.locale.toUpperCase()}</cite></blockquote>) : <div className="rounded-2xl border border-black/10 bg-white/70 p-5"><p className="text-sm font-semibold">{c.reviewsEmpty}</p><p className="mt-2 text-sm leading-relaxed text-black/55">{selectedReviewInDevelopment ? c.reviewsDevelopmentHint : c.reviewsBetaHint}</p></div>}
                {selectedReviewList.length >= 50 && <p className="text-xs text-black/50">{c.reviewsRecent}</p>}
              </div>
            </section>
          </div>
        )}

        {stage === "live" && (
          <section className="mx-auto mt-10 max-w-5xl" aria-label={c.liveEyebrow}>
            <div className="flex flex-wrap items-center justify-between gap-4"><span className="eyebrow text-[#4c5cff]">{c.liveEyebrow}</span><div className="flex items-center gap-3 text-sm font-semibold"><span className={`h-2.5 w-2.5 rounded-full ${status === "connected" ? "bg-emerald-500" : status === "failed" ? "bg-red-500" : "animate-pulse bg-amber-500"}`} />{status === "connected" ? c.connected : status === "connecting" ? c.connecting : status === "reconnecting" ? c.reconnecting : c.failed}</div></div>
            <h1 className="mt-6 font-display text-[clamp(2.8rem,6vw,5.8rem)] leading-none tracking-[-0.07em]">{c.liveTitle}</h1>
            <p className="mt-5 max-w-xl text-black/55">{c.liveHint}</p>
            <div className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="relative flex min-h-[380px] flex-col items-center justify-center overflow-hidden rounded-[2rem] bg-[#0d0e12] text-white">
                <div className="absolute inset-0 opacity-50" style={{ background: "radial-gradient(circle at center, #4c5cff55, transparent 55%)" }} />
                <motion.div animate={{ scale: 1 + level * 0.2 }} transition={{ duration: 0.18 }} className="relative flex h-36 w-36 items-center justify-center rounded-full border border-white/30 bg-[#4c5cff]/70 shadow-[0_0_100px_#4c5cff99]"><Mic size={44} /></motion.div>
                <div className="relative mt-9 text-sm text-white/60">{role}</div>
                <div className="relative mt-3 font-mono text-2xl">{formatTime(seconds)}</div>
                <div className="relative mt-1 text-xs text-white/40">{c.remaining}</div>
              </div>
              <div className="flex min-h-[380px] flex-col rounded-[2rem] border border-black/10 bg-white/65 p-6">
                <p className="eyebrow text-black/40">Transcript</p>
                <div className="mt-5 flex-1 space-y-5 overflow-auto" aria-live="polite">
                  {transcript.slice(-6).map((turn, index) => <div key={`${index}-${turn.text.slice(0, 12)}`}><p className="text-xs font-bold uppercase tracking-wider text-[#4c5cff]">{turn.speaker === "candidate" ? c.candidate : c.recruiter}</p><p className="mt-1 text-sm leading-relaxed text-black/75">{turn.text}</p></div>)}
                </div>
                {prepared?.rome ? <a href={prepared.rome.sourceUrl} target="_blank" rel="noreferrer" className="mt-5 border-t border-black/10 pt-4 text-xs text-black/45 hover:text-black">{c.romeLabel} : {prepared.rome.title} · {prepared.rome.source} · {prepared.rome.updated}</a> : <p className="mt-5 border-t border-black/10 pt-4 text-xs text-black/45">{c.noRome}</p>}
              </div>
            </div>
            <button type="button" onClick={() => void finish()} className="mt-8 rounded-full bg-[#0d0e12] px-7 py-4 text-sm font-bold text-white transition hover:bg-[#4c5cff]">{c.finish}</button>
          </section>
        )}

        {stage === "feedbackLoading" && <div className="mx-auto mt-32 max-w-xl text-center"><div className="mx-auto h-16 w-16 animate-spin rounded-full border-4 border-black/10 border-t-[#4c5cff]" /><h1 className="mt-8 font-display text-4xl">{c.feedbackLoading}</h1><p className="mt-4 text-sm text-black/60">{c.feedbackWait}</p></div>}
        {stage === "feedback" && <section className="mx-auto mt-12 max-w-5xl"><p className="eyebrow text-[#4c5cff]">TestMe</p><h1 className="mt-5 font-display text-[clamp(3rem,7vw,6rem)] leading-none tracking-[-0.07em]">{c.feedbackTitle}</h1>{error && <div role="alert" className="mt-8 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm">{error}{transcript.some((turn) => turn.speaker === "candidate") && <button type="button" onClick={() => void retryFeedback()} className="ml-4 font-bold underline">{c.retry}</button>}</div>}{feedback && <><div className="mt-10 rounded-[2rem] bg-[#0d0e12] p-8 text-white"><p className="eyebrow text-[#aab0ff]">{c.summary}</p><p className="mt-4 max-w-3xl text-xl leading-relaxed">{feedback.summary}</p></div><div className="mt-6 grid gap-6 md:grid-cols-2"><FeedbackList title={c.strengths} points={feedback.strengths} evidence={c.evidence} advice={c.advice} /><FeedbackList title={c.improvements} points={feedback.improvements} evidence={c.evidence} advice={c.advice} /></div><div className="mt-6 rounded-[2rem] bg-white p-8"><h2 className="font-display text-2xl">{c.nextSteps}</h2><ul className="mt-4 space-y-3">{feedback.nextSteps.map((step) => <li key={step} className="flex gap-3 text-sm text-black/70"><Check size={18} className="shrink-0 text-[#4c5cff]" />{step}</li>)}</ul></div></>}{prepared?.rome && <a href={prepared.rome.sourceUrl} target="_blank" rel="noreferrer" className="mt-6 inline-block text-xs text-black/50 underline">{c.romeLabel} : {prepared.rome.title} · {prepared.rome.source} · {prepared.rome.updated}</a>}<div><button type="button" onClick={reset} className="mt-10 rounded-full bg-[#4c5cff] px-7 py-4 text-sm font-bold text-white">{c.again}</button></div></section>}
      </div>

      <AnimatePresence>
        {["access", "intro", "setup", "preparing", "ready", "experience"].includes(stage) && (
          <motion.div key="modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0d0e12]/70 p-4 backdrop-blur-md" onMouseDown={(event) => { if (event.target === event.currentTarget && (stage === "access" || stage === "intro" || stage === "setup" || stage === "ready")) setStage("store"); }}>
            <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} role="dialog" aria-modal="true" aria-labelledby="vibetest-modal-title" className="relative max-h-[90vh] w-full max-w-2xl overflow-auto rounded-[2rem] bg-[#f4f1ea] p-7 shadow-2xl sm:p-10">
              {(stage === "access" || stage === "intro" || stage === "setup" || stage === "ready") && <button ref={closeRef} type="button" aria-label={c.close} onClick={() => setStage("store")} className="absolute right-6 top-6 grid h-10 w-10 place-items-center rounded-full border border-black/15"><X size={18} /></button>}
              {stage === "access" && <div><p className="eyebrow text-[#4c5cff]">TestMe</p><h2 id="vibetest-modal-title" className="mt-4 max-w-lg font-display text-4xl tracking-[-0.06em]">{accessReason === "account" ? locale === "fr" ? "Votre premier essai est terminé." : "Your first try is complete." : locale === "fr" ? "Continuez avec votre clé." : "Continue with your key."}</h2><p className="mt-5 max-w-lg text-sm leading-relaxed text-black/60">{accessReason === "account" ? locale === "fr" ? "Créez un compte kayaXstudio et validez votre email pour pouvoir utiliser gratuitement les apps de Labs sans être limité." : "Create a kayaXstudio account and verify your email to use the Labs apps for free without limits." : locale === "fr" ? "Votre compte est prêt. Ajoutez votre clé Google AI Studio pour refaire des entretiens avec les quotas de votre projet Google." : "Your account is ready. Add your Google AI Studio key to run more interviews within your Google project's quotas."}</p><Link href={accessReason === "key" ? `/${locale}/account/onboarding` : `/${locale}/account?mode=signup`} className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-7 py-4 text-sm font-bold text-white">{accessReason === "account" ? locale === "fr" ? "Créer mon compte" : "Create account" : locale === "fr" ? "Ajouter ma clé" : "Add my key"}<ArrowRight size={16} /></Link></div>}
              {stage === "intro" && <><div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#4c5cff] text-white"><Mic size={27} /></div><p className="eyebrow mt-9 text-[#4c5cff]">{c.introEyebrow}</p><h2 id="vibetest-modal-title" className="mt-3 max-w-lg font-display text-[clamp(2.6rem,7vw,4.2rem)] leading-none tracking-[-0.07em]">{c.introTitle}</h2><p className="mt-6 max-w-lg leading-relaxed text-black/60">{c.introBody}</p><ul className="mt-8 space-y-3">{c.introPoints.map((point) => <li key={point} className="flex items-start gap-3 text-sm"><Check size={17} className="mt-0.5 shrink-0 text-[#4c5cff]" />{point}</li>)}</ul><button type="button" onClick={() => setStage("setup")} className="mt-9 inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-7 py-4 text-sm font-bold text-white">{c.start}<ArrowRight size={16} /></button></>}
              {stage === "setup" && <>
                <p className="eyebrow text-[#4c5cff]">TestMe</p>
                <h2 id="vibetest-modal-title" className="mt-3 font-display text-4xl tracking-[-0.06em]">{c.setupTitle}</h2>
                {error && <div role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700"><p>{error}</p>{jobMode === "manual" && jobUrl && (error === c.errorJobBlocked || error === c.errorJobUnreadable) && <a className="mt-2 inline-block font-semibold underline" href={jobUrl} target="_blank" rel="noreferrer">{c.openJob}</a>}</div>}
                <form onSubmit={(event) => void submit(event)} className="mt-8 space-y-7">
                  <div>
                    <p className="field-label">{c.setupMethod}</p>
                    <div className="mt-3 flex gap-2" role="group" aria-label={c.setupMethod}>
                      <button type="button" aria-pressed={jobMode === "url"} onClick={() => setJobMode("url")} className={`rounded-full px-4 py-2 text-xs font-bold ${jobMode === "url" ? "bg-[#0d0e12] text-white" : "border border-black/15 text-black/60"}`}>{c.jobLink}</button>
                      <button type="button" aria-pressed={jobMode === "manual"} onClick={() => setJobMode("manual")} className={`rounded-full px-4 py-2 text-xs font-bold ${jobMode === "manual" ? "bg-[#0d0e12] text-white" : "border border-black/15 text-black/60"}`}>{c.jobManual}</button>
                    </div>
                    <p className="mt-3 text-sm text-black/55">{jobMode === "url" ? c.jobUrlHint : c.jobManualHint}</p>
                  </div>
                  {jobMode === "url" ? <label className="field-label">{c.jobLink}<input className="field" type="url" aria-label={c.jobLink} value={jobUrl} onChange={(event) => setJobUrl(event.target.value)} maxLength={2_048} required placeholder={c.jobUrlPlaceholder} /></label> : <>
                    <label className="field-label">{c.roleLabel}<input className="field" value={role} onChange={(event) => setRole(event.target.value)} minLength={3} maxLength={120} required placeholder={c.rolePlaceholder} autoComplete="organization-title" /></label>
                    <label className="field-label">{c.jobLabel}<textarea className="field min-h-36 resize-y" aria-label={c.jobPaste} value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} maxLength={20_000} placeholder={c.jobPlaceholder} /></label>
                  </>}
                  <label className="field-label">{c.companyLabel}<input className="field" value={companyName} onChange={(event) => setCompanyName(event.target.value)} maxLength={120} placeholder={c.companyPlaceholder} autoComplete="organization" /></label>
                  <div><label className="field-label" htmlFor="vibetest-cv">{c.cvLabel}</label><label htmlFor="vibetest-cv" className="mt-3 flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-black/25 bg-white/60 p-5 text-sm text-black/65"><FileText size={22} className="text-[#4c5cff]" /><span>{cv?.name || c.cvHint}</span></label><input id="vibetest-cv" type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" className="sr-only" onChange={(event) => setCv(event.target.files?.[0] || null)} /></div>
                  <label className="field-label">{c.languageLabel}<select className="field" value={language} onChange={(event) => setLanguage(event.target.value as InterviewLocale)}><option value="fr">Français</option><option value="en">English</option></select></label>
                  <div className="flex flex-wrap items-center justify-between gap-4"><Link href={`/${locale}/labs/privacy`} target="_blank" className="text-xs text-black/45 underline">{c.privacy}</Link><button type="submit" className="rounded-full bg-[#4c5cff] px-7 py-4 text-sm font-bold text-white">{c.prepare}</button></div>
                </form>
              </>}
              {stage === "preparing" && <div className="py-16 text-center"><div className="vibetest-loader mx-auto"><span /><span /><span /><span /></div><h2 id="vibetest-modal-title" className="mt-10 font-display text-4xl tracking-[-0.06em]">{c.loadingTitle}</h2><p role="status" className="mt-4 text-sm text-black/55">{loading}</p></div>}
              {stage === "ready" && prepared && <div>
                <p className="eyebrow text-[#4c5cff]">TestMe</p>
                <h2 id="vibetest-modal-title" className="mt-3 font-display text-4xl tracking-[-0.06em]">{c.readyTitle}</h2>
                <p className="mt-4 text-sm leading-relaxed text-black/60">{c.readyHint}</p>
                <dl className="mt-7 space-y-4 rounded-2xl bg-white/70 p-5 text-sm">
                  <div><dt className="font-bold">{c.readyRole}</dt><dd className="mt-1 text-black/65">{prepared.role}</dd></div>
                  <div><dt className="font-bold">{c.readyPosting}</dt><dd className="mt-1 text-black/65">{prepared.posting ? c.readyPostingRead : jobDescription.trim() ? c.readyPostingPasted : c.readyPostingAbsent}</dd></div>
                  <div><dt className="font-bold">{c.readyCompany}</dt><dd className="mt-1 text-black/65">{prepared.companyName || c.readyCompanyMissing} · {prepared.companyResearch === "official" ? c.readyOfficial : prepared.companyResearch === "wikidata" ? c.readyWikidata : prepared.companyResearch === "unavailable" ? c.readyUnavailable : c.readyNoCompany}</dd></div>
                </dl>
                {prepared.companySourceUrl && <a className="mt-4 inline-block text-xs text-[#4c5cff] underline" href={prepared.companySourceUrl} target="_blank" rel="noreferrer">{c.readySource}</a>}
                {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
                <div className="mt-8 flex flex-wrap gap-3"><button type="button" onClick={() => void startInterview()} className="rounded-full bg-[#4c5cff] px-7 py-4 text-sm font-bold text-white">{c.readyStart}</button><button type="button" onClick={() => { setError(""); setStage("setup"); }} className="rounded-full border border-black/15 px-7 py-4 text-sm font-bold">{c.readyEdit}</button></div>
              </div>}
              {stage === "experience" && <div>
                <p className="eyebrow text-[#4c5cff]">TestMe</p>
                <h2 id="vibetest-modal-title" className="mt-3 font-display text-4xl tracking-[-0.06em]">{c.commentTitle}</h2>
                <p className="mt-4 text-sm leading-relaxed text-black/60">{c.commentHint}</p>
                <textarea ref={commentRef} className="field mt-6 min-h-40 resize-y" value={comment} onChange={(event) => setComment(event.target.value)} maxLength={publishComment ? 600 : 2000} aria-label={c.commentLabel} placeholder={c.commentPlaceholder} />
                <label className="mt-5 flex items-start gap-3 text-sm leading-relaxed"><input type="checkbox" checked={publishComment} onChange={(event) => setPublishComment(event.target.checked)} className="mt-1 accent-[#4c5cff]" /><span>{c.commentPublishConsent}</span></label>
                {publishComment && <><label className="mt-5 block text-sm font-semibold" htmlFor="vibetest-review-author">{c.commentAuthor}</label><input id="vibetest-review-author" className="field mt-2" value={reviewAuthor} onChange={(event) => setReviewAuthor(event.target.value)} maxLength={60} placeholder={c.commentAnonymous} />{comment.length > 600 && <p role="alert" className="mt-2 text-sm text-red-700">{c.commentPublicLimit}</p>}</>}
                {commentError && <p role="alert" className="mt-3 text-sm text-red-700">{commentError}</p>}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button type="button" disabled={!comment.trim() || commentSending || (publishComment && comment.trim().length > 600)} onClick={() => void submitComment()} className="rounded-full bg-[#4c5cff] px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{commentSending ? c.commentSending : publishComment ? c.commentPublish : c.commentSend}</button>
                  <button type="button" disabled={commentSending} onClick={() => void showFeedback()} className="rounded-full border border-black/15 px-6 py-3 text-sm font-bold disabled:opacity-50">{c.commentSkip}</button>
                </div>
              </div>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {quotaNotice && <motion.div key="quota-notice" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0d0e12]/70 p-4 backdrop-blur-md">
          <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} role="alertdialog" aria-modal="true" aria-labelledby="vibetest-quota-title" aria-describedby="vibetest-quota-description" className="w-full max-w-lg rounded-[2rem] bg-[#f4f1ea] p-7 shadow-2xl sm:p-10">
            <p className="eyebrow text-[#4c5cff]">TestMe</p>
            <h2 id="vibetest-quota-title" className="mt-4 font-display text-4xl tracking-[-0.06em]">{locale === "fr" ? "L’IA a atteint sa limite" : "AI has reached its limit"}</h2>
            <p id="vibetest-quota-description" className="mt-5 text-sm leading-relaxed text-black/65">{locale === "fr" ? "L’app risque de présenter des défauts : le quota gratuit de l’IA de Google semble épuisé pour aujourd’hui. Réessaie plus tard." : "The app may not work correctly: Google’s free AI quota seems to have run out for today. Please try again later."}</p>
            <button ref={quotaCloseRef} type="button" onClick={() => setQuotaNotice(false)} className="mt-8 rounded-full bg-[#0d0e12] px-7 py-4 text-sm font-bold text-white">{locale === "fr" ? "J’ai compris" : "Got it"}</button>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
    </main>
  );
}

function FeedbackList({ title, points, evidence, advice }: { title: string; points: InterviewFeedback["strengths"]; evidence: string; advice: string }) {
  return <div className="rounded-[2rem] bg-white p-8"><h2 className="font-display text-2xl tracking-[-0.04em]">{title}</h2><div className="mt-6 space-y-7">{points.map((point) => <div key={point.title} className="border-t border-black/10 pt-5"><h3 className="font-bold">{point.title}</h3><p className="mt-3 text-xs font-bold uppercase tracking-wider text-black/40">{evidence}</p><p className="mt-1 text-sm leading-relaxed text-black/65">{point.evidence}</p><p className="mt-3 text-xs font-bold uppercase tracking-wider text-black/40">{advice}</p><p className="mt-1 text-sm leading-relaxed text-black/65">{point.advice}</p></div>)}</div></div>;
}
