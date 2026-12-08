"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Download, FilePlus2, FileText, Loader2, RotateCw, Send, ShieldCheck, Sparkles, Undo2, Redo2, Upload, X, PenLine } from "lucide-react";
import type { Locale } from "@/lib/site";
import { MAX_HISTORY_BYTES, MAX_PDF_BYTES, operationLabel, planSchema, type AgentPlan, type PdfOperation } from "./contracts";
import { renderReference } from "./visual";
import { localOcr, renderLocalPage, pngBytes } from "./ocr";
import type { PdfInfo } from "./engine";
import type { PdfWorker } from "./worker-client";
import { openViewer, verifyPdf } from "./viewer";
import { PdfCanvas } from "./PdfCanvas";
import { ElementEditor, type EditorContext } from "./ElementEditor";
import { AgentWorkspace } from "./agent-workspace";
import { prepareDesign, type PreparedDesignSource, type DesignMovement } from "./design-workspace";
import type { ScanReview, ReviewScan } from "./design-raster";
import type { DesignSpec } from "./design-contracts";
import type { ElementChange, LocalAsset } from "./elements";
import { SignatureDialog } from "./SignatureDialog";
import { SignatureControls } from "./SignatureOverlay";
import { fitSignature, SignatureDraft, type LocalSignature, type SignaturePlacement } from "./signature";
import { FileApproval, FileAttachments, FileOutput, FilePreview, ManualFileTools, fileError, type FileBridge,
  type RunRequest, type WorkspaceFile, type WorkspaceProgress, type WorkspaceResult } from "./FileTools";
import { fileExtension, MAX_FILE_BATCH, operations, validatePlan, type FileStep } from "../../desktop/engine/anythingpdf/operations.mjs";
import { AnythingPdfGuide } from "./AnythingPdfGuide";

