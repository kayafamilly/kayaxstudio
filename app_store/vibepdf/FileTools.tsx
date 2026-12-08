"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Download, FilePlus2, FolderOpen, X } from "lucide-react";
import { accepts, fileExtension, operations, validatePlan, type FileParameters, type FileStep } from "../../desktop/engine/anythingpdf/operations.mjs";

export type WorkspaceFile = {
  id: string;
  attachmentId?: string;
  name: string;
  bytes: number;
  warnings?: string[];
  details?: { duration?: number; width?: number; height?: number; pages?: number; rows?: number; columns?: number; table?: string[][] };
};
export type WorkspaceResult = {
  jobId: string;
  outputs: WorkspaceFile[];
  failures: { id: string; name: string; code: string; step: number }[];
  canRetry: boolean;
};
export type WorkspaceProgress = { jobId: string; step: number; steps: number; file: number; files: number }
  | { module: string; percent: number; bytes: number };
export type FileBridge = {
  invoke(action: "guide-status"): Promise<boolean>;
  invoke(action: "guide-complete"): Promise<void>;
  invoke(action: "choose", value: "files" | "directory"): Promise<WorkspaceFile[]>;
  invoke(action: "import-pdf", value: { name: string; bytes: Uint8Array }): Promise<WorkspaceFile>;
  invoke(action: "run" | "retry", value: RunRequest): Promise<WorkspaceResult>;
  invoke(action: "export", value: string): Promise<boolean>;
  invoke(action: "preview", value: string): Promise<Uint8Array>;
  invoke(action: "cancel"): Promise<void>;
  drop(files: File[]): Promise<WorkspaceFile[]>;
  progress(listener: (progress: WorkspaceProgress) => void): () => void;
};
export type RunRequest = { jobId: string; selected: string[]; previous: string[]; steps: FileStep[]; secret?: { password: string } };

