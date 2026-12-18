import { useEffect, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { Button } from "../kx-ui/components";
import { CountUp } from "../kx-ui/fx/motion-fx";
import { KLoader } from "../kx-ui/fx/KMark";
import { spring } from "../kx-ui/motion";
import type { AppRatings, Locale, OwnRating, RatingSummary } from "./catalog";

const { kaya } = window;
const appNames: Record<string, string> = { vibetest: "TestMe", vibepdf: "AnythingFile", voiceme: "VoiceMe", oneforallvideo: "OneForAllVideo" };

const copy = {
  fr: {
    title: "Notes et avis", loading: "Chargement des avis…", reviews: (n: number) => `${n} avis`, notEnough: "Pas encore assez d’avis pour une note moyenne.",
    none: "Aucun avis pour l’instant. Soyez le premier !", yours: "Votre avis", stars: (n: number) => `${n} étoile${n > 1 ? "s" : ""} sur 5`,
    placeholder: "Qu’avez-vous aimé ? Qu’est-ce qui manque ? (facultatif)", publish: "Publier mon avis", update: "Modifier mon avis",
    published: "Merci ! Votre avis est publié.", signIn: "Connectez-vous pour donner votre avis.", signInButton: "Se connecter",
    pickStars: "Choisissez une note de 1 à 5 étoiles.", unavailable: "Les avis sont indisponibles. Vérifiez votre connexion Internet.",
    report: "Signaler", reported: "Merci, l’avis a été signalé.", reply: "Réponse de kayaXstudio", remove: "Supprimer",
    mineEmpty: "Vous n’avez pas encore donné d’avis.", mineHidden: "Masqué après des signalements",
    ask: (name: string) => `Vous utilisez ${name} ? Donnez votre avis en 10 secondes.`, askButton: "Donner mon avis",
  },
  en: {
    title: "Ratings and reviews", loading: "Loading reviews…", reviews: (n: number) => `${n} review${n > 1 ? "s" : ""}`, notEnough: "Not enough reviews yet for an average rating.",
    none: "No reviews yet. Be the first!", yours: "Your review", stars: (n: number) => `${n} star${n > 1 ? "s" : ""} out of 5`,
    placeholder: "What did you like? What is missing? (optional)", publish: "Publish my review", update: "Update my review",
    published: "Thank you! Your review is published.", signIn: "Sign in to leave a review.", signInButton: "Sign in",
    pickStars: "Choose a rating from 1 to 5 stars.", unavailable: "Reviews are unavailable. Check your internet connection.",
    report: "Report", reported: "Thanks, the review was reported.", reply: "Reply from kayaXstudio", remove: "Delete",
    mineEmpty: "You have not left any reviews yet.", mineHidden: "Hidden after reports",
    ask: (name: string) => `Using ${name}? Leave a review in 10 seconds.`, askButton: "Leave a review",
  },
};

export const ratingCopy = copy;

export function Stars({ value, size = "sm" }: { value: number; size?: "sm" | "lg" }) {
  return <span className="stars" data-size={size} aria-hidden="true">{[1, 2, 3, 4, 5].map((star) =>
    <span key={star} data-on={value >= star - .25}>★</span>)}</span>;
}

export function RatingLine({ summary, locale }: { summary?: RatingSummary; locale: Locale }) {
  if (!summary?.count) return null;
  const t = copy[locale];
  return <span className="rating-line">{summary.average !== null && <><Stars value={summary.average} />
    <b>{summary.average.toLocaleString(locale, { minimumFractionDigits: 1 })}</b></>}<span>{t.reviews(summary.count)}</span></span>;
}

export function RatingsSection({ appId, locale, onSignIn, onChange }: { appId: string; locale: Locale; onSignIn: () => void; onChange: () => void }) {
  const t = copy[locale];
  const [data, setData] = useState<AppRatings | null>();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean; signIn?: boolean }>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setData(undefined);
    void kaya.action("ratings", "app", locale, { appId }).then((value) => {
      setData(value);
      setStars(value.mine?.stars ?? 0);
      setText(value.mine?.text ?? "");
    }).catch(() => setData(null));
  }, [appId]);

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!stars) { setMessage({ text: t.pickStars, error: true }); return; }
    setBusy(true);
    setMessage(undefined);
    try {
      setData(await kaya.action("ratings", "save", locale, { appId, stars, text }));
      setMessage({ text: t.published });
      onChange();
    } catch (error) {
      setMessage(/SIGN_IN_REQUIRED/.test(String(error)) ? { text: t.signIn, error: true, signIn: true } : { text: t.unavailable, error: true });
    } finally { setBusy(false); }
  }

  if (data === null) return <section className="ratings"><h2>{t.title}</h2><p className="muted">{t.unavailable}</p></section>;
  if (data === undefined) return <section className="ratings"><h2>{t.title}</h2><KLoader size={36} className="panel-loader" label={t.loading} /></section>;
  if (!data) return <section className="ratings"><h2>{t.title}</h2><p className="muted">{t.unavailable}</p></section>;
  const { summary } = data;
  return <section className="ratings" aria-labelledby="ratings-title">
    <div className="ratings-head">
      <h2 id="ratings-title">{t.title}</h2>
      {summary.average !== null ? <div className="ratings-score"><b><CountUp value={summary.average} format={(n) => n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} /></b><Stars value={summary.average} size="lg" /><span>{t.reviews(summary.count)}</span>
        {summary.distribution?.length === 5 && <div className="rating-bars" aria-hidden="true">{[5, 4, 3, 2, 1].map((star) => {
          const total = summary.distribution.reduce((sum, value) => sum + value, 0) || 1;
          return <div key={star} className="rating-bar"><span>{star}</span><span className="rating-track"><motion.span className="rating-fill" initial={{ scaleX: 0 }}
            whileInView={{ scaleX: summary.distribution[star - 1] / total }} viewport={{ once: true }} transition={{ ...spring.smooth, delay: (5 - star) * .05 }} /></span></div>;
        })}</div>}</div>
        : <p className="muted">{summary.count ? `${t.reviews(summary.count)} · ${t.notEnough}` : t.none}</p>}
    </div>
    <form className="rating-form" onSubmit={publish}>
      <h3>{t.yours}</h3>
      <div className="star-picker" role="radiogroup" aria-label={t.yours}>{[1, 2, 3, 4, 5].map((value) =>
        <motion.button key={value} type="button" role="radio" aria-checked={stars === value} aria-label={t.stars(value)} data-on={stars >= value}
          whileHover={{ scale: 1.18, rotate: -8 }} whileTap={{ scale: .9 }} animate={{ scale: stars >= value ? [1, 1.25, 1] : 1 }} transition={spring.bouncy}
          onClick={() => setStars(value)}>★</motion.button>)}</div>
      <textarea className="kx-textarea" value={text} maxLength={600} rows={3} placeholder={t.placeholder} onChange={(event) => setText(event.target.value)} aria-label={t.placeholder} />
      <div className="card-actions"><Button type="submit" size="sm" variant="primary" disabled={busy}>{data.mine ? t.update : t.publish}</Button>
        {message?.signIn && <Button size="sm" variant="secondary" onClick={onSignIn}>{t.signInButton}</Button>}</div>
      {message && <p role={message.error ? "alert" : "status"} className={message.error ? "form-error" : "muted"}>{message.text}</p>}
    </form>
    <ul className="review-list">{data.reviews.map((review) => <li key={review.id}>
      <div className="review-head"><Stars value={review.stars} /><b>{review.author}</b>
        <span className="muted">{new Date(review.updatedAt).toLocaleDateString(locale)}</span></div>
      <p>{review.text}</p>
      {review.reply && <p className="review-reply"><b>{t.reply}</b> {review.reply}</p>}
      <button type="button" className="link-button" onClick={() => void kaya.action("ratings", "report", locale, { id: review.id })
        .then(() => setMessage({ text: t.reported })).catch((error) => setMessage(/SIGN_IN_REQUIRED/.test(String(error)) ? { text: t.signIn, error: true, signIn: true } : { text: t.unavailable, error: true }))}>{t.report}</button>
    </li>)}</ul>
  </section>;
}

