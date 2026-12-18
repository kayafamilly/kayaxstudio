import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Gauge, KeyRound, Rocket, Sparkles, Zap } from "lucide-react";
import { Badge, Button, Dialog } from "../kx-ui/components";
import { AgentEmblem, PrismeLogo } from "../kx-ui/fx/identity";
import { CountUp, SplitTitle } from "../kx-ui/fx/motion-fx";
import { spring } from "../kx-ui/motion";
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

const agents = ["vibetest", "vibepdf", "voiceme", "oneforallvideo"];
const names: Record<string, string> = { vibetest: "TestMe", vibepdf: "AnythingFile", voiceme: "VoiceMe", oneforallvideo: "OneForAllVideo" };
const enter = (index: number) => ({ initial: { opacity: 0, y: 22, scale: .9 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { ...spring.bouncy, delay: .12 + index * .08 } });

function Illustration({ scene, locale }: { scene: Scene; locale: Locale }) {
  const t = copy[locale];
  if (scene === "welcome") return <div className="tour-art tour-welcome">
    <motion.div className="tour-logo" initial={{ scale: .4, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={spring.bouncy}><PrismeLogo size={132} animated /></motion.div>
    <div className="tour-orbit">{agents.map((id, index) => <span key={id} className={`orbit-item orbit-${index}`}><AgentEmblem id={id} size={46} /></span>)}</div>
  </div>;
  if (scene === "apps") return <div className="tour-art tour-apps">
    {agents.map((id, index) => <motion.figure key={id} className="tour-tile" data-agent={id} {...enter(index)}>
      <AgentEmblem id={id} size={56} /><figcaption>{names[id]}</figcaption></motion.figure>)}
  </div>;
  if (scene === "power") return <div className="tour-art tour-power">
    <motion.div className="tour-box" {...enter(0)}><AgentEmblem id="vibetest" size={72} /><span>{t.app}</span></motion.div>
    <svg viewBox="0 0 200 60" className="tour-cable" aria-hidden="true">
      <defs><linearGradient id="tour-cable" x1="0" x2="1"><stop offset="0" stopColor="#ffc24b" /><stop offset=".5" stopColor="#4c5cff" /><stop offset="1" stopColor="#19e6b0" /></linearGradient></defs>
      <motion.path d="M4 30 C 60 0, 140 60, 196 30" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: .9, ease: [.22, 1, .36, 1], delay: .2 }} />
      <path className="tour-current" d="M4 30 C 60 0, 140 60, 196 30" />
    </svg>
    <motion.div className="tour-box tour-source" {...enter(1)}><span className="tour-icon"><Zap /></span><span>{t.provider}</span></motion.div>
  </div>;
  if (scene === "free") return <div className="tour-art tour-free">
    <motion.span className="tour-icon big" {...enter(0)}><KeyRound /></motion.span>
    <motion.div {...enter(1)}><Badge tone="success"><Sparkles />{t.free}</Badge></motion.div>
    <motion.span className="tour-price" {...enter(2)}><CountUp value={0} format={() => locale === "fr" ? "0 €" : "€0"} /></motion.span>
  </div>;
  if (scene === "meter") return <div className="tour-art tour-meter">
    <svg viewBox="0 0 120 70" aria-hidden="true">
      <defs><linearGradient id="tour-dial" x1="0" x2="1"><stop offset="0" stopColor="#19e6b0" /><stop offset=".6" stopColor="#ffb547" /><stop offset="1" stopColor="#ff6b72" /></linearGradient></defs>
      <path className="dial" d="M10 64a50 50 0 0 1 100 0" />
      <motion.path className="dial-fill" d="M10 64a50 50 0 0 1 100 0" initial={{ pathLength: 0 }} animate={{ pathLength: [0, .72, .45, .6] }} transition={{ duration: 2.6, ease: "easeInOut" }} />
      <motion.line className="needle" x1="60" y1="64" x2="60" y2="24" style={{ transformOrigin: "60px 64px" }} initial={{ rotate: -90 }} animate={{ rotate: [-90, 40, -10, 18] }} transition={{ duration: 2.6, ease: "easeInOut" }} />
      <circle cx="60" cy="64" r="5" />
    </svg>
    <motion.div {...enter(1)}><Badge tone="warning"><Gauge />{t.usage}</Badge></motion.div>
    <span className="tour-caption">{t.meter}</span>
  </div>;
  return <div className="tour-art tour-trial">
    <div className="tour-days">{t.days.map((day, index) => <motion.span key={day} initial={{ rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }}
      transition={{ ...spring.bouncy, delay: .15 + index * .14 }}><Rocket />{day}</motion.span>)}</div>
    <motion.div className="tour-prices" {...enter(4)}><span>{t.month}</span><span>{t.year}</span></motion.div>
  </div>;
}

export function Onboarding({ locale, open, onClose }: { locale: Locale; open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const t = copy[locale];
  const scene = scenes[index];
  const last = index === scenes.length - 1;
  useEffect(() => { if (open) setIndex(0); }, [open]);
  function close() {
    localStorage.setItem(seenKey, "1");
    onClose();
  }
  function go(next: number) {
    setDirection(next > index ? 1 : -1);
    setIndex(Math.max(0, Math.min(scenes.length - 1, next)));
  }
  useEffect(() => {
    if (!open) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") { setDirection(1); setIndex((value) => Math.min(value + 1, scenes.length - 1)); }
      if (event.key === "ArrowLeft") { setDirection(-1); setIndex((value) => Math.max(value - 1, 0)); }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [open]);
  return <Dialog isOpen={open} onClose={close} width={920} label={t.label} className="tour-modal">
    <div className="tour" data-scene={scene}>
      <div className="tour-stage" data-scene={scene}>
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.div key={scene} className="tour-stage-inner" custom={direction}
            initial={{ opacity: 0, x: direction * 40, filter: "blur(8px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: direction * -30, filter: "blur(6px)" }} transition={{ duration: .4, ease: [.22, 1, .36, 1] }}>
            <Illustration scene={scene} locale={locale} />
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="tour-side">
        <div className="tour-progress" aria-hidden="true">{scenes.map((item, position) => <span key={item} data-done={position < index || undefined}>
          {position === index && <motion.span layoutId="tour-progress" className="tour-progress-fill" transition={spring.smooth} />}</span>)}</div>
        <div className="tour-copy" aria-live="polite">
          <p className="tour-step kx-label">{t.step(index + 1)}</p>
          <SplitTitle key={`${locale}-${scene}`} text={t.slides[scene][0]} className="kx-h1 tour-title" />
          <motion.p key={`${scene}-text`} className="kx-body-lg" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .15, duration: .4 }}>{t.slides[scene][1]}</motion.p>
        </div>
        <div className="tour-actions">
          {!last ? <Button variant="ghost" size="sm" onClick={close}>{t.skip}</Button> : <span />}
          <div className="card-actions">
            {index > 0 && <Button variant="secondary" icon={<ArrowLeft />} onClick={() => go(index - 1)}>{t.back}</Button>}
            <Button variant={last ? "prisme" : "primary"} iconAfter={last ? <Rocket /> : <ArrowRight />} onClick={() => last ? close() : go(index + 1)}>{last ? t.start : t.next}</Button>
          </div>
        </div>
      </div>
    </div>
  </Dialog>;
}
