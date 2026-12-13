import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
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
  return <Dialog isOpen={Boolean(update)} onOpenChange={(open) => { if (!open) onClose(); }} width={460}>
    {update && <><DialogHeader title={copy.title(name)} />
      <div className="confirm-copy update-copy" data-required={update.required || undefined}>
        <p>{update.required ? copy.required(name) : copy.optional}</p>
        <dl className="update-versions">
          <div><dt>{copy.installed}</dt><dd>v{update.installed}</dd></div>
          <div><dt>{copy.available}</dt><dd>v{update.version}</dd></div>
        </dl>
        {update.releaseNotes?.[locale] && <section className="update-notes" aria-label={copy.notes}>
          <h3>{copy.notes}</h3><p>{update.releaseNotes[locale]}</p>
        </section>}
        <div className="card-actions">
          {!update.required && <Button variant="secondary" label={copy.later} onClick={() => onLater(update)} />}
          <Button variant="primary" label={copy.update} onClick={() => onUpdate(update)} />
        </div>
      </div></>}
  </Dialog>;
}