export function OwnRatingsPanel({ locale, onSignIn }: { locale: Locale; onSignIn: () => void }) {
  const t = copy[locale];
  const [ratings, setRatings] = useState<OwnRating[] | null | "signin">();
  const load = () => void kaya.action("ratings", "mine").then((value) => setRatings(value.ratings))
    .catch((error) => setRatings(/SIGN_IN_REQUIRED/.test(String(error)) ? "signin" : null));
  useEffect(load, []);
  if (ratings === undefined) return <p className="muted">…</p>;
  if (ratings === "signin") return <div className="provider-state"><p>{t.signIn}</p><Button size="sm" variant="primary" onClick={onSignIn}>{t.signInButton}</Button></div>;
  if (ratings === null) return <p className="muted">{t.unavailable}</p>;
  if (!ratings.length) return <p className="muted">{t.mineEmpty}</p>;
  return <ul className="review-list">{ratings.map((rating) => <li key={rating.appId}>
    <div className="review-head"><b>{appNames[rating.appId] ?? rating.appId}</b><Stars value={rating.stars} />
      {rating.status === "hidden" && <span className="muted">{t.mineHidden}</span>}</div>
    {rating.text && <p>{rating.text}</p>}
    {rating.reply && <p className="review-reply"><b>{t.reply}</b> {rating.reply}</p>}
    <button type="button" className="link-button" onClick={() => void kaya.action("ratings", "delete", locale, { appId: rating.appId }).then(load).catch(() => {})}>{t.remove}</button>
  </li>)}</ul>;
}
