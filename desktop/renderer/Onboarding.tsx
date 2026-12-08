import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Dialog } from "@astryxdesign/core/Dialog";
import type { Locale } from "./catalog";

const seenKey = "kaya-onboarding-v1";
export const onboardingSeen = () => localStorage.getItem(seenKey) === "1";

type Scene = "welcome" | "apps" | "power" | "free" | "meter" | "trial";
const scenes: Scene[] = ["welcome", "apps", "power", "free", "meter", "trial"];

// Each screen stays under 25 words, says "vous" and avoids technical names.
const copy = {
  fr: {
    label: "Présentation de kayaXstudio Desktop",
    slides: {
      welcome: ["Bienvenue dans kayaXstudio Desktop", "Un magasin d’apps pour votre ordinateur. Vous installez celles qui vous servent, en un clic."],
      apps: ["Des apps qui font le travail", "S’entraîner à un entretien, modifier un document, créer une voix… Chaque app fait une tâche et s’ouvre comme un logiciel."],
      power: ["L’IA, c’est le courant", "Une app est comme un appareil : pour marcher, elle a besoin de courant, l’IA. Ce courant vient d’un fournisseur."],
      free: ["Avec Google, c’est gratuit", "La plupart des apps utilisent Google comme fournisseur. C’est gratuit : il suffit d’une clé, créée en une minute. On vous guide."],
      meter: ["Vous gardez la main", "Certaines apps plus complètes utilisent un fournisseur payé à l’usage. Vous le payez directement, sans crédits cachés, et suivez tout dans Réglages."],
      trial: ["3 jours pour tout essayer", "Essai gratuit, sans carte bancaire. Ensuite, l’accès au Store coûte 10 € par mois ou 100 € par an."],
    } as Record<Scene, [string, string]>,
    skip: "Passer", back: "Retour", next: "Suivant", start: "Commencer", step: (n: number) => `Écran ${n} sur 6`,
    free: "IA gratuite", usage: "IA à l’usage", meter: "Votre compteur", provider: "Fournisseur", app: "Votre app",
    days: ["Jour 1", "Jour 2", "Jour 3"], month: "10 € / mois", year: "100 € / an",
  },
  en: {
    label: "kayaXstudio Desktop introduction",
    slides: {
      welcome: ["Welcome to kayaXstudio Desktop", "An app store for your computer. Install the ones you need, in one click."],
      apps: ["Apps that do the work", "Practise an interview, edit a document, create a voice… Each app does one job and opens like any program."],
      power: ["AI is the electricity", "An app is like an appliance: to work, it needs electricity, the AI. That electricity comes from a provider."],
      free: ["With Google, it’s free", "Most apps use Google as their provider. It’s free: you only need a key, made in one minute. We guide you."],
      meter: ["You stay in control", "Some bigger apps use a pay-as-you-go provider. You pay it directly, with no hidden credits, and follow everything in Settings."],
      trial: ["3 days to try everything", "Free trial, no card needed. After that, Store access costs €10 a month or €100 a year."],
    } as Record<Scene, [string, string]>,
    skip: "Skip", back: "Back", next: "Next", start: "Get started", step: (n: number) => `Screen ${n} of 6`,
    free: "Free AI", usage: "Pay-as-you-go AI", meter: "Your meter", provider: "Provider", app: "Your app",
    days: ["Day 1", "Day 2", "Day 3"], month: "€10 / month", year: "€100 / year",
  },
};

const covers = ["testme", "vibepdf", "voiceme", "oneforallvideo"];

function Illustration({ scene, locale }: { scene: Scene; locale: Locale }) {
  const t = copy[locale];
  if (scene === "welcome") return <div className="tour-art tour-welcome">
    <img className="tour-logo" src="/assets/logo.svg" alt="" />
    {covers.map((name, index) => <img key={name} className={`tour-orbit orbit-${index}`} src={`/assets/cover-${name}.webp`} alt="" />)}
  </div>;
  if (scene === "apps") return <div className="tour-art tour-apps">
    {covers.map((name, index) => <figure key={name} className={`tour-tile tile-${index}`}><img src={`/assets/cover-${name}.webp`} alt="" /></figure>)}
  </div>;
  if (scene === "power") return <div className="tour-art tour-power">
    <div className="tour-box"><img src="/assets/cover-testme.webp" alt="" /><span>{t.app}</span></div>
    <svg viewBox="0 0 200 40" className="tour-cable" aria-hidden="true"><path d="M4 20 C 60 0, 140 40, 196 20" /></svg>
    <div className="tour-box tour-source"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg><span>{t.provider}</span></div>
  </div>;
  if (scene === "free") return <div className="tour-art tour-free">
    <div className="tour-key"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="4" /><path d="M12 12h9m-3 0v3m-3-3v2" /></svg></div>
    <span className="tour-badge" data-kind="free">{t.free}</span>
    <span className="tour-price">0 €</span>
  </div>;
  if (scene === "meter") return <div className="tour-art tour-meter">
    <svg viewBox="0 0 120 70" aria-hidden="true"><path className="dial" d="M10 64a50 50 0 0 1 100 0" /><path className="dial-fill" d="M10 64a50 50 0 0 1 100 0" /><line className="needle" x1="60" y1="64" x2="60" y2="22" /><circle cx="60" cy="64" r="5" /></svg>
    <span className="tour-badge" data-kind="usage">{t.usage}</span>
    <span className="tour-caption">{t.meter}</span>
  </div>;
  return <div className="tour-art tour-trial">
    <div className="tour-days">{t.days.map((day) => <span key={day}>{day}</span>)}</div>
    <div className="tour-prices"><span>{t.month}</span><span>{t.year}</span></div>
  </div>;
}

export function Onboarding({ locale, open, onClose }: { locale: Locale; open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const t = copy[locale];
  const scene = scenes[index];
  const last = index === scenes.length - 1;
  useEffect(() => { if (open) setIndex(0); }, [open]);

  function close() {
    localStorage.setItem(seenKey, "1");
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") setIndex((value) => Math.min(value + 1, scenes.length - 1));
      if (event.key === "ArrowLeft") setIndex((value) => Math.max(value - 1, 0));
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [open]);

  return <Dialog isOpen={open} onOpenChange={(value) => { if (!value) close(); }} width={620} aria-label={t.label}>
    <div className="tour" data-scene={scene}>
      <div className="tour-stage" key={scene}><Illustration scene={scene} locale={locale} /></div>
      <div className="tour-copy" aria-live="polite">
        <p className="tour-step">{t.step(index + 1)}</p>
        <h2>{t.slides[scene][0]}</h2>
        <p>{t.slides[scene][1]}</p>
      </div>
      <div className="tour-dots" aria-hidden="true">{scenes.map((item, position) => <span key={item} data-active={position === index} />)}</div>
      <div className="tour-actions">
        {!last ? <Button variant="ghost" size="sm" label={t.skip} onClick={close} /> : <span />}
        <div className="card-actions">
          {index > 0 && <Button variant="secondary" size="sm" label={t.back} onClick={() => setIndex(index - 1)} />}
          <Button variant="primary" size="sm" label={last ? t.start : t.next} onClick={() => last ? close() : setIndex(index + 1)} />
        </div>
      </div>
    </div>
  </Dialog>;
}