const translations: Record<string, [string, string]> = {
  FILE_MODULE_MISSING: ["Le moteur local nécessaire est indisponible.", "The required local engine is unavailable."],
  FILE_MODULE_DOWNLOAD: ["Le téléchargement du moteur a été interrompu. Vous pouvez relancer la demande.", "The engine download was interrupted. You can run the request again."],
  FILE_MODULE_INVALID: ["Le moteur téléchargé a échoué à la vérification.", "The downloaded engine failed verification."],
  FILE_MODULE_BUSY: ["Windows utilise encore le moteur local. Réessayez dans quelques secondes.", "Windows is still using the local engine. Try again in a few seconds."],
  FILE_UNSUPPORTED: ["Le format ne convient pas à cette opération.", "The format cannot be used for this operation."],
  FILE_SVG_EXTERNAL_RESOURCE: ["Intégrez les images dans le SVG pour obtenir un rendu local.", "Embed images in the SVG to render it locally."],
  FILE_PLAN_INVALID: ["Vérifiez les paramètres de la demande.", "Check the request settings."],
  FILE_INPUT_MISSING: ["Ajoutez les fichiers nécessaires à la demande.", "Add the files needed for this request."],
  FILE_INPUT_CHANGED: ["Le fichier a changé depuis sa sélection. Ajoutez-le à nouveau.", "The file changed after selection. Attach it again."],
  FILE_DEPENDENCY_FAILED: ["Un fichier requis pour cette étape a échoué au traitement.", "An input required by this step failed processing."],
  FILE_BATCH_LIMIT: ["Sélectionnez jusqu’à 500 fichiers à la fois.", "Select up to 500 files at a time."],
  FILE_IMAGE_TOO_LARGE: ["L’image dépasse la limite de pixels du moteur.", "The image exceeds the engine’s pixel limit."],
  FILE_TIME_OUTSIDE: ["Le minutage dépasse la durée du fichier.", "The timestamp exceeds the file’s duration."],
  FILE_TOOL_TIMEOUT: ["Le traitement a dépassé le délai prévu.", "The operation reached its time limit."],
  FILE_TARGET_EXCEEDED: ["Le résultat dépasse la taille demandée. La taille obtenue est affichée ci-dessus.", "The result exceeds the requested size. The actual size is shown above."],
  FILE_TARGET_IMPOSSIBLE: ["La durée et les pistes exigent une taille minimale supérieure.", "The duration and tracks require a larger minimum size."],
  FILE_PDF_REPAIR_FAILED: ["La structure du PDF est trop endommagée pour être récupérée.", "The PDF structure is too damaged to recover."],
  FILE_REPAIR_REVIEW: ["Vérifiez le contenu récupéré dans l’aperçu.", "Check the recovered content in the preview."],
  FILE_PAGE_OUTSIDE: ["Vérifiez les numéros de page demandés.", "Check the requested page numbers."],
  FILE_PASSWORD_REQUIRED: ["Le PDF exige un mot de passe valide.", "The PDF requires a valid password."],
  FILE_SIGNED_PDF: ["Cette transformation invaliderait une signature numérique.", "This transformation would invalidate a digital signature."],
  FILE_CANCELLED: ["Demande annulée.", "Request cancelled."],
  FILE_NO_TRACK: ["La piste demandée est absente.", "The requested track is missing."],
  FILE_NO_IMAGES: ["Aucune image incorporée sur les pages demandées.", "The requested pages contain no embedded images."],
  FILE_COMPARE_NEEDS_TWO: ["Sélectionnez deux PDF à comparer.", "Select two PDFs to compare."],
  FILE_COMPARE_PREVIEW_LIMIT: ["Le rapport couvre toutes les pages. Les 12 premières différences visuelles ont un aperçu.", "The report covers every page. The first 12 visual differences have a preview."],
  FILE_CERTIFICATE_REQUIRED: ["Sélectionnez un certificat PKCS#12.", "Select a PKCS#12 certificate."],
  FILE_CERTIFICATE_INVALID: ["Vérifiez le certificat et son mot de passe.", "Check the certificate and its password."],
  FILE_CERTIFICATE_UNTRUSTED: ["Signature vérifiée. L’autorité du certificat n’a pas été reconnue localement.", "Signature verified. The certificate authority was not recognized locally."],
  FILE_SIGNATURE_INVALID: ["Une signature ne correspond plus au contenu du fichier.", "A signature no longer matches the file content."],
  FILE_NO_SIGNATURE: ["Le fichier ne contient aucune signature numérique.", "The file contains no digital signatures."],
  FILE_FACTURX_INPUTS: ["Joignez une facture PDF et son fichier XML Factur-X.", "Attach a PDF invoice and its Factur-X XML file."],
  FILE_FACTURX_INVALID: ["Le fichier XML ne passe pas la validation Factur-X.", "The XML failed Factur-X validation."],
  FILE_FACTURX_METADATA: ["Les métadonnées du PDF ne correspondent pas à la facture Factur-X intégrée.", "The PDF metadata does not match the embedded Factur-X invoice."],
  FILE_FACTURX_ALREADY_EMBEDDED: ["Ce PDF contient déjà des données de facture. Vous pouvez demander de les valider.", "This PDF already contains invoice data. You can ask to validate it."],
  FILE_FACTURX_ATTACHMENTS: ["Les pièces jointes de la facture ne peuvent pas être transférées sans perte.", "The invoice attachments could not be transferred without losing data."],
  FILE_FACTURX_PDFA_REQUIRED: ["La facture doit être en PDF/A-3 valide. Si vous avez le document Office d’origine, exportez-le en PDF/A-3 depuis le chat.", "Use a valid PDF/A-3 invoice. If you have the original Office document, export it as PDF/A-3 from the chat."],
  FILE_CROP_OUTSIDE: ["Le recadrage dépasse le bord de l’image.", "The crop extends beyond the image."],
  FILE_NO_TEXT: ["Aucun texte exploitable n’a été détecté.", "No usable text was detected."],
  FILE_NO_TABLES: ["Aucun tableau exploitable n’a été détecté.", "No usable tables were detected."],
  FILE_OCR_REVIEW: ["Certains mots reconnus demandent une relecture.", "Some recognized words need review."],
  FILE_INVOICE_REVIEW: ["Vérifiez les lignes signalées dans la colonne Contrôle.", "Check the flagged rows in the Review column."],
  FILE_SUBJECT_NOT_FOUND: ["Le modèle ne trouve pas de sujet assez net à détourer.", "The model could not find a clear subject."],
  FILE_ONE_FACE_REQUIRED: ["Une seule personne doit être clairement visible sur la photo.", "Exactly one person must be clearly visible in the photo."],
  FILE_PORTRAIT_MARGIN: ["Choisissez un portrait plus large pour conserver la tête et les épaules.", "Choose a wider portrait that includes the head and shoulders."],
  FILE_PHOTO_TEMPLATE: ["Planche de cadrage. Vérifiez les conditions officielles avant de l’utiliser pour une démarche.", "Framing sheet. Check the official requirements before using it in an application."],
  FILE_VERIFY_FAILED: ["Le moteur a produit un fichier qui a échoué à la vérification.", "The generated file failed verification."],
  FILE_PREVIEW_TOO_LARGE: ["Ce fichier est trop volumineux pour cet aperçu. Vous pouvez l’exporter.", "This file is too large for preview. You can export it."],
  FILE_ONE_SHEET: ["Seule la feuille sélectionnée est exportée.", "Only the selected sheet was exported."],
  FILE_FORMULA_VALUES: ["Les formules sont exportées sous forme de valeurs enregistrées.", "Formulas were exported as cached values."],
  FILE_HEADERS_NORMALIZED: ["Les en-têtes vides ou en double ont été renommés.", "Blank or duplicate headers were renamed."],
  FILE_FIRST_FRAME: ["La sortie contient uniquement la première image de la source.", "The output contains only the first image from the source file."],
  FILE_PHOTO_LOW_RESOLUTION: ["La photo recadrée offre moins de 200 ppp à la taille d’impression demandée.", "The cropped photo has less than 200 dpi at the requested print size."],
  FILE_LAYOUT_APPROXIMATE: ["Certains détails de mise en page peuvent différer de l’original.", "Some layout details may differ from the original."],
  FILE_TRANSLATION_REVIEW: ["Des passages sont restés dans la langue d’origine pour préserver leurs chiffres. Vérifiez-les avant diffusion.", "Some passages remain in the source language to preserve their numbers. Review them before sharing."],
  FILE_NO_DOCUMENT_BORDER: ["Bord du document incertain. Seul le contraste a été amélioré.", "The document border was unclear. Contrast was enhanced."],
  FILE_GIF_TRIMMED: ["Le GIF contient les 15 premières secondes de l’extrait.", "The GIF includes the first 15 seconds of the clip."],
};

