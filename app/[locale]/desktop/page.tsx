import type { Metadata } from "next";
import { ArrowDown, KeyRound, Mic, MonitorDown } from "lucide-react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { access } from "node:fs/promises";
import path from "node:path";
import { Footer } from "@/components/Footer";
import { SiteHeader } from "@/components/SiteHeader";
import { isLocale } from "@/lib/site";
import styles from "./desktop.module.css";

export const dynamic = "force-dynamic";
const desktopVersions = ["1.7.4", "1.7.3", "1.7.2", "1.7.1", "1.7.0", "1.6.1", "1.6.0", "1.5.0", "1.4.2"];
const installerName = (version: string) => `kayaXstudio-Desktop-${version}-Windows-x64.exe`;
const downloads = "/downloads/desktop";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: "kayaXstudio Desktop — App Store",
    description: locale === "fr" ? "Téléchargez kayaXstudio Desktop et installez les applications de votre choix sur Windows." : "Download kayaXstudio Desktop and install the apps you choose on Windows.",
    alternates: { canonical: `/${locale}/desktop`, languages: { fr: "/fr/desktop", en: "/en/desktop" } },
  };
}

export default async function DesktopPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const fr = locale === "fr";
  const releaseDirectory = process.env.KAYAX_DESKTOP_DOWNLOADS_DIR || path.join(process.cwd(), "public", downloads);
  const artifacts = await Promise.all(["catalog.json", ...desktopVersions.map(installerName)].map((file) =>
    access(path.join(/* turbopackIgnore: true */ releaseDirectory, file)),
  ).map((entry) => entry.then(() => true, () => false)));
  const desktopVersion = desktopVersions.find((_, index) => artifacts[index + 1]);
  const setup = desktopVersion ? installerName(desktopVersion) : null;
  const screenshot = desktopVersion === "1.7.4" || desktopVersion === "1.7.3" ? "1.7.3" : "1.4.2";
  return <>
    <SiteHeader locale={locale} />
    <main>
      <section className={styles.hero} aria-labelledby="desktop-title">
        <div className={`editorial-container ${styles.layout}`}>
          <div className={styles.intro}>
            <p className={styles.product}><MonitorDown size={17} aria-hidden="true" /> kayaXstudio Desktop</p>
            <h1 id="desktop-title" className="font-display">{fr ? "Le store kayaXstudio sur votre PC." : "The kayaXstudio store on your PC."}</h1>
            <p className={styles.summary}>{fr ? "Installez les applications et agents de votre choix, puis ouvrez-les depuis Mes applications." : "Install the apps and agents you choose, then open them from My apps."}</p>
            {artifacts[0] && setup
              ? <a href={`${downloads}/${setup}`} download className={styles.download}><ArrowDown size={19} aria-hidden="true" /> {fr ? "Télécharger pour Windows" : "Download for Windows"}</a>
              : <p className={styles.unavailable} role="status">{fr ? "Le téléchargement est temporairement indisponible." : "The download is temporarily unavailable."}</p>}
            <p className={styles.meta}>Windows x64 {desktopVersion && <span>{desktopVersion}</span>} FR / EN</p>
            <p className={styles.trial}>{fr ? "TestMe offre un premier entraînement sans compte. Les outils locaux s’ouvrent sans compte." : "TestMe includes a first practice without an account. Local tools open without an account."}</p>
          </div>
          <figure className={styles.preview}>
            <div className={styles.screen}>
              <Image src={`/desktop/app-store-${screenshot}-${locale}.webp`} width={1600} height={screenshot === "1.7.3" ? 982 : 981} unoptimized loading="eager" className="h-auto w-full" alt={fr ? "Le catalogue kayaXstudio Desktop sous Windows." : "The kayaXstudio Desktop catalog on Windows."} />
            </div>
            <figcaption>{fr ? "Capture de kayaXstudio Desktop sous Windows" : "kayaXstudio Desktop on Windows"}</figcaption>
          </figure>
        </div>
      </section>
      <section className={styles.details} aria-labelledby="getting-started">
        <div className={`editorial-container ${styles.detailsLayout}`}>
          <h2 id="getting-started" className="font-display">{fr ? "Votre premier essai" : "Your first trial"}</h2>
          <article>
            <Mic size={20} aria-hidden="true" />
            <h3>{fr ? "Essayez TestMe" : "Try TestMe"}</h3>
            <p>{fr ? "Choisissez Job Interview, Business Pitch ou SocialMe. Le premier entraînement vocal est offert et se termine par un bilan de vos réponses." : "Choose Job Interview, Business Pitch or SocialMe. Your first voice practice is free and ends with feedback on your answers."}</p>
          </article>
          <article>
            <KeyRound size={20} aria-hidden="true" />
            <h3>{fr ? "Continuez avec votre compte" : "Continue with your account"}</h3>
            <p>{fr ? "Après l’essai, connectez-vous à kayaXstudio. Ajoutez une clé Google AI Studio pour utiliser les agents qui se connectent à Gemini." : "After your trial, sign in to kayaXstudio. Add a Google AI Studio key to use agents that connect to Gemini."}</p>
          </article>
        </div>
      </section>
    </main>
    <Footer locale={locale} />
  </>;
}