type Snapshot = { bytes: Uint8Array; info: PdfInfo; label: string; warnings?:string[]; reconstructed?:boolean; movement?:DesignMovement[] };
type Access = { localMode?: boolean; signedIn: boolean; keyConnected: boolean; trialAvailable: boolean; verificationRequired: boolean; freeRemaining?: number };
type Entry = { role: "user" | "agent" | "system"; text: string; localOnly?: boolean };
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-semibold transition hover:border-[#6457db] hover:text-[#6457db] disabled:cursor-not-allowed disabled:opacity-35";

function errorText(code: string, fr: boolean) {
  const messages: Record<string, [string, string]> = {
    FREE_QUOTA: ["Vos demandes gratuites du jour sont utilisées. Revenez demain ou utilisez une clé personnelle facultative. L’édition locale, l’historique et l’export restent disponibles.", "Today's free requests are used. Return tomorrow or optionally use your own key. Local editing, history and export remain available."],
    FREE_BUDGET: ["Le budget gratuit du studio est atteint pour aujourd’hui. Votre PDF est conservé ; l’export et l’édition locale restent disponibles.", "Today's studio free budget is used. Your PDF is preserved; export and local editing remain available."],
    DESIGN_OCR_CORRECTION_UNSAFE: [ "La correction OCR chevauche une zone qui doit rester en image. Le document est intact. Relancez la refonte en conservant la zone d’origine ou essayez un scan plus net.", "The OCR correction overlaps an area that must remain an image. The document is intact. Retry using the original area or a clearer scan." ],
    DESIGN_CONTENT_LIMIT: ["La composition complète accepte jusqu’à 12 pages et 120 000 caractères. Demandez la transformation d’une page ou d’une zone.", "Full composition supports up to 12 pages and 120,000 characters. Request a page or region transformation."],
    DESIGN_OCR_REQUIRED: ["Cette page contient un scan ou un texte invisible. La composition complète ne peut pas encore garantir la conservation de ces éléments. Les retouches locales avec OCR restent disponibles.", "This page contains a scan or invisible text. Full composition cannot yet guarantee preservation of these elements. Local OCR edits remain available."],
    DESIGN_RASTER_COMPLEX: ["Le fond et le texte sont trop imbriqués pour reconstruire cette page fidèlement. Le document reste intact ; essayez une zone plus précise ou une retouche locale.", "Background and text are too intertwined to rebuild this page faithfully. Your document stays intact; try a narrower region or a local edit."],
    DESIGN_INVENTORY_INCOMPLETE: ["L’inventaire ne couvre pas fidèlement tous les objets. La transformation est refusée pour préserver le document.", "The inventory does not faithfully cover every object. Transformation was refused to preserve the document."],
    DESIGN_FORMS_UNSUPPORTED: ["La composition complète de formulaires interactifs nécessite d’abord une copie aplatie.", "Full composition of interactive forms first needs a flattened copy."],
    DESIGN_ANNOTATIONS_UNSUPPORTED: ["Cette page contient des liens ou annotations dont les positions ne peuvent pas encore être conservées. La transformation est refusée.", "This page contains links or annotations whose positions cannot yet be preserved. Transformation was refused."],
    DESIGN_REGION_OVERLAP: ["Un contenu traverse la limite de la zone et serait masqué. Demandez une zone plus large ou la page entière ; votre document est conservé.", "Content crosses the region boundary and would be covered. Request a larger region or the whole page; your document is preserved."],
    DESIGN_VERIFICATION_FAILED: ["Impossible de produire un aperçu qui respecte les contraintes de cette demande. Votre PDF est intact et votre demande est conservée.", "A preview meeting the requirements could not be produced. Your PDF and request are preserved."],
    DESIGN_COVERAGE_FAILED: ["L’aperçu ne conserve pas tout le contenu demandé. Votre PDF et votre demande sont conservés.", "The preview does not preserve all required content. Your PDF and request are preserved."],
    DESIGN_READABILITY_FAILED: ["La nouvelle mise en page réduit la lisibilité du texte. Votre PDF et votre demande sont conservés.", "The new layout reduces text readability. Your PDF and request are preserved."],
    DESIGN_VISUAL_FAILED: ["La correction n’a pas résolu le défaut repéré dans l’aperçu. Votre PDF et votre demande sont conservés.", "The revision did not resolve the issue found in the preview. Your PDF and request are preserved."],
    DESIGN_OUTSIDE_SELECTION: ["L’aperçu modifie aussi une zone hors de la sélection. Votre PDF et votre demande sont conservés.", "The preview also changes an area outside the selection. Your PDF and request are preserved."],
    DESIGN_CREATIVE_QUALITY:["L’agent a retravaillé sa composition mais sa revue éditoriale relève encore des défauts. Votre document reste intact et votre demande est conservée pour réessayer.","The agent revised its composition but its editorial review still found defects. Your document is intact and your request is preserved for retry."],
    DESIGN_CANCELLED: ["Conception annulée. Votre document reste intact.", "Design cancelled. Your document stays intact."],
    DESIGN_CONFIRM_FIRST:["Confirmez ou annulez la proposition avant de signer : la signature constitue une transaction distincte.","Confirm or cancel the proposal before signing: a signature is a separate transaction."],
    AbortError: ["Conception annulée. Votre document reste intact.", "Design cancelled. Your document stays intact."],
    DESIGN_JOB_EXPIRED: ["La conception a dépassé six minutes. Votre document reste intact ; réessayez sur une page ou une zone.", "Design exceeded six minutes. Your document stays intact; retry on a page or region."],
    ACCOUNT_REQUIRED: ["Pour utiliser l’IA, connectez-vous ou créez un compte gratuit.", "To use the AI, sign in or create a free account."],
    SUBSCRIPTION_REQUIRED: ["Votre essai gratuit de 3 jours est terminé. Pour continuer : 10 € par mois ou 100 € par an.", "Your 3-day free trial has ended. To continue: €10 a month or €100 a year."],
    SIGN_IN_REQUIRED: ["Confirmez votre adresse email, puis connectez-vous pour continuer.", "Confirm your email address, then sign in to continue."],
    EMAIL_NOT_VERIFIED: ["Validez votre adresse email pour continuer.", "Verify your email address to continue."],
    API_KEY_REQUIRED: ["Pour utiliser l’IA, ajoutez votre clé Google. Elle est gratuite et se crée en une minute.", "To use the AI, add your Google key. It is free and takes a minute to create."],
    PROVIDER_QUOTA: ["Le quota Gemini est atteint. Réessayez plus tard ; votre document est conservé.", "Gemini quota reached. Try later; your document is kept."],
    AGENT_UNAVAILABLE: ["Gemini est momentanément indisponible. Vous pouvez réessayer dans cette session.", "Gemini is temporarily unavailable. You can retry in this session."],
    INVALID_SESSION: ["Cette session a expiré. Relancez votre demande pour en ouvrir une nouvelle.", "This session expired. Send your request again to start a new one."],
    SESSION_LIMIT: ["La limite de 20 demandes de cette session est atteinte. Démarrez une nouvelle session.", "This session's 20-request limit is reached. Start a new session."],
    SESSION_BUSY: ["Une demande est déjà en cours dans cette session.", "A request is already running in this session."],
    WORKER_FAILED: ["Le moteur PDF a été interrompu. Votre document est conservé ; réessayez l’opération.", "The PDF engine stopped. Your document is preserved; retry the operation."],
    WORKER_TIMEOUT: ["Le traitement PDF a dépassé deux minutes. Votre document est conservé ; essayez une opération plus simple.", "PDF processing exceeded two minutes. Your document is preserved; try a simpler operation."],
    SELECTION_LIMIT: ["Une transaction accepte 200 changements maximum. Réduisez la sélection.", "A transaction accepts up to 200 changes. Narrow the selection."],
    STALE_DOCUMENT: ["Cette proposition vise une ancienne version du document. Relancez votre demande.", "This proposal targets an older document version. Retry your request."],
    INVALID_ELEMENT: ["La cible n’est pas dans la sélection. Sélectionnez les éléments et réessayez.", "The target is not selected. Select the elements and retry."],
    RECONSTRUCTION_REQUIRED: ["Cet objet complexe nécessite une reconstruction locale de la page. Utilisez Reconstruire la page et vérifiez l’aperçu.", "This complex object needs local page reconstruction. Use Rebuild page and review the preview."],
    ELEMENT_OUT_OF_BOUNDS: ["Les éléments doivent rester dans la page.", "Elements must remain inside the page."],
    OCR_EMPTY: ["Aucun texte reconnu. Vous pouvez reconstruire la page et ajouter du texte manuellement.", "No text recognized. Rebuild the page and add text manually."],
    OCR_FAILED: ["La reconnaissance locale n’a pas pu démarrer ou s’est interrompue. Votre document est conservé ; réessayez.", "Local text recognition could not start or was interrupted. Your document is preserved; retry."],
    OCR_TIMEOUT: ["La reconnaissance locale a dépassé deux minutes et a été arrêtée. Votre document est conservé.", "Local text recognition exceeded two minutes and was stopped. Your document is preserved."],
    INVALID_IMAGE: ["Choisissez une image PNG, JPEG ou WebP de moins de 10 Mo et 12 mégapixels (30 images et 100 Mo en mémoire maximum).", "Choose a PNG, JPEG or WebP under 10 MB and 12 megapixels (up to 30 images and 100 MB in memory)."],
    LAST_PAGE: ["Un PDF doit conserver au moins une page.", "A PDF must keep at least one page."],
    PAGE_OUT_OF_RANGE: ["Le plan désigne une page inexistante. Reformulez votre demande.", "The plan refers to a missing page. Rephrase your request."],
    TEXT_OUT_OF_BOUNDS: ["Le texte dépasserait la page. Demandez une taille plus petite ou une autre position.", "The text would overflow the page. Request smaller text or a different position."],
    PDF_SIZE: ["Choisissez un PDF de 30 Mo maximum.", "Choose a PDF up to 30 MB."],
    PDF_PAGE_LIMIT: ["Cette version accepte entre 1 et 500 pages.", "This version accepts between 1 and 500 pages."],
    ENCRYPTED_PDF: ["Ce PDF est protégé. Ouvrez une copie déverrouillée.", "This PDF is encrypted. Open an unlocked copy."],
    UNSUPPORTED_CHARACTERS: ["Certains caractères ne sont pas pris en charge par la police de cette version.", "Some characters are not supported by this version's font."],
    FORM_EXTRACTION_UNSUPPORTED: ["La fusion et l’extraction de PDF avec formulaires ne sont pas encore prises en charge. Aplatissez d’abord une copie si vous voulez perdre leur interactivité.", "Merging or extracting PDFs with forms is not supported yet. Flatten a copy first if you want to remove interactivity."],
    PREVIEW_FAILED: ["Impossible d’afficher cette page PDF.", "This PDF page could not be displayed."],
    VERIFICATION_FAILED: ["La vérification du PDF a échoué. Aucune modification n’a été conservée.", "PDF verification failed. No changes were kept."],
    AGENT_STEP_LIMIT: ["L’agent n’a pas terminé sa recherche. Votre demande est conservée : précisez la page ou une expression exacte, puis réessayez.", "The agent did not finish its inspection. Your request is preserved: specify a page or exact phrase and retry."],
    INVALID_INPUT: ["La demande est trop grande ou invalide. Réduisez la sélection ou désactivez sa capture et réessayez.", "The request is too large or invalid. Reduce the selection or disable its screenshot and retry."],
    INVALID_SIGNATURE: ["La signature est invalide. Dessinez-la à nouveau.", "Invalid signature. Please draw it again."],
    INVALID_FORM_FIELD: ["Le champ demandé est introuvable dans ce formulaire.", "The requested field was not found in this form."],
    INVALID_FORM_OPTION: ["La valeur demandée ne figure pas parmi les choix de ce champ.", "The requested value is not available for this field."],
    INVALID_CHECKBOX: ["Indiquez si cette case doit être cochée ou décochée.", "Choose whether to check or uncheck this box."],
    UNSUPPORTED_FORM_FIELD: ["Ce type de champ ne peut pas être rempli dans l’application.", "This field type cannot be filled in the app."],
    SIGNATURE_OUT_OF_BOUNDS: ["La signature doit rester entièrement dans la page.", "The signature must stay entirely inside the page."],
  };
  return messages[code]?.[fr ? 0 : 1] || (fr ? "L’opération n’a pas abouti. Le document précédent est conservé." : "The operation failed. Your previous document is preserved.");
}
async function request<T>(url: string, body?: unknown, method = "POST", signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", signal });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "SERVICE_UNAVAILABLE");
  return value;
}

type DesktopPdf = { save: (name: string, bytes: Uint8Array) => Promise<boolean>; chatEnabled: boolean; account?: (code: string) => Promise<void>; accountClosed?: (listener: () => void) => () => void; files?: FileBridge };
const accountGates = ["ACCOUNT_REQUIRED", "SIGN_IN_REQUIRED", "EMAIL_NOT_VERIFIED", "API_KEY_REQUIRED", "SUBSCRIPTION_REQUIRED"];

export function VibePdfApp({ locale, desktop }: { locale: Locale; desktop?: DesktopPdf }) {
  const productName = desktop ? "AnythingFile" : "VibePDF";
  const chatEnabled = !desktop || desktop.chatEnabled;
  const fileBridge = desktop?.files;
  const fr = locale === "fr";
  const workerRef = useRef<PdfWorker | null>(null);
  const [workerReady, setWorkerReady] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null), mergeInput = useRef<HTMLInputElement>(null);
  const chatInput = useRef<HTMLTextAreaElement>(null);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [cursor, setCursor] = useState(0);
  const current = history[cursor];
  const [name, setName] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [page, setPage] = useState(1), [zoom, setZoom] = useState(0.85);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Entry[]>([]);
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [scanReview, setScanReview] = useState<ScanReview | null>(null);
  const [scanEdits, setScanEdits] = useState<(string | null)[]>([]);
  const [scanIndex, setScanIndex] = useState(0);
  const resolveScan = useRef<((values: (string | null)[] | "keep-page" | null) => void) | null>(null);
  const reviewScan: ReviewScan = (review, signal) => new Promise((resolve, reject) => {
    const abort = () => resolveScan.current?.(null);
    resolveScan.current = values => {
      signal?.removeEventListener("abort", abort);
      resolveScan.current = null;
      setScanReview(null);
      if (values) resolve(values);
      else reject(new Error("DESIGN_CANCELLED"));
    };
    if (signal?.aborted) { abort(); return; }
    setScanEdits(review.words.map(word => word.text));
    setScanIndex(0);
    setScanReview(review);
    signal?.addEventListener("abort", abort, { once: true });
  });
  const [shareVisual, setShareVisual] = useState(true);
  const [privateSignature, setPrivateSignature] = useState(false);
  const [candidate, setCandidate] = useState<Snapshot | null>(null);
  const [compareBefore, setCompareBefore] = useState(false);
  const [designPreview, setDesignPreview] = useState<DesignSpec | undefined>(undefined);
  const designSource = useRef<PreparedDesignSource | undefined>(undefined);
  const assetsRef = useRef<LocalAsset[]>([]);
  const [editorContext, setEditorContext] = useState<EditorContext | null>(null);
  const [signature, setSignature] = useState<LocalSignature | null>(null);
  const [signatureDraft] = useState(() => new SignatureDraft());
  const [signatureIntent, setSignatureIntent] = useState<Extract<PdfOperation, { type: "place_signature" }> | null>(null);
  const [placement, setPlacement] = useState<SignaturePlacement | null>(null);
  const signing = Boolean(signatureIntent);
  const [access, setAccess] = useState<Access | null>(null);
  const [gate, setGate] = useState("");
  const [session, setSession] = useState<{ sessionId: string; expires: number; trial: boolean; personal?: boolean } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const expired = Boolean(session && session.expires <= now);
  const blocked = false;

  const [model, setModel] = useState("");
  const [dragging, setDragging] = useState(false);
  const latestMessages = useRef<HTMLDivElement>(null);
  const mutex = useRef(false);
  const designAbort=useRef<AbortController | null>(null);
  const [attachments, setAttachments] = useState<WorkspaceFile[]>([]);
  const [filePlan, setFilePlan] = useState<{ job: RunRequest; message: string; retry?: boolean } | null>(null);
  const [fileResults, setFileResults] = useState<WorkspaceResult[]>([]);
  const [filePreview, setFilePreview] = useState<{ file: WorkspaceFile; bytes: Uint8Array } | null>(null);
  const [fileProgress, setFileProgress] = useState<WorkspaceProgress | null>(null);
  const [workspaceId] = useState(() => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", ""));
  const [activeFileJob, setActiveFileJob] = useState(false);
  const [activePlanning, setActivePlanning] = useState(false);
  const importedPdf = useRef<{ snapshot: Snapshot; file: WorkspaceFile } | null>(null);
  const fileJobs = useRef(new Map<string, RunRequest>());
  const latestOutputs = fileResults.findLast(result => result.outputs.length)?.outputs ?? [];

  useEffect(() => fileBridge?.progress(setFileProgress), [fileBridge]);

  const accessPending=useRef<Promise<Access | null>|null>(null);
  const refreshAccess = useCallback(() => {
    if (!chatEnabled) return;
    if(accessPending.current)return accessPending.current;
    const pending=request<Access>("/api/vibepdf/session", undefined, "GET").then(value => { setAccess(value); if (value.keyConnected) setGate(""); return value; }).catch(() => { setAccess(null); return null; }).finally(()=>{accessPending.current=null;});
    accessPending.current=pending;return pending;
  }, [chatEnabled]);
  useEffect(() => {
    let disposed = false;
    void import("./worker-client").then(({ PdfWorker }) => {
      if (disposed) return;
      workerRef.current = new PdfWorker();
      setWorkerReady(true);
    }).catch(() => { if (!disposed) setError(errorText("WORKER_FAILED", fr)); });
    refreshAccess();
    window.addEventListener("focus", refreshAccess);
    return () => { disposed = true; designAbort.current?.abort(); workerRef.current?.destroy(); window.removeEventListener("focus", refreshAccess); };
  }, [refreshAccess, fr]);
  useEffect(() => desktop?.accountClosed?.(() => { void refreshAccess()?.then(refreshAccess); }), [desktop, refreshAccess]);
  useEffect(() => {
    if (!session || access?.localMode) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session, access?.localMode]);
  useEffect(() => {
    const transcript = latestMessages.current?.parentElement;
    transcript?.scrollTo({ top: transcript.scrollHeight, behavior: "smooth" });
  }, [messages, plan, filePlan, fileResults, filePreview]);
  useEffect(() => {
    if (!current) return;
    const preventLoss = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [current]);
  const previewError = useCallback((code: string) => setError(errorText(code, fr)), [fr]);
  useEffect(() => () => { if (signature) URL.revokeObjectURL(signature.url); }, [signature]);

  function prepareSignature(operation: Extract<PdfOperation, { type: "place_signature" }>) {
    if (!current?.info.pages[operation.page - 1]) { previewError("PAGE_OUT_OF_RANGE"); return; }
    setPlan(null); setCandidate(null);  setPlacement(null); setSignatureIntent(operation); setPage(operation.page);
  }
  async function startSigning() {
    if (!current || mutex.current || signing || plan) return;
    if (blocked) { setGate(access?.signedIn ? "API_KEY_REQUIRED" : "ACCOUNT_REQUIRED"); previewError("ACCOUNT_REQUIRED"); return; }
    mutex.current = true; setBusy(fr ? "Ouverture de la signature…" : "Opening signature…"); setError("");
    try {
      prepareSignature({ type: "place_signature", page });
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "SERVICE_UNAVAILABLE";
      if (accountGates.includes(code)) setGate(code);
      previewError(code); refreshAccess();
    } finally { mutex.current = false; setBusy(""); }
  }
  function useSignature(value: LocalSignature) {
    if (!signatureIntent || !current || blocked) { if (value !== signature) URL.revokeObjectURL(value.url); return; }
    setSignature(value);
    setPlacement(fitSignature(current.info.pages[signatureIntent.page - 1], value.height / value.width, signatureIntent));
    setPage(signatureIntent.page);
  }
  function closeSignature() { signatureDraft.clear(); setSignatureIntent(null); setPlacement(null); }
  function cancelSignature() {
    closeSignature();
    setMessages(items => [...items, { role: "system", text: fr ? "Placement de signature annulé. Aucune nouvelle signature n’a été ajoutée." : "Signature placement cancelled. No new signature was added." }]);
  }
  function redrawSignature() { if (placement) setSignatureIntent(placement); setPlacement(null); }
  function changePlacement(value: SignaturePlacement) { setPlacement(value); setPage(value.page); }

  async function openFile(file?: File, keepConversation = false) {
    if (!file || mutex.current || signing) return;
    if (current && !window.confirm(fr ? "Ouvrir un autre PDF ? Exportez d’abord vos modifications. La session agent actuelle sera terminée." : "Open another PDF? Export your changes first. The current agent session will end.")) return;
    mutex.current = true; setBusy(fr ? "Ouverture du PDF…" : "Opening PDF…"); setError("");
    try {
      if (file.size > MAX_PDF_BYTES || !file.size) throw new Error("PDF_SIZE");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = await workerRef.current!.inspect(bytes);
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      const id = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
      // Validate rendering before replacing the open document.
      const pdf = await openViewer(bytes); await pdf.getPage(1); await pdf.destroy();
      if (session) void request("/api/vibepdf/session", { sessionId: session.sessionId }, "DELETE").catch(() => {});
      designSource.current=undefined;setCompareBefore(false);
      const snapshot = { bytes, info, label: "Original" };
      setHistory([snapshot]); setCursor(0);
      assetsRef.current = []; setEditorContext(null);
      setDesignPreview(undefined);
      setName(file.name); setDocumentId(id); setPage(1); setSession(null); setPlan(null);
      if (!keepConversation) { setMessages([]); setPrompt(""); }
      setModel(""); setGate("");
      setCandidate(null); setShareVisual(true); setPrivateSignature(false);
      return { snapshot, documentId: id };
    } catch (cause) { previewError(cause instanceof Error ? cause.message : "INVALID_PDF"); }
    finally { mutex.current = false; setBusy(""); }
  }
  function keepSnapshot(snapshot: Snapshot) {
    designSource.current=undefined;setCompareBefore(false);
    setDesignPreview(undefined);
    const saved={...snapshot,reconstructed:Boolean(current?.reconstructed||snapshot.reconstructed),warnings:[...new Set([...(current?.warnings||[]),...(snapshot.warnings||[])])]};
    let snapshots = [...history.slice(0, cursor + 1), saved];
    // Always preserve the original; bound memory used by undo snapshots.
    while (snapshots.length > 2 && (snapshots.length > 16 || snapshots.reduce((sum, item) => sum + item.bytes.byteLength, 0) > MAX_HISTORY_BYTES)) snapshots = [snapshots[0], ...snapshots.slice(2)];
    setHistory(snapshots); setCursor(snapshots.length - 1); setPage(Math.min(page, snapshot.info.pageCount));
  }
  async function apply(operations: PdfOperation[]) {
    if (!current || mutex.current) return false;
    mutex.current = true; setBusy(fr ? "Modification et vérification de chaque page…" : "Applying and checking every page…"); setError("");
    try {
      const result = candidate || await workerRef.current!.apply(current.bytes, operations, operations.some(op => op.type === "place_signature") ? signature?.png : undefined, assetsRef.current);
      await verifyPdf(result.bytes, result.info.pageCount, candidate ? [] : operations);
      keepSnapshot({ ...result, label: operations.length === 0 ? (fr ? `Page ${page} reconstruite localement` : `Page ${page} rebuilt locally`) : candidate?.label || operations.map(op => operationLabel(op, fr)).join(" · ") });
      setMessages(items => [...items, { role: "system", text: (operations.length === 0 ? (fr ? `Reconstruction locale appliquée. ${result.info.pageCount} page(s) vérifiée(s) avec PDF.js.` : `Local rebuild applied. ${result.info.pageCount} page(s) checked with PDF.js.`) : fr ? `${operations.length} opération(s) appliquée(s). Structure relue et ${result.info.pageCount} page(s) rendue(s) avec PDF.js. Vérifiez aussi l’aperçu avant export.` : `${operations.length} operation(s) applied. Structure re-read and ${result.info.pageCount} page(s) rendered with PDF.js. Review the preview before exporting.`) + `\n${operations.map(op => operationLabel(op, fr)).join("\n")}` }]);
      setPlan(null);
      setPage(value=>Math.min(value,result.info.pageCount));
      setCandidate(null);
      if (operations.some(op => op.type === "place_signature")) { setPrivateSignature(true); setShareVisual(false); }
      return true;
    } catch (cause) { const code = cause instanceof Error ? cause.message : "VERIFICATION_FAILED"; previewError(code); if (accountGates.includes(code)) setGate(code); refreshAccess(); return false; }
    finally { mutex.current = false; setBusy(""); }
  }
  async function prepareElements(changes: ElementChange[]) {
    if (!current || !editorContext || mutex.current || blocked || plan) return;
    if(changes.length>200){previewError("SELECTION_LIMIT");return;}
    mutex.current = true; setBusy(fr ? "Préparation de l’aperçu…" : "Preparing preview…"); setError("");
    try {
      const operation: PdfOperation = { type: "edit_elements", revision: editorContext.revision, page, changes };
      const result = await workerRef.current!.apply(current.bytes, [operation], undefined, assetsRef.current);
      await verifyPdf(result.bytes, result.info.pageCount, [operation]);
      const message = (fr ? "Vérifiez la modification dans l’aperçu, puis confirmez." : "Review the edit in the preview, then confirm.") + (changes.some(c=>c.text!==undefined||c.font!==undefined||c.fontSize!==undefined) ? (fr ? " Le texte créé ou remplacé utilise la police embarquée Noto." : "Created or replaced text uses the embedded Noto font.") : "");
      setCandidate({ ...result, label: message }); setPlan({ message, operations: [operation] });
    } catch (cause) { const code = cause instanceof Error ? cause.message : "VERIFICATION_FAILED"; previewError(code); if (accountGates.includes(code)) setGate(code); }
    finally { mutex.current = false; setBusy(""); }
  }
  async function reconstruct(ocr: boolean) {
    if (!current || mutex.current || blocked || plan) return;
    mutex.current=true;setBusy(fr ? "Reconstruction locale de la page…" : "Rebuilding page locally…");setError("");
    try {
      let background: Uint8Array;let changes:ElementChange[]=[];let uncertain:string[]=[];
      if(ocr){const result=await localOcr(current.bytes,page,fr);background=result.background;changes=result.changes;uncertain=result.uncertain;}
      else {const {canvas}=await renderLocalPage(current.bytes,page);background=await pngBytes(canvas);canvas.width=0;canvas.height=0;}
      let result=await workerRef.current!.rebuild(current.bytes,page,background);
      if(changes.length){const graph=await workerRef.current!.elements(result.bytes,page);result=await workerRef.current!.apply(result.bytes,[{type:"edit_elements",revision:graph.revision,page,changes}]);}
      await verifyPdf(result.bytes,result.info.pageCount);
      const message=(fr ? "La page concernée sera reconstruite : son fond devient une image, ses annotations et liens perdent leur interactivité. Les nouveaux éléments restent éditables. Ceci n’est pas un caviardage sécurisé." : "This page will be rebuilt: its background becomes an image, its annotations and links lose interactivity. New elements remain editable. This is not secure redaction.")+(uncertain.length ? (fr ? "\nOCR incertain, à corriger : " : "\nUncertain OCR, please correct: ")+uncertain.slice(0,10).join(" · ") : "");
      setCandidate({...result,label:message});setPlan({message,operations:[]});setMessages(items=>[...items,{role:"system",text:message,localOnly:true}]);
    }catch(cause){const code=cause instanceof Error?cause.message:"VERIFICATION_FAILED";previewError(code);if(accountGates.includes(code))setGate(code);}
    finally{mutex.current=false;setBusy("");}
  }
  async function merge(file?: File) {
    if (!file || !current || mutex.current || signing) return;

    if (!window.confirm(fr ? "Ajouter les pages de ce PDF à la fin du document ?" : "Append this PDF's pages to the document?")) return;
    mutex.current = true; setBusy(fr ? "Fusion et vérification…" : "Merging and checking…"); setError("");
    try {
      if (file.size > MAX_PDF_BYTES) throw new Error("PDF_SIZE");
      const result = await workerRef.current!.merge(current.bytes, new Uint8Array(await file.arrayBuffer()));
      await verifyPdf(result.bytes, result.info.pageCount);
      keepSnapshot({ ...result, label: fr ? "Fusion de documents" : "Merged documents" }); setPlan(null);
      setMessages(items => [...items, { role: "system", text: fr ? `Fusion locale appliquée. Le document contient maintenant ${result.info.pageCount} pages.` : `Local merge applied. The document now contains ${result.info.pageCount} pages.` }]);
    } catch (cause) { previewError(cause instanceof Error ? cause.message : "INVALID_PDF"); }
    finally { mutex.current = false; setBusy(""); }
  }
  function fileFailure(cause: unknown) {
    const gateCode = accountGates.find(code => cause instanceof Error && cause.message.endsWith(code));
    if (gateCode) { setGate(gateCode); previewError(gateCode); }
    else setError(fileError(cause, fr));
  }

  async function attachFiles(value: "files" | "directory" | File[]) {
    if (!fileBridge || mutex.current || signing) return;
    mutex.current = true;
    let focus = false;
    try {
      const selected = typeof value === "string" ? await fileBridge.invoke("choose", value) : await fileBridge.drop(value);
      if (!selected.length) return;
      const files = new Map([...attachments, ...selected].map(file => [file.attachmentId ?? file.id, file]));
      if (files.size > MAX_FILE_BATCH) throw new Error("FILE_BATCH_LIMIT");
      setError("");
      setAttachments([...files.values()]);
      focus = true;
    } catch (cause) { fileFailure(cause); }
    finally {
      mutex.current = false;
      if (focus) chatInput.current?.focus();
    }
  }

  async function previewArtifact(file: WorkspaceFile) {
    if (!fileBridge || mutex.current) return;
    try {
      const bytes = await fileBridge.invoke("preview", file.id);
      if (fileExtension(file.name) === "pdf") {
        if (!workerReady) return;
        await openFile(new File([new Uint8Array(bytes)], file.name, { type: "application/pdf" }), true);
      } else {
        setFilePreview({ file, bytes });
      }
    } catch (cause) { fileFailure(cause); }
  }

  async function runFiles(job: RunRequest, retry = false) {
    if (!fileBridge || mutex.current) return;
    mutex.current = true;
    setActiveFileJob(true); setFileProgress(null); setError("");
    setBusy(fr ? "Traitement local des fichiers…" : "Processing files locally…");
    try {
      const output = await fileBridge.invoke(retry ? "retry" : "run", job);
      const { secret: _secret, ...replay } = job;
      fileJobs.current.set(job.jobId, replay);
      setFileResults(results => [...results.filter(result => result.jobId !== output.jobId), output]);
      setFilePlan(null);
    } catch (cause) {
      fileFailure(cause);
    } finally {
      mutex.current = false;
      setBusy(""); setActiveFileJob(false); setFileProgress(null);
      refreshAccess();
    }
  }

  function retryFiles(jobId: string) {
    const job = fileJobs.current.get(jobId);
    if (!job || mutex.current || filePlan) return;
    if (job.steps.some(step => operations[step.operation].secret)) {
      setFilePlan({ job, message: fr ? "Reprendre les fichiers en échec" : "Retry the failed files", retry: true });
      return;
    }
    void runFiles(job, true);
  }

  async function exportFiles(jobId: string) {
    if (!fileBridge || mutex.current) return;
    mutex.current = true;
    setBusy(fr ? "Export des fichiers…" : "Exporting files…"); setError("");
    try {
      if (await fileBridge.invoke("export", jobId)) {
        setMessages(items => [...items, { role: "system", localOnly: true, text: fr ? "Fichiers exportés." : "Files exported." }]);
      }
    } catch (cause) { fileFailure(cause); }
    finally { mutex.current = false; setBusy(""); refreshAccess(); }
  }

  async function workspacePdf() {
    if (!current || !fileBridge) return undefined;
    if (importedPdf.current?.snapshot !== current) {
      const file = await fileBridge.invoke("import-pdf", { name, bytes: current.bytes });
      importedPdf.current = { snapshot: current, file };
    }
    return importedPdf.current.file;
  }

  async function prepareManualFileTool(step: FileStep) {
    if (mutex.current) return;
    mutex.current = true;
    setError("");
    try {
      const openPdf = step.inputs.includes("$all") ? await workspacePdf() : undefined;
      const jobId = crypto.randomUUID();
      setFilePlan({ message: operations[step.operation][fr ? "fr" : "en"], job: {
        jobId, selected: openPdf ? [openPdf.id] : attachments.map(file => file.id),
        previous: latestOutputs.map(file => file.id), steps: [step],
      } });
    } catch (cause) { fileFailure(cause); }
    finally { mutex.current = false; }
  }

  async function planFiles(text: string): Promise<"handled" | "editor" | WorkspaceFile> {
    if (!fileBridge) return "editor";
    if (!current && !attachments.length && !latestOutputs.length) {
      await attachFiles("files");
      return "handled";
    }
    mutex.current = true;
    const cancellation = new AbortController();
    designAbort.current = cancellation;
    setActivePlanning(true);
    setBusy(fr ? "L’agent prépare les opérations…" : "The agent is planning the operations…");
    setError(""); setGate("");
    let activeSession: string | undefined;
    try {
      const openPdf = await workspacePdf();
      await refreshAccess();
      const active = await request<{ sessionId: string }>("/api/vibepdf/session", { documentId: workspaceId }, "POST", cancellation.signal);
      activeSession = active.sessionId;
      const jobId = crypto.randomUUID();
      const proposal = await request<{ action: "execute" | "clarify" | "editor"; message: string; steps: unknown; editorFileId?: string }>(
        "/api/vibepdf/files", {
          sessionId: activeSession, documentId: workspaceId, jobId, prompt: text, locale,
          selected: attachments.map(({ id, name, bytes }) => ({ id, name, bytes })),
          previous: latestOutputs.map(({ id, name, bytes }) => ({ id, name, bytes })),
          currentPdf: openPdf,
          conversation: messages.filter(item => !item.localOnly && (item.role === "user" || item.role === "agent"))
            .slice(-6).map(item => ({ role: item.role, text: item.text.slice(0, 1200) })),
        }, "POST", cancellation.signal);
      cancellation.signal.throwIfAborted();
      if (proposal.action === "editor") {
        const documents = [...attachments, ...latestOutputs].filter(file => fileExtension(file.name) === "pdf");
        const target = documents.find(file => file.id === proposal.editorFileId);
        if (target && target.id !== openPdf?.id) return target;
        if (current) return "editor";
        if (documents.length === 1) return documents[0];
      }
      setPrompt("");
      setMessages(items => [...items, { role: "user", text }, { role: "agent", text: proposal.message }]);
      if (proposal.action === "execute") {
        setFilePlan({
          message: proposal.message,
          job: { jobId, selected: attachments.map(file => file.id), previous: latestOutputs.map(file => file.id), steps: validatePlan(proposal.steps) },
        });
      }
    } catch (cause) {
      fileFailure(cancellation.signal.aborted ? "FILE_CANCELLED" : cause);
    } finally {
      if (activeSession) void request("/api/vibepdf/session", { sessionId: activeSession }, "DELETE").catch(() => {});
      if (designAbort.current === cancellation) designAbort.current = null;
      mutex.current = false; setBusy(""); setActivePlanning(false); refreshAccess();
    }
    return "handled";
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!prompt.trim() || mutex.current || filePlan || (plan && !designPreview) || signing) return;
    const text = prompt.trim();
    if (fileBridge && !designPreview) {
      const plainText = text.normalize("NFD").replace(/\p{M}/gu, "");
      const ocrForEdit = /\bocr\b/i.test(plainText) &&
        /\b(?:remplac\w*|replace\w*|redessin\w*|redesign\w*|refais|reconstru\w*|rebuild\w*)\b/i.test(plainText);
      const fileCommand = /\b(?:convert\w*|export\w*|compress\w*|fusion\w*|merge|split|divis\w*|reduire|redimension\w*|tradui\w*|translat\w*|repara\w*|repar\w*|decrypt\w*|unlock\w*|protege\w*|ocr|searchable|recherchable|factur-x|certificat\w*|annot\w*|password|mot de passe|metadata|metadonnees|images? (?:incorporees?|integrees?)|embedded images?)\b/i
        .test(plainText) && !ocrForEdit;
      if (!current || fileCommand || attachments.length || latestOutputs.length) {
        const route = await planFiles(text);
        if (route === "handled") return;
        if (route !== "editor") {
          try {
            const bytes = await fileBridge.invoke("preview", route.id);
            const opened = await openFile(new File([new Uint8Array(bytes)], route.name, { type: "application/pdf" }), true);
            if (opened) await sendPdfRequest(text, opened);
          } catch (cause) { fileFailure(cause); }
          return;
        }
      }
    }
    await sendPdfRequest(text);
  }

  async function sendPdfRequest(text: string, opened?: { snapshot: Snapshot; documentId: string }) {
    const source = opened?.snapshot ?? current;
    const targetDocumentId = opened?.documentId ?? documentId;
    const targetPage = opened ? 1 : page;
    const activeDesign = opened ? undefined : designPreview;
    if (!source || mutex.current) return;
    if (blocked) { setGate(access?.signedIn ? "API_KEY_REQUIRED" : "ACCOUNT_REQUIRED"); previewError("ACCOUNT_REQUIRED"); return; }
    mutex.current = true; setBusy(fr ? "L’agent prépare votre demande…" : "The agent is preparing your request…"); setError(""); setGate("");
    const jobId=crypto.randomUUID();
    const deadline=Date.now()+360000;
    const cancellation=new AbortController();designAbort.current=cancellation;
    setActivePlanning(true);
    const expiry=setTimeout(()=>cancellation.abort(new Error("DESIGN_JOB_EXPIRED")),360000);
    cancellation.signal.addEventListener("abort",()=>workerRef.current?.cancelPending(),{once:true});
    let jobSession: string | undefined;
    let producedCandidate=false;
    try {
      let active = opened ? null : session;
      const currentAccess = desktop ? await refreshAccess() : access;
      if (!desktop && active?.personal && !currentAccess?.keyConnected && !currentAccess?.localMode) throw new Error("API_KEY_REQUIRED");
      if (!active || active.expires <= Date.now() ||
          (desktop && currentAccess?.signedIn && (!active.personal || !currentAccess.keyConnected)) ||
          (!desktop && active.personal === false && currentAccess?.keyConnected && !currentAccess.localMode)) {
        // Complete initial visitor-cookie issuance before creating its bound
        // session; concurrent first GETs otherwise replace its owner cookie.
        await refreshAccess();
        active = await request("/api/vibepdf/session", { documentId: targetDocumentId });
        setSession(active); setNow(Date.now()); refreshAccess();
      }
      jobSession=active!.sessionId;
      const draft=activeDesign&&candidate?candidate:source;
      const draftPage = Math.min(targetPage, draft.info.pageCount);
      const workspace = new AgentWorkspace(draft.bytes, draft.info, draftPage, workerRef.current!, fr,cancellation.signal);
      await workspace.initialize(opened || compareBefore ? null : editorContext);
      await workspace.inspectMentionedEditPages(text);
      const target = workspace.context(targetDocumentId,assetsRef.current).selection || { page: draftPage, x: 0, y: 0, width: draft.info.pages[draftPage-1].width, height: draft.info.pages[draftPage-1].height };
      const mayShareVisual = !opened && shareVisual && !privateSignature && !draft.info.signed && workspace.page === target.page;
      const reference = mayShareVisual
        ? await renderReference(draft.bytes, target) : undefined;
      const conversation = messages.filter(entry=>!entry.localOnly).slice(-6).map(entry => ({ role: entry.role, text: entry.text.slice(0, 2000) }));
      let result: AgentPlan & { model: string };
      let parsed: AgentPlan | undefined;
      const stagedMessages:string[]=[];
      const stagedChanges:string[]=[];
      for (let step = 0; step < 5; step++) {
        if (active!.trial && active!.expires <= Date.now()) throw new Error("ACCOUNT_REQUIRED");
        cancellation.signal.throwIfAborted();
        if(Date.now()>=deadline)throw new Error("DESIGN_JOB_EXPIRED");
        const document=workspace.context(targetDocumentId,assetsRef.current);
        if(activeDesign)document.inspection=("A full composition draft is awaiting approval; the current document is that visible draft. The user is refining it. "+(document.inspection||"")).slice(0,2000);
        result = await request<AgentPlan & { model: string }>("/api/vibepdf/agent", { sessionId: active!.sessionId, jobId, prompt: text, locale, document, conversation, ...(reference && reference.region.page === document.currentPage && step === 0 ? { reference } : {}) },"POST",cancellation.signal);
        const proposal = planSchema.parse(result);
        const inspection = proposal.operations[0];
        if (inspection?.type === "inspect_document") {
          setBusy(fr ? "L’agent recherche et analyse le contenu localement…" : "The agent is finding and inspecting content locally…");
          await workspace.inspect(inspection);
          continue;
        }
        if(proposal.continueDesign){
          setBusy(fr?"L’agent prépare les changements demandés avant la composition…":"The agent is staging requested changes before composition…");
          for (const operation of proposal.operations) {
            if (operation.type !== "edit_elements") { stagedChanges.push(operationLabel(operation, fr)); continue; }
            const elements = [...document.elements || [], ...(document.inspectedPages || []).flatMap(p=>p.elements)];
            for (const change of operation.changes) {
              const before = elements.find(element => element.id === change.id)?.text;
              if (change.text !== undefined && change.text !== before) stagedChanges.push(before ? `« ${before} » → « ${change.text} »` : `+ « ${change.text} »`);
              else if (change.action === "delete" && before) stagedChanges.push(`− « ${before} »`);
            }
          }
          const staged=await workspace.stage(proposal.operations,assetsRef.current);
          await verifyPdf(staged.bytes, staged.info.pageCount, proposal.operations.every(op => op.type === "edit_elements") ? proposal.operations : []);
          stagedMessages.push(proposal.message);continue;
        }
        parsed = proposal;
        break;
      }
      if (!parsed) throw new Error("AGENT_STEP_LIMIT");
      const designIntent=parsed.operations[0];
      if(designIntent?.type==="place_signature"&&(activeDesign||stagedMessages.length))throw new Error("DESIGN_CONFIRM_FIRST");
      if(stagedMessages.length&&!parsed.operations.length)throw new Error("AGENT_STEP_LIMIT");
      if(designIntent?.type==="design_document") {
        const context=workspace.context(targetDocumentId,assetsRef.current);
        if(designIntent.revision!==context.revision) throw new Error("STALE_DOCUMENT");
        const scope=context.scope==="selection" ? "region" : designIntent.scope;
        const progress={analyze:fr?"Analyse du contenu complet…":"Analyzing complete content…",ocr:fr?"Lecture et reconstruction locales de la page…":"Reading and rebuilding the page locally…",compose:fr?"Conception de la composition…":"Designing composition…",verify:fr?"Vérification du PDF et du contenu…":"Verifying PDF and content…",review:fr?"Comparaison de l’aperçu avec le PDF…":"Comparing the preview with the source PDF…",repair:fr?"Correction ciblée de la composition…":"Making a targeted layout correction…",recover:fr?"Préparation d’une mise en page alternative…":"Preparing an alternative layout…"};
        const requestDesign = <T,>(body: unknown) => request<T>("/api/vibepdf/design",body,"POST",cancellation.signal);
        const preview=await prepareDesign({
          bytes:workspace.bytes,info:workspace.info,worker:workerRef.current!,scope,reviewScan,requirements:designIntent.requirements,
          page:context.selection?.page||designIntent.page||targetPage,region:context.selection,
          reference:scope==="region"&&!stagedMessages.length?reference:undefined,
          reviewArea:mayShareVisual&&!workspace.info.signed&&!stagedMessages.length?target:undefined,
          prompt:text,locale,sessionId:active!.sessionId,documentId:targetDocumentId,jobId,previous:activeDesign,signal:cancellation.signal,deadline,
          source:designSource.current,inheritedWarnings:[...(draft.warnings||[]),...workspace.warnings],
          inheritedReconstructed:Boolean(draft.reconstructed||workspace.warnings.length),
          onPrepared:source=>{designSource.current=source;},progress:stage=>setBusy(progress[stage]),
          call:requestDesign,review:requestDesign,
        });
        cancellation.signal.throwIfAborted();
        setDesignPreview(preview.spec);setPage(Math.min(preview.info.pageCount,scope==="document"?targetPage:context.selection?.page||designIntent.page||targetPage));
        parsed={...parsed,message:`${preview.spec.message}${preview.info.pageCount!==draft.info.pageCount ? `\n${draft.info.pageCount} → ${preview.info.pageCount} pages` : ""}${stagedChanges.length?`\n\n${fr?"Changements de contenu":"Content changes"}\n${stagedChanges.join("\n")}`:""}\n\n${preview.reconstructed?(fr?"Texte et éléments de la composition vérifiés ; consultez les réserves de reconstruction ci-dessous.":"Composition text and elements checked; review the reconstruction limitations below."):(fr?"Texte conservé et objets éditables contrôlés.":"Preserved text and editable objects checked.")} ${fr?"Polices Noto intégrées. Structure du document vérifiée.":"Embedded Noto fonts. Document structure verified."}${preview.warnings.length?`\n${preview.warnings.join("\n")}`:""}`};
        setCompareBefore(false);setCandidate({bytes:preview.bytes,info:preview.info,label:preview.spec.message,warnings:preview.warnings,reconstructed:preview.reconstructed,movement:preview.movement}); setModel(preview.model); producedCandidate=true;
      }
      if (active!.trial && active!.expires <= Date.now()) throw new Error("ACCOUNT_REQUIRED");
      if (parsed.operations.some(op => op.type === "edit_elements")) {
        setBusy(fr ? "L’agent prépare l’aperçu des modifications…" : "The agent is preparing the changes preview…");
        const preview = await workspace.preview(parsed.operations, assetsRef.current);
        await verifyPdf(preview.bytes, preview.info.pageCount, parsed.operations.every(op => op.type === "edit_elements") ? parsed.operations : []);
        if (active!.trial && active!.expires <= Date.now()) throw new Error("ACCOUNT_REQUIRED");
        if (workspace.warnings.length) parsed = { ...parsed, message: `${parsed.message}\n\n${[...new Set(workspace.warnings)].join("\n")}` };
        cancellation.signal.throwIfAborted();
        setCompareBefore(false);setCandidate({ ...preview, label: parsed.message,warnings:[...new Set([...(draft.warnings||[]),...workspace.warnings])],reconstructed:Boolean(draft.reconstructed||workspace.warnings.length) });
        producedCandidate=true;
        setPage(parsed.operations.find(op => op.type === "edit_elements")!.page);
      }
      if(parsed.operations.length&&designIntent?.type!=="design_document"&&designIntent?.type!=="place_signature"&&!parsed.operations.some(op=>op.type==="edit_elements")){
        const preview=await workerRef.current!.apply(stagedMessages.length?workspace.bytes:draft.bytes,parsed.operations,undefined,assetsRef.current);await verifyPdf(preview.bytes,preview.info.pageCount,parsed.operations);cancellation.signal.throwIfAborted();setCompareBefore(false);setCandidate({...preview,label:parsed.message,warnings:draft.warnings,reconstructed:draft.reconstructed});setPage(Math.min(targetPage,preview.info.pageCount));
      }
      cancellation.signal.throwIfAborted();
      producedCandidate=true;
      if(stagedMessages.length)parsed={...parsed,message:stagedMessages.join("\n")+"\n\n"+parsed.message};
      setMessages(items => [...items, { role: "user", text }, { role: "agent", text: parsed.message }]);
      if(designIntent?.type!=="design_document") setModel(result!.model); if(parsed.operations.length)setPlan(parsed);else if(!activeDesign)setPlan(null); setPrompt("");
      const requestedSignature = parsed.operations[0];
      if (requestedSignature?.type === "place_signature") prepareSignature(requestedSignature);
    } catch (cause) {
      const code = cancellation.signal.aborted ? (cancellation.signal.reason instanceof Error && cancellation.signal.reason.message==="DESIGN_JOB_EXPIRED" ? "DESIGN_JOB_EXPIRED" : "DESIGN_CANCELLED") : cause instanceof Error ? cause.message : "SERVICE_UNAVAILABLE";
      if (accountGates.includes(code)) setGate(code);
      if (["INVALID_SESSION", "SESSION_LIMIT", "ACCOUNT_REQUIRED"].includes(code)) setSession(null);
      previewError(code); refreshAccess();
    } finally { clearTimeout(expiry);designAbort.current=null; if(jobSession) await request("/api/vibepdf/design/finish",{sessionId:jobSession,jobId,candidate:producedCandidate},"POST",AbortSignal.timeout(3000)).catch(()=>{}); refreshAccess();mutex.current = false; setBusy(""); setActivePlanning(false); }
  }
  function restoreSnapshot(next: number) {
    const snapshot = history[next];
    if (!snapshot || mutex.current || blocked || signing) return;
    designSource.current=undefined;setCompareBefore(false);
    setDesignPreview(undefined);
    setCursor(next); setPage(1); setPlan(null); setCandidate(null);
    // Discard stale proposals and execution context after changing history.
    setMessages([{ role: "system", text: `${fr ? "Historique restauré" : "History restored"} : ${snapshot.label}. ${snapshot.info.pageCount} pages.` }]);
  }
  function cancelPlan() {
    designSource.current=undefined;setCompareBefore(false);
    setDesignPreview(undefined);
    setPlan(null); setCandidate(null);
    setPage(value=>Math.min(value,current?.info.pageCount || 1));
    setMessages(items => [...items, { role: "system", text: fr ? "Plan annulé. Aucune opération de ce plan n’a été appliquée." : "Plan cancelled. None of this plan's operations were applied." }]);
  }
  function closeDocument() {
    if (!current || mutex.current) return;
    if (cursor > 0 && !window.confirm(fr ? "Fermer ce document ? Exportez vos modifications avant de fermer : elles seront supprimées de cette fenêtre." : "Close this document? Export your changes before closing: they will be removed from this window.")) return;
    designSource.current=undefined;setCompareBefore(false);setDesignPreview(undefined);
    if (session) void request("/api/vibepdf/session", { sessionId: session.sessionId }, "DELETE").catch(() => {}).finally(refreshAccess);
    setSession(null);
    assetsRef.current = []; setEditorContext(null); closeSignature(); setHistory([]); setCursor(0); setName(""); setDocumentId("");
    setPage(1); setZoom(0.85); setPlan(null); setMessages([]); setPrompt("");
    setModel("");  setDragging(false); setError("");
    setCandidate(null);   setShareVisual(true); setPrivateSignature(false);
    setGate("");
  }
  async function download() {
    if (!current || mutex.current || plan || signing) return;
    mutex.current=true;setBusy(fr ? "Vérification de l’export…" : "Checking export…");setError("");
    try {
    await verifyPdf(current.bytes,current.info.pageCount);
    const filename = `${name.replace(/\.pdf$/i, "")}-vibepdf.pdf`;
    if (desktop) { await desktop.save(filename, current.bytes); return; }
    const url = URL.createObjectURL(new Blob([new Uint8Array(current.bytes)], { type: "application/pdf" }));
    const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch(cause) {
      const detail = cause instanceof Error ? cause.message : "VERIFICATION_FAILED";
      const gateCode = accountGates.find(code => detail.endsWith(code));
      if (gateCode) setGate(gateCode);
      previewError(gateCode || detail);
    }
    finally {mutex.current=false;setBusy("");}
  }
  const visible = candidate && !compareBefore ? candidate : current;
  const visibleInfo = visible?.info;
  const visiblePage = Math.min(page, visibleInfo?.pageCount || 1);
  const authUrl = `/${locale}/account${gate === "API_KEY_REQUIRED" ? "/onboarding?from=vibepdf" : "?mode=login&from=vibepdf"}`;
  const accountLabel = gate === "API_KEY_REQUIRED" ? (fr ? "Ajouter ma clé gratuite" : "Add my free key") : gate === "SUBSCRIPTION_REQUIRED" ? (fr ? "Voir l’abonnement" : "See the subscription") : (fr ? "Me connecter pour continuer" : "Sign in to continue");
  const accountButton = "mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#171820] p-3 text-xs font-semibold text-white";
  let trialLabel = fr ? `Gratuit · ${access?.freeRemaining ?? 3} demandes restantes aujourd’hui` : `Free · ${access?.freeRemaining ?? 3} requests left today`;
  if (desktop) {
    if (!access) trialLabel = fr ? "Accès invité à vérifier" : "Guest access pending";
    else if (access.trialAvailable && (access.freeRemaining ?? 0) > 0) trialLabel = fr ? "Essai invité partagé · 1 demande" : "Shared guest trial · 1 request";
    else trialLabel = fr ? "Essai invité indisponible" : "Guest trial unavailable";
  }
  const suggest = (value: string) => setPrompt(value);
  return <main className={`min-h-screen bg-[#f5f3ef] text-[#171820] ${fileBridge ? "lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden" : ""}`}>
    {scanReview && <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onKeyDown={event=>{if(event.key==="Escape")resolveScan.current?.(null);}}>
      <section role="dialog" aria-modal="true" aria-label={fr ? "Vérifier le scan" : "Review scan"} className="flex max-h-[92vh] w-full max-w-5xl flex-col gap-3 overflow-auto rounded-xl bg-white p-5">
        <h2 className="text-lg font-bold">{fr ? "Vérifier le scan" : "Review scan"} · {scanReview.page}</h2>
        <p className="text-sm">{fr ? "Relisez les chiffres et les mots incertains par rapport à l'image. Les fragments non reconnus restent des images." : "Check numbers and uncertain words against the image. Unrecognized fragments remain images."}</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="relative self-start">
            {/* The scan preview is an in-memory image. Do not route it through Next image optimization. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt={fr ? "Page source" : "Source page"} src={scanReview.image} className="block w-full" />
            {scanReview.words[scanIndex] && <span className="pointer-events-none absolute border-2 border-violet-700 bg-violet-500/15" style={{ left: `${scanReview.words[scanIndex].x*100}%`, top: `${scanReview.words[scanIndex].y*100}%`, width: `${scanReview.words[scanIndex].width*100}%`, height: `${scanReview.words[scanIndex].height*100}%` }} />}
          </div>
          <div className="max-h-[50vh] space-y-2 overflow-auto">
            {scanReview.words.map((word,index)=><div key={index} className="flex gap-2">
              <input autoFocus={index===0} maxLength={400} aria-label={fr ? `Mot ${index+1}` : `Word ${index+1}`} className={`${button} min-w-0 flex-1`} disabled={scanEdits[index]===null} value={scanEdits[index]??word.text} onFocus={()=>setScanIndex(index)} onChange={event=>setScanEdits(items=>items.map((value,at)=>at===index?event.target.value:value))} />
              <button type="button" className={button} onClick={()=>{setScanIndex(index);setScanEdits(items=>items.map((value,at)=>at===index?value===null?word.text:null:value));}}>{scanEdits[index]===null?(fr?"Rétablir le texte":"Restore text"):(fr?"Garder en image":"Keep as image")}</button>
            </div>)}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={()=>resolveScan.current?.(null)}>{fr?"Annuler":"Cancel"}</button>
          <button type="button" className={button} onClick={()=>resolveScan.current?.("keep-page")}>{fr?"Garder la page en image":"Keep page as an image"}</button>
          <button type="button" className={button} disabled={scanEdits.some(word=>word!==null&&!word.trim())} onClick={()=>resolveScan.current?.(scanEdits.map(word=>word?.trim()??null))}>{fr?"Valider la lecture":"Approve reading"}</button>
        </div>
      </section>
    </div>}

    {signing && !placement && !blocked && <SignatureDialog fr={fr} saved={signature} draft={signatureDraft} onUse={useSignature} onCancel={cancelSignature} />}
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-black/10 bg-[#fbfaf8] px-5 py-4 lg:px-8">
      <div className="flex items-center gap-4">{!desktop && <Link href={`/${locale}/labs`} aria-label={fr ? "Retour aux Labs" : "Back to Labs"} className="text-black/50 hover:text-[#6457db]"><ArrowLeft size={19} /></Link>}<div className="grid h-10 w-10 place-items-center rounded-xl bg-[#6457db] text-white"><FileText size={22} /></div><div><h1 className="font-display text-xl font-bold tracking-tight">{productName} <span className="ml-1 rounded-md bg-[#ece8fc] px-1.5 py-0.5 align-middle text-[9px] tracking-widest text-[#6457db]">BÊTA</span></h1><p className="text-[11px] text-black/45">{desktop ? (fr ? "Agent de fichiers Windows" : "Windows file agent") : (fr ? "Votre agent documentaire · kayaXlabs" : "Your document agent · kayaXlabs")}</p></div></div>
      <div className="flex flex-wrap items-center gap-2">{!desktop && <><span className="mr-2 hidden text-xs text-black/50 sm:inline">{access?.localMode ? fr ? "Clé locale · Sans limite d’essai" : "Local key · No trial limit" : session?.trial ? fr ? "Session d’essai" : "Trial session" : access?.keyConnected ? fr ? "Clé personnelle" : "Personal key" : fr ? "Gratuit sans compte" : "Free without account"}</span><Link href={`/${locale}/labs/vibepdf/privacy`} className="mr-2 text-xs text-black/50 underline">{fr ? "Confidentialité" : "Privacy"}</Link></>}<button className={button} onClick={() => fileInput.current?.click()} disabled={!workerReady || !!busy || signing}><Upload size={14} />{fr ? "Ouvrir" : "Open"}</button>{current && <button className={button} onClick={closeDocument} disabled={!!busy || signing}><X size={14} />{fr ? "Fermer le document" : "Close document"}</button>}<button className={`${button} !border-[#171820] !bg-[#171820] !text-white`} onClick={()=>void download()} disabled={!current || !!busy || signing || !!plan}><Download size={14} />{fr ? "Exporter" : "Export"}</button></div>
      {desktop?.account && <button type="button" onClick={() => void desktop.account?.("").catch(() => previewError("SERVICE_UNAVAILABLE"))}
        className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-black/75 hover:border-[#6457db] hover:text-[#6457db]">{fr ? "Compte" : "Account"}</button>}
      {fileBridge && <AnythingPdfGuide fr={fr} bridge={fileBridge} disabled={!!busy || signing || !!plan || !!filePlan}
        onUsePrompt={chatEnabled && !blocked ? text => {
          setPrompt(text);
          requestAnimationFrame(() => chatInput.current?.focus());
        } : undefined} />}
    </header>
    <input ref={fileInput} type="file" accept="application/pdf,.pdf" aria-label={fr ? "Ouvrir un PDF" : "Open a PDF"} className="hidden" disabled={!workerReady || !!busy || signing} onChange={event => { void openFile(event.target.files?.[0]); event.target.value = ""; }} />
    <input ref={mergeInput} type="file" accept="application/pdf,.pdf" aria-label={fr ? "Fusionner un PDF" : "Merge a PDF"} className="hidden" onChange={event => { void merge(event.target.files?.[0]); event.target.value = ""; }} />
    <div className={`grid lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_430px] ${fileBridge ? "lg:min-h-0 lg:flex-1" : "min-h-[calc(100vh-81px)]"}`}>
      <section className={`flex min-w-0 flex-col ${fileBridge ? "lg:min-h-0" : ""}`} aria-label={fr ? "Document PDF" : "PDF document"}>
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-black/[0.07] px-5 py-3">
          <p className="max-w-[240px] truncate text-xs font-medium text-black/60">{name || (fr ? "Aucun document ouvert" : "No document open")}</p>
          <div className="flex flex-wrap gap-2"><button className={button} aria-label={fr ? "Annuler" : "Undo"} disabled={!current || cursor === 0 || !!busy || blocked || signing} onClick={() => restoreSnapshot(cursor - 1)}><Undo2 size={15} /></button><button className={button} aria-label={fr ? "Rétablir" : "Redo"} disabled={cursor >= history.length - 1 || !!busy || blocked || signing} onClick={() => restoreSnapshot(cursor + 1)}><Redo2 size={15} /></button><details className="relative"><summary className={`${button} cursor-pointer`}>{fr ? "Actions manuelles" : "Manual actions"}</summary><div className="absolute right-0 z-20 mt-2 flex gap-2 rounded-xl bg-white p-3 shadow-lg"><button className={button} disabled={!current || !!busy || !!plan || blocked || signing} onClick={() => setPlan({ message: fr ? "Tourner la page visible de 90°." : "Rotate the visible page by 90°.", operations: [{ type: "rotate_pages", pages: [page], degrees: 90 }] })}><RotateCw size={14} />90°</button><button className={button} disabled={!current || !!busy || !!plan || blocked || signing} onClick={() => void startSigning()}><PenLine size={14} />{fr ? "Signer" : "Sign"}</button><button className={button} disabled={!current || !!busy || !!plan || blocked || signing} onClick={() => mergeInput.current?.click()}><FilePlus2 size={14} />{fr ? "Fusionner" : "Merge"}</button></div></details></div>
        </div>
        {current && signature && placement && <SignatureControls fr={fr} signature={signature} placement={placement} pages={current.info.pages} signed={current.info.signed} disabled={!!busy || blocked} onChange={changePlacement} onRedraw={redrawSignature} onCancel={cancelSignature} onConfirm={() => { void apply([placement]).then(success => { if (success) closeSignature(); }); }} />}
        {!current ? <div className="flex flex-1 items-center justify-center px-5 py-16 lg:py-28"><div className="w-full max-w-xl text-center"><p className="mb-5 text-[10px] font-bold uppercase tracking-[0.25em] text-[#6457db]">{fr ? "Moins de clics. Plus de possibilités." : "Fewer clicks. More possibilities."}</p><h2 className="font-display text-5xl leading-[1.04] tracking-[-0.065em] sm:text-6xl">{fr ? <>Vos PDF.<br />À votre demande.</> : <>Your PDFs.<br />Your instructions.</>}</h2><p className="mx-auto mt-5 max-w-sm text-sm leading-6 text-black/50">{!chatEnabled ? (fr ? "Ouvrez un PDF pour modifier ses pages, reconnaître du texte ou ajouter une signature." : "Open a PDF to edit pages, recognize text or add a signature.") : fr ? "Ouvrez un document et dites ce que vous voulez changer. L’agent prépare les opérations, vous gardez le contrôle." : "Open a document and say what you want to change. The agent prepares the operations; you stay in control."}</p>
          <button disabled={(!fileBridge && !workerReady) || !!busy || signing} onClick={() => fileBridge ? void attachFiles("files") : fileInput.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); const files = Array.from(event.dataTransfer.files); if (fileBridge && (files.length !== 1 || fileExtension(files[0].name) !== "pdf")) void attachFiles(files); else if (workerReady) void openFile(files[0]); }} className={`mt-9 flex min-h-44 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 transition ${dragging ? "border-[#6457db] bg-[#ece8fc]" : "border-[#6457db]/25 bg-white/60 hover:border-[#6457db]"}`}><span className="mb-4 rounded-xl bg-[#ece8fc] p-3 text-[#6457db]"><Upload size={24} /></span><span className="text-sm font-semibold">{fileBridge ? fr ? "Choisir ou déposer des fichiers" : "Choose or drop files" : fr ? "Choisir un PDF ou le déposer ici" : "Choose a PDF or drop it here"}</span><span className="mt-2 text-xs text-black/40">{fileBridge ? fr ? "PDF, images, Office, audio et vidéo" : "PDF, images, Office, audio and video" : `PDF · 30 ${fr ? "Mo" : "MB"} · 500 pages max.`}</span></button><p className="mt-5 flex items-center justify-center gap-2 text-[11px] text-black/45"><ShieldCheck size={14} />{fr ? "Fichier et modifications conservés dans cet onglet." : "Your file and edits stay in this tab."}</p></div></div> : <>
          <div className="flex items-center justify-center gap-3 border-b border-black/[0.06] px-4 py-3 text-xs"><button className={button} aria-label={fr ? "Page précédente" : "Previous page"} disabled={visiblePage <= 1 || signing || !!busy} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={14} /></button><label className="flex items-center gap-2">Page <input aria-label={fr ? "Numéro de page" : "Page number"} type="number" disabled={signing || !!busy} min={1} max={visibleInfo!.pageCount} value={visiblePage} onChange={event => setPage(Math.min(visibleInfo!.pageCount, Math.max(1, Math.trunc(event.target.valueAsNumber) || 1)))} className="w-14 rounded-lg border border-black/10 bg-white px-2 py-2 text-center" /> / {visibleInfo!.pageCount}</label><button className={button} aria-label={fr ? "Page suivante" : "Next page"} disabled={visiblePage >= visibleInfo!.pageCount || signing || !!busy} onClick={() => setPage(visiblePage + 1)}><ChevronRight size={14} /></button><select aria-label="Zoom" value={zoom} onChange={event => setZoom(Number(event.target.value))} className="ml-2 rounded-lg border border-black/10 bg-white p-2"><option value={0.5}>50 %</option><option value={0.85}>85 %</option><option value={1}>100 %</option><option value={1.3}>130 %</option></select></div>
          <div className="max-h-[75vh] min-h-[420px] flex-1 overflow-auto bg-[#eae8e4] p-5 sm:p-9 lg:max-h-[calc(100vh-225px)]"><PdfCanvas bytes={visible!.bytes} page={visiblePage} zoom={zoom} onError={previewError} signature={signature} placement={placement} dimensions={visibleInfo!.pages[visiblePage - 1]} onPlacementChange={changePlacement} disabled={!!busy || blocked || !!plan} fr={fr} editor={!compareBefore && !signing && (!candidate || designPreview) ? <ElementEditor key={candidate ? "draft" : "document"} previewOnly={!!candidate} bytes={visible!.bytes} page={visiblePage} dimensions={visibleInfo!.pages[visiblePage-1]} workerRef={workerRef} fr={fr} disabled={!!busy || blocked || !!plan && !designPreview || compareBefore} assets={assetsRef} onSelect={() => chatInput.current?.focus({ preventScroll: true })} onContext={setEditorContext} onPrepare={prepareElements} onReconstruct={reconstruct} onPrivateAsset={() => { setPrivateSignature(true); setShareVisual(false); }} onError={previewError} /> : undefined} /></div><div className="flex flex-wrap justify-between gap-2 border-t border-black/10 px-5 py-3 text-[10px] text-black/45"><span>{fr ? "Original préservé" : "Original preserved"} · {cursor} {fr ? "étape(s) dans l’historique" : "history step(s)"}</span>{candidate && <button type="button" className="font-semibold text-[#6457db] underline" onClick={()=>{setCompareBefore(value=>!value);setPage(p=>Math.min(p,(compareBefore?candidate:current).info.pageCount));}}>{compareBefore ? (fr ? "Voir la proposition" : "View proposal") : (fr ? "Voir avant modification" : "View before changes")}</button>}<span>{(current.bytes.length / 1024 / 1024).toFixed(2)} {fr ? "Mo" : "MB"}</span></div>
        </>}
      </section>
      <aside className="flex min-h-0 min-w-0 flex-col border-t border-black/10 bg-[#fbfaf8] lg:border-l lg:border-t-0" aria-label={fr ? `Agent ${productName}` : `${productName} agent`}>
        <div className="flex items-center gap-3 border-b border-black/[0.07] px-6 py-5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#ece8fc] text-[#6457db]"><Sparkles size={19} /></span><div><h2 className="text-sm font-semibold">{chatEnabled ? (fr ? "Votre agent PDF" : "Your PDF agent") : (fr ? "Modifications" : "Edits")}</h2><p className="mt-0.5 text-[10px] text-black/45">{chatEnabled && (model || (fr ? "Vous demandez. Il prépare. Vous validez." : "You ask. It prepares. You approve."))}</p></div></div>
        <div className={`flex-1 space-y-5 overflow-y-auto px-5 py-6 ${fileBridge ? "lg:min-h-0" : "lg:max-h-[calc(100vh-365px)] lg:min-h-[300px]"}`} aria-live="polite">
          {chatEnabled && !messages.length && !fileResults.length && <><p className="text-sm leading-6 text-black/65">
            {fileBridge && !current
              ? fr ? "Joignez vos fichiers ou ouvrez un PDF, puis décrivez le résultat souhaité." : "Attach files or open a PDF, then describe the result you want."
              : fr ? "Dites ce que vous voulez changer. Sélectionnez une zone du PDF pour préciser la cible." : "Describe your change. Select an area of the PDF to narrow the target."}
          </p><div className="grid gap-2">{(fileBridge && !current
            ? fr ? ["Réunis ces images dans un PDF de moins de 500 Ko", "Convertis cette vidéo en MP4", "Récupère les tableaux de ce PDF dans Excel"]
              : ["Combine these images into a PDF under 500 KB", "Convert this video to MP4", "Extract the tables from this PDF to Excel"]
            : fr ? ["Transforme ce document en composition illustrée avec du texte et des dessins vectoriels", "Supprime mon numéro de SIRET, en conservant le reste du document", "Numérote toutes les pages"]
              : ["Turn this document into an illustrated composition with text and vector drawings", "Remove my business registration number and preserve the rest of the document", "Number all pages"]).map(value => <button key={value} disabled={(!current && !fileBridge) || !!busy || (!!plan && !designPreview) || blocked || signing} onClick={() => suggest(value)} className="flex items-center justify-between gap-4 rounded-xl border border-black/[0.07] bg-white p-3 text-left text-xs leading-5 text-black/60 transition hover:border-[#6457db]/40 disabled:opacity-50">{value}<ArrowRight size={14} className="shrink-0 text-[#6457db]" /></button>)}</div></>}
          {messages.map((entry, index) => <div key={index} className={`whitespace-pre-wrap rounded-2xl p-4 text-sm leading-6 ${entry.role === "user" ? "ml-5 bg-[#ece8fc] text-[#302865]" : entry.role === "system" ? "border border-emerald-200 bg-emerald-50 text-xs text-emerald-900" : "bg-white text-black/70"}`}><p className="mb-1 text-[9px] font-bold uppercase tracking-widest opacity-50">{entry.role === "user" ? fr ? "Vous" : "You" : entry.role === "system" ? fr ? "Vérification locale" : "Local verification" : productName}</p>{entry.text}</div>)}
          {plan && <div className="rounded-2xl border border-[#6457db]/25 bg-white p-4"><p className="text-xs font-semibold text-[#6457db]">{fr ? "Modifications à valider" : "Changes to approve"}</p><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-black/60">{plan.message}</p>{current?.info.signed && <p className="mt-3 text-xs text-amber-800">{fr ? "Ce PDF contient un champ de signature. Toute modification peut invalider une signature existante." : "This PDF has a signature field. Editing may invalidate an existing signature."}</p>}{!!candidate?.movement?.length && <details className="mt-3 text-xs">
            <summary className="cursor-pointer font-semibold">{fr ? "Emplacement des éléments" : "Content locations"}</summary>
            <ul className="mt-2 max-h-48 space-y-2 overflow-auto">{candidate.movement.map(item=><li key={item.id} className="flex items-center gap-2">
              <span className="flex-1">{item.label}</span>
              <button className={button} type="button" onClick={()=>{setCompareBefore(true);setPage(Math.min(item.from,current?.info.pageCount||1));}} aria-label={`${fr?"Page d’origine":"Original page"} ${item.from} · ${item.label}`}>{item.from}</button>
              <span aria-hidden="true">→</span>
              <button className={button} type="button" onClick={()=>{setCompareBefore(false);setPage(item.to);}} aria-label={`${fr?"Page proposée":"Proposed page"} ${item.to} · ${item.label}`}>{item.to}</button>
            </li>)}</ul>
          </details>}<ol className="my-4 space-y-3">{plan.operations.map((op, index) => <li key={index} className="flex gap-2 text-xs leading-5"><span className="text-[#6457db]">{index + 1}.</span>{operationLabel(op, fr)}</li>)}</ol><div className="flex gap-2"><button className={`${button} !bg-[#6457db] !text-white`} disabled={!!busy || blocked} onClick={() => void apply(plan.operations)}><Check size={14} />{fr ? "Appliquer" : "Apply"}</button><button className={button} disabled={!!busy || signing} onClick={cancelPlan}><X size={14} />{fr ? "Annuler le plan" : "Cancel plan"}</button></div></div>}
          {fileResults.map(result => <FileOutput key={result.jobId} fr={fr} busy={!!busy || !!filePlan} result={result}
            preview={file => void previewArtifact(file)} exportFiles={() => void exportFiles(result.jobId)}
            retry={() => retryFiles(result.jobId)} />)}
          {filePlan && <FileApproval key={filePlan.job.jobId} fr={fr} plan={filePlan} busy={!!busy}
            execute={job => void runFiles(job, filePlan.retry)} dismiss={() => setFilePlan(null)} />}
          {filePreview && <FilePreview key={filePreview.file.id} fr={fr} {...filePreview} close={() => setFilePreview(null)} />}
          <div ref={latestMessages} />
        </div>
        <div className={`border-t border-black/[0.07] px-5 pb-5 pt-4 ${fileBridge ? "lg:max-h-[56dvh] lg:shrink-0 lg:overflow-y-auto" : ""}`}>
          {busy && <p role="status" className="mb-3 flex items-center gap-2 text-xs text-[#6457db]"><Loader2 size={14} className="animate-spin" />{busy}
            {fileProgress && ("module" in fileProgress
              ? <span>{fr ? "Téléchargement" : "Download"} · {Math.round(fileProgress.percent * 100)} %</span>
              : <span>{fileProgress.step}/{fileProgress.steps} · {fileProgress.file}/{fileProgress.files}</span>)}
            {(activeFileJob || activePlanning) && <button type="button" onClick={() => {
              if (activeFileJob) void fileBridge?.invoke("cancel");
              else designAbort.current?.abort();
            }} className="ml-auto underline">{fr ? "Annuler la demande" : "Cancel request"}</button>}</p>}
          {error && <p role="alert" className="mb-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">{error}</p>}
          {fileBridge && <>
            <FileAttachments fr={fr} busy={!!busy || !!plan || !!filePlan || signing} files={attachments}
              attach={mode => void attachFiles(mode)} drop={files => void attachFiles(files)}
              remove={id => { if (!mutex.current) setAttachments(files => files.filter(file => file.id !== id)); }} />
            <ManualFileTools fr={fr} busy={!!busy || !!plan || !!filePlan || signing}
              sources={attachments.length ? attachments : current ? [{ id: "$all", name }] : latestOutputs}
              prepare={step => void prepareManualFileTool(step)} />
          </>}
          {chatEnabled && <>
          {gate && (desktop?.account
            ? <button type="button" className={accountButton} onClick={() => void desktop.account?.(gate).catch(() => previewError("SERVICE_UNAVAILABLE"))}>{accountLabel}<ArrowRight size={14} /></button>
            : <a href={authUrl} target="_blank" rel="noopener noreferrer" className={accountButton}>{accountLabel}<ArrowRight size={14} /></a>)}
          {gate && <p className="mb-3 text-[10px] leading-4 text-black/45">{desktop ? (fr ? "Revenez dans cette fenêtre pour retrouver votre PDF." : "Return to this window to keep editing your PDF.") : (fr ? "Le parcours s’ouvre dans un autre onglet. Revenez ici pour garder votre PDF." : "Setup opens in another tab. Return here to keep your PDF.")}</p>}
          {current&&<p data-testid="agent-target" className="mb-2 text-[10px] text-[#6457db]">{fr ? "Cible" : "Target"} : page {plan?.operations.find(op=>op.type==="edit_elements")?.page || page} · {editorContext?.scoped ? `${editorContext.elements.length} ${fr ? "élément(s) sélectionné(s)" : "selected element(s)"}` : fr ? "lecture automatique · recherche locale par l’agent" : "automatic reading · local agent search"}</p>}
          <form onSubmit={send} className="rounded-2xl border border-black/15 bg-white p-3 focus-within:border-[#6457db]">
            <textarea ref={chatInput} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} aria-label={fr ? `Votre demande à ${productName}` : `Your request to ${productName}`} value={prompt} maxLength={4000} onChange={event => setPrompt(event.target.value)} placeholder={fr ? "Que souhaitez-vous faire ?" : "What would you like to do?"} disabled={(!current && !fileBridge) || !!busy || !!filePlan || (!!plan && !designPreview) || blocked || signing} className="min-h-20 w-full resize-y bg-transparent text-sm leading-6 outline-none placeholder:text-black/35 disabled:opacity-50" />
            <div className="flex items-center justify-between gap-2"><span className="text-[9px] text-black/40">{fr ? "Entrée pour envoyer · Maj+Entrée pour une nouvelle ligne" : "Enter to send · Shift+Enter for a new line"}</span><button type="submit" aria-label={fr ? "Envoyer la demande" : "Send request"} disabled={(!current && !fileBridge) || !prompt.trim() || !!busy || !!filePlan || (!!plan && !designPreview) || blocked || signing} className="rounded-xl bg-[#6457db] p-2.5 text-white transition hover:bg-[#5243cd] disabled:opacity-30"><Send size={16} /></button></div>
          </form>
          <p className="mt-3 flex items-center justify-between gap-2 text-[10px] font-medium text-[#6457db]"><span>{access?.localMode ? fr ? "Mode local · Sans limite d’essai" : "Local mode · No trial limit" : session?.personal ? (fr ? "Session avec clé personnelle" : "Personal-key session") : access?.keyConnected ? (fr ? "Clé personnelle" : "Personal key") : trialLabel}</span>{session && (!expired || session.personal) && <button type="button" disabled={!!busy || signing} className="underline" onClick={async () => { try { await request("/api/vibepdf/session", { sessionId: session.sessionId }, "DELETE"); setSession(null); setGate(""); refreshAccess(); } catch { previewError("SERVICE_UNAVAILABLE"); } }}>{session.personal && !access?.keyConnected ? (fr ? "Utiliser l’accès gratuit" : "Use free access") : (fr ? "Terminer" : "End")}</button>}</p>
          <label className="mt-3 flex gap-2 text-[10px] leading-4 text-black/50"><input type="checkbox" checked={shareVisual && !privateSignature && !current?.info.signed} disabled={!!busy || privateSignature || signing || !!current?.info.signed} onChange={e=>setShareVisual(e.target.checked)} />{privateSignature || current?.info.signed ? (fr ? "Capture désactivée pour cette image privée ou ce PDF signé." : "Screenshots disabled for this private image or signed PDF.") : (fr ? "Joindre une capture de la zone sélectionnée (ou page visible) et de son aperçu à Gemini." : "Attach screenshots of the selected region (or visible page) and its preview to Gemini.")}</label>
          </>}
        </div>
      </aside>
    </div>
  </main>;
}