export function fileError(error: unknown, fr: boolean) {
  const code = error instanceof Error ? error.message.match(/[A-Z][A-Z_]{3,}$/)?.[0] : String(error);
  return (code && translations[code]?.[fr ? 0 : 1]) || (fr ? "Le traitement du fichier a échoué." : "The file operation failed.");
}

const button = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-xs font-medium hover:border-[#6457db] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6457db] disabled:opacity-40";
const control = "w-full rounded-md border border-black/20 bg-white px-2 py-1.5 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6457db]";

export function FileAttachments({ fr, busy, files, attach, drop, remove }: {
  fr: boolean; busy: boolean; files: WorkspaceFile[];
  attach: (mode: "files" | "directory") => void;
  drop: (files: File[]) => void;
  remove: (id: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return <section aria-label={fr ? "Pièces jointes" : "Attachments"} className={`mb-3 rounded-xl border p-2 ${dragging ? "border-[#6457db] bg-[#ece8fc]" : "border-dashed border-black/20"}`}
    onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
    onDragLeave={() => setDragging(false)}
    onDrop={event => { event.preventDefault(); setDragging(false); if (!busy) drop(Array.from(event.dataTransfer.files)); }}>
    <div className="flex flex-wrap gap-2">
      <button className={button} type="button" disabled={busy} onClick={() => attach("files")}><FilePlus2 size={14} />{fr ? "Joindre des fichiers" : "Attach files"}</button>
      <button className={button} type="button" disabled={busy} onClick={() => attach("directory")}><FolderOpen size={14} />{fr ? "Dossier" : "Folder"}</button>
    </div>
    {!!files.length && <ul className="mt-2 max-h-24 space-y-1 overflow-auto">
      {files.map(file => <li key={file.id} className="flex items-center gap-2 text-xs">
        <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
        <button className={button} type="button" disabled={busy} onClick={() => remove(file.id)}
          aria-label={fr ? `Retirer ${file.name}` : `Remove ${file.name}`}><X size={12} /></button>
      </li>)}
    </ul>}
  </section>;
}

type Plan = { job: RunRequest; message: string; retry?: boolean };
export function FileApproval({ fr, plan, busy, execute, dismiss }: {
  fr: boolean; plan: Plan; busy: boolean; execute: (job: RunRequest) => void; dismiss: () => void;
}) {
  const [password, setPassword] = useState("");
  const label = useId();
  const passwordInput = useRef<HTMLInputElement>(null);
  const requiresPassword = plan.job.steps.some(step => operations[step.operation].secret === "password");
  const certificate = plan.job.steps.some(step => operations[step.operation].secret === "certificate");
  useEffect(() => { if (plan.retry) passwordInput.current?.focus(); }, [plan.retry]);
  return <form method="post" aria-labelledby={label} className="rounded-xl border border-[#6457db]/25 bg-white p-4 text-xs" onSubmit={event => {
    event.preventDefault();
    execute(requiresPassword || certificate ? { ...plan.job, secret: { password } } : plan.job);
    setPassword("");
  }}>
    <p id={label} className="text-sm font-medium">{plan.message}</p>
    <ol className="my-3 list-decimal space-y-1 pl-4">
      {plan.job.steps.map((step, index) => <li key={index}>
        {operations[step.operation][fr ? "fr" : "en"]}
        {Object.keys(step.options).length > 0 && <span className="ml-1 text-black/60">
          {Object.values(step.options).map(value => Array.isArray(value) ? value.join(", ") : String(value)).join(" · ")}
        </span>}
      </li>)}
    </ol>
    {(requiresPassword || certificate) && <label className="mb-3 block space-y-1">
      <span>{certificate ? fr ? "Mot de passe du certificat · reste sur cet ordinateur" : "Certificate password · stays on this computer"
        : fr ? "Mot de passe du PDF · reste sur cet ordinateur" : "PDF password · stays on this computer"}</span>
      <input ref={passwordInput} className={control} type="password" autoComplete="off" value={password} required={requiresPassword} maxLength={1024} onChange={event => setPassword(event.target.value)} />
    </label>}
    <div className="flex gap-2">
      <button className={button} type="submit" disabled={busy}>{fr ? "Exécuter" : "Run"}</button>
      <button className={button} type="button" disabled={busy} onClick={dismiss}>{fr ? "Annuler" : "Cancel"}</button>
    </div>
  </form>;
}

export function FileOutput({ fr, result, busy, exportFiles, preview, retry }: {
  fr: boolean; result: WorkspaceResult; busy: boolean; exportFiles: () => void;
  preview: (file: WorkspaceFile) => void; retry: () => void;
}) {
  return <section className="space-y-2 rounded-xl border border-black/10 bg-white p-4 text-xs" aria-label={fr ? "Résultats" : "Results"}>
    <h3 className="font-semibold">{fr ? "Fichiers vérifiés" : "Verified files"} · {result.outputs.length}</h3>
    <ul className="max-h-52 space-y-2 overflow-auto">
      {result.outputs.map(file => <li key={file.id} className="border-b border-black/5 pb-2">
        <button type="button" disabled={busy} onClick={() => preview(file)} className="block max-w-full truncate text-left font-semibold text-[#5044ae] underline" title={file.name}>{file.name}</button>
        <span>{new Intl.NumberFormat(fr ? "fr-FR" : "en", { maximumFractionDigits: 1 }).format(file.bytes / 1000)} {fr ? "Ko" : "KB"}</span>
        {file.details?.pages && <span> · {file.details.pages} p.</span>}
        {file.details?.width && <span> · {file.details.width} × {file.details.height}</span>}
        {file.details?.duration && <span> · {file.details.duration.toFixed(1)} s</span>}
        {file.details?.rows !== undefined && <span> · {file.details.rows} {fr ? "lignes" : "rows"}</span>}
        {file.warnings?.map(warning => <p key={warning} className="mt-1 text-amber-900">{fileError(warning, fr)}</p>)}
      </li>)}
    </ul>
    {!!result.failures.length && <details className="text-amber-900">
      <summary className="cursor-pointer">{result.failures.length} {fr ? "échec(s)" : "failed"}</summary>
      <ul className="mt-1 max-h-36 space-y-1 overflow-auto">{result.failures.map((failure, index) =>
        <li key={index}>{failure.name} · {fileError(failure.code, fr)}</li>)}</ul>
    </details>}
    <div className="flex flex-wrap gap-2">
      {!!result.outputs.length && <button type="button" className={button} disabled={busy} onClick={exportFiles}>
        <Download size={14} />{fr ? "Exporter le résultat" : "Export results"}
      </button>}
      {result.canRetry && <button type="button" className={button} disabled={busy} onClick={retry}>{fr ? "Reprendre les échecs" : "Retry failures"}</button>}
    </div>
  </section>;
}

export function FilePreview({ fr, file, bytes, close }: { fr: boolean; file: WorkspaceFile; bytes: Uint8Array; close: () => void }) {
  const extension = fileExtension(file.name);
  const mime: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif",
    bmp: "image/bmp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg",
    wav: "audio/wav", flac: "audio/flac", m4a: "audio/mp4", ogg: "audio/ogg", opus: "audio/ogg" };
  const media = useRef<HTMLImageElement | HTMLVideoElement | HTMLAudioElement | null>(null);
  const bindMedia = (element: typeof media.current) => { media.current = element; };
  const type = mime[extension];
  const table = file.details?.table;
  useEffect(() => {
    if (!type || !media.current) return;
    const previewUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
    media.current.src = previewUrl;
    return () => URL.revokeObjectURL(previewUrl);
  }, [bytes, type]);
  return <section className="space-y-2 rounded-xl border border-black/10 bg-white p-3" aria-label={fr ? "Aperçu du résultat" : "Result preview"}>
    <div className="flex items-center justify-between gap-2 text-xs">
      <p className="min-w-0 truncate font-semibold">{file.name}</p>
      <button type="button" className={button} onClick={close} aria-label={fr ? "Fermer l’aperçu" : "Close preview"}><X size={14} /></button>
    </div>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {type?.startsWith("image/") && <img ref={bindMedia} className="max-h-64 max-w-full object-contain" alt={file.name} />}
    {type?.startsWith("video/") && <video ref={bindMedia} className="max-h-64 w-full" controls />}
    {type?.startsWith("audio/") && <audio ref={bindMedia} className="w-full" controls />}
    {!!table?.length && <div className="max-h-52 overflow-auto">
      <table className="w-full border-collapse text-left text-xs">
        <caption className="mb-2 text-left text-black/65">{fr ? "Premières lignes du résultat" : "First rows of the result"}</caption>
        <thead><tr>{table[0].map((value, index) => <th key={index} scope="col" className="border border-black/10 bg-[#f5f3ef] p-1.5">{value}</th>)}</tr></thead>
        <tbody>{table.slice(1).map((row, index) => <tr key={index}>{row.map((cell, column) =>
          <td key={column} className="border border-black/10 p-1.5">{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>}
    {!type && !table?.length && (["txt", "csv", "json", "xml", "md"].includes(extension)
      ? <pre className="max-h-52 overflow-auto whitespace-pre-wrap text-xs">{new TextDecoder().decode(bytes.subarray(0, 20_000))}</pre>
      : <p className="text-xs">{fr ? "Exportez ce fichier pour l’ouvrir dans son application." : "Export this file to open it in its application."}</p>)}
  </section>;
}

const labelsFr: Record<string, string> = {
  format: "Format", width: "Largeur", height: "Hauteur", paper: "Papier", dpi: "Résolution (ppp)", maxBytes: "Taille maximale (octets)",
  pages: "Pages", groupSize: "Pages par fichier", quality: "Qualité", fit: "Ajustement", unit: "Unité", action: "Action", degrees: "Rotation",
  start: "Début", end: "Fin (s)", at: "Instant (s)", bitrate: "Débit (kbit/s)", title: "Titre", author: "Auteur", text: "Texte",
  box: "Zone x, y, largeur, hauteur", background: "Fond", mode: "Mode", language: "Langue", sheet: "Feuille",
  delimiter: "Séparateur", allowResize: "Autoriser le redimensionnement", straighten: "Redresser", keepMetadata: "Garder les métadonnées",
  clear: "Effacer", from: "Langue source", to: "Langue cible", preset: "Pays", copies: "Nombre d’exemplaires", scale: "Facteur",
  kind: "Type d’annotation", pdfProfile: "Profil PDF",
};
const labelsEn: Record<string, string> = { ...Object.fromEntries(Object.keys(labelsFr).map(key =>
  [key, key.replace(/([A-Z])/g, " $1").replace(/^./, letter => letter.toUpperCase())])), maxBytes: "Maximum size (bytes)", dpi: "Resolution (dpi)" };

export function ManualFileTools({ fr, sources, busy, prepare }: {
  fr: boolean; sources: Pick<WorkspaceFile, "id" | "name">[]; busy: boolean; prepare: (step: FileStep) => void;
}) {
  const operationId = useId();
  const [operation, setOperation] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const available = Object.entries(operations).filter(([, tool]) => sources.some(source => accepts(tool, source.name)));
  const tool = operations[operation];
  const labels = fr ? labelsFr : labelsEn;
  function submit(event: FormEvent) {
    event.preventDefault();
    const options: FileParameters = {};
    for (const [key, rule] of Object.entries(tool.options)) {
      const value = values[key];
      if (!value?.trim() && value !== "\t") continue;
      if (rule.type === "pages" || rule.type === "box") options[key] = value.split(",").map(Number);
      else if (rule.type === "boolean") options[key] = value === "true";
      else if (rule.type === "integer" || rule.type === "number") options[key] = Number(value);
      else if (rule.type === "enum") options[key] = rule.values!.find(choice => String(choice) === value)!;
      else options[key] = value;
    }
    try {
      const inputs = sources.filter(source => accepts(tool, source.name)).map(source => source.id);
      prepare(validatePlan([{ operation, inputs, options }])[0]);
      setError("");
    } catch (cause) {
      setError(fileError(cause, fr));
    }
  }
  if (!available.length) return null;
  return <details className="mb-2 rounded-xl border border-black/10 bg-white p-2 text-xs">
    <summary className="cursor-pointer font-semibold">{fr ? "Outils manuels pour les fichiers" : "Manual file tools"}</summary>
    <form onSubmit={submit} className="mt-2 space-y-2">
      <div className="space-y-1">
        <label className="block" htmlFor={operationId}>{fr ? "Action" : "Operation"}</label>
        <select id={operationId} className={control} value={operation} disabled={busy} onChange={event => { setOperation(event.target.value); setValues({}); setError(""); }}>
          <option value="">{fr ? "Choisir une opération" : "Choose an operation"}</option>
          {available.map(([id, item]) => <option key={id} value={id}>{item[fr ? "fr" : "en"]}</option>)}
        </select>
      </div>
      {tool && available.some(([id]) => id === operation) && <>
        {Object.entries(tool.options).map(([key, rule]) => {
          const props = { className: control, value: values[key] ?? "", disabled: busy, required: tool.required?.includes(key),
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setValues(current => ({ ...current, [key]: event.target.value })) };
          return <label key={key} className="block space-y-1">
            <span>{labels[key] ?? key}</span>
            {rule.type === "enum" || rule.type === "boolean"
              ? <select {...props}><option value="">{fr ? "Par défaut" : "Default"}</option>
                {(rule.values ?? ["true", "false"]).map(value => <option key={value} value={value}>
                  {value === "true" ? fr ? "Oui" : "Yes" : value === "false" ? fr ? "Non" : "No" : value === "\t" ? fr ? "Tabulation" : "Tab" : value}</option>)}
              </select>
              : <input {...props} type={rule.type === "number" || rule.type === "integer" ? "number" : "text"}
                min={rule.min} max={rule.max} step={rule.type === "number" ? "any" : undefined} />}
          </label>;
        })}
        {error && <p role="alert" className="text-amber-900">{error}</p>}
        <button type="submit" className={button} disabled={busy}>{fr ? "Préparer" : "Prepare"}</button>
      </>}
    </form>
  </details>;
}
