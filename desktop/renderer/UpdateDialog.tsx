import { ArrowRight, Download } from "lucide-react";
import { Button, Dialog } from "../kx-ui/components";
import { AgentEmblem } from "../kx-ui/fx/identity";
import type { AppUpdate, Locale } from "./catalog";

export const updateCopy = {
  fr: {
    title: (name: string) => `Mise à jour de ${name} disponible`,
    required: (name: string) => `Cette version de ${name} n’est plus prise en charge. Mettez-la à jour pour continuer.`,
    optional: "Une nouvelle version est prête. Vous pouvez l’installer maintenant ou plus tard.",
    installed: "Version installée", available: "Nouvelle version", notes: "Nouveautés",
    update: "Mettre à jour", later: "Plus tard", badge: "Nouvelle version",
  },
  en: {
    title: (name: string) => `${name} update available`,
    required: (name: string) => `This version of ${name} is no longer supported. Update it to continue.`,
    optional: "A new version is ready. You can install it now or later.",
    installed: "Installed version", available: "New version", notes: "What’s new",
    update: "Update", later: "Later", badge: "New version",
  },
};

export function UpdateDialog({ update, locale, onUpdate, onLater, onClose }: {
  update: AppUpdate | undefined; locale: Locale;
  onUpdate: (update: AppUpdate) => void; onLater: (update: AppUpdate) => void; onClose: () => void;
}) {
  const copy = updateCopy[locale];
  const name = update ? update.name?.[locale] || update.id : "";
  return <Dialog isOpen={Boolean(update)} onClose={onClose} width={480} title={update ? copy.title(name) : undefined} dismissable={!update?.required}>
    {update && <div className="confirm-copy update-copy" data-agent={update.id} data-required={update.required || undefined}>
      <div className="confirm-lead"><AgentEmblem id={update.id} size={48} state="ready" /><p>{update.required ? copy.required(name) : copy.optional}</p></div>
      <dl className="update-versions">
        <div><dt>{copy.installed}</dt><dd className="kx-mono">v{update.installed}</dd></div>
        <ArrowRight aria-hidden="true" className="update-arrow" />
        <div data-new><dt>{copy.available}</dt><dd className="kx-mono">v{update.version}</dd></div>
      </dl>
      {update.releaseNotes?.[locale] && <section className="update-notes" aria-label={copy.notes}>
        <h3>{copy.notes}</h3><p>{update.releaseNotes[locale]}</p>
      </section>}
      <div className="kx-dialog-actions">
        {!update.required && <Button variant="secondary" onClick={() => onLater(update)}>{copy.later}</Button>}
        <Button variant="primary" icon={<Download />} onClick={() => onUpdate(update)}>{copy.update}</Button>
      </div>
    </div>}
  </Dialog>;
}
