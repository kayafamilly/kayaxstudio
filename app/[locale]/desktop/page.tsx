import type { Metadata } from "next";
import { Apple, ArrowDown, ArrowDownRight, Download, Monitor, Terminal } from "lucide-react";
import { notFound } from "next/navigation";
import path from "node:path";
import { Footer } from "@/components/Footer";
import { SiteHeader } from "@/components/SiteHeader";
import type { DesktopDownload } from "@/desktop/download-manifest.mjs";
import { isLocale } from "@/lib/site";
import { DesktopDemos } from "./DesktopDemos";
import { copy } from "./desktop-copy";
import { presentApp, type Edition } from "./desktop-apps";
import { downloads, readDesktopRelease } from "./desktop-release";
import { MotionLoop } from "./MotionLoop";
import styles from "./desktop.module.css";

export const dynamic = "force-dynamic";

function downloadLabel(file: DesktopDownload) {
  if (file.platform === "macOS") return file.arch === "arm64" ? "Mac Apple Silicon" : "Mac Intel";
  return file.format === "deb"
    ? `Ubuntu / Debian ${file.arch.toUpperCase()} (.deb)`
    : `Fedora ${file.arch.toUpperCase()} (.rpm)`;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: "kayaXstudio Desktop — App Store",
    description: locale === "fr"
      ? "Découvrez les applications et les agents IA du Store kayaXstudio Desktop, voyez-les en action et téléchargez l’édition adaptée à votre ordinateur."
      : "Explore the apps and AI agents in the kayaXstudio Desktop Store, see them in action and download the edition for your computer.",
    alternates: { canonical: `/${locale}/desktop`, languages: { fr: "/fr/desktop", en: "/en/desktop" } },
  };
}

export default async function DesktopPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ demo?: string | string[] }>;
}) {
  const [{ locale }, { demo }] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const fr = locale === "fr";
  const t = copy[locale];
  const directory = process.env.KAYAX_DESKTOP_DOWNLOADS_DIR || path.join(process.cwd(), "public", downloads);
  const { apps, windows, nativeFiles } = await readDesktopRelease(directory);
  const platforms = [...new Set(nativeFiles.map(file => file.platform))];
  const editions: Edition[] = windows ? [{ platform: "Windows", version: windows.version }, ...nativeFiles] : nativeFiles;
  const listings = apps?.map(app => presentApp(app, locale, editions)).filter(app => app.platforms.length > 0);
  const requestedDemo = listings?.find(app => app.id === demo)?.id;
  const href = nativeFiles.length ? "#desktop-downloads" : windows ? `${downloads}/${windows.name}` : null;
  const downloadLabelPrimary = nativeFiles.length ? t.download : t.windows;
  const size = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  return <>
    <SiteHeader locale={locale} />
    <main className={styles.landing}>
      <section className={styles.hero} aria-labelledby="desktop-title">
        <div className="editorial-container">
          <div className={styles.intro}>
            <div className={styles.heroHeading}>
              <p className={styles.product}><Monitor size={16} aria-hidden="true" /> kayaXstudio Desktop</p>
              <h1 id="desktop-title" className="font-display">{t.title[0]} <span>{t.title[1]}</span></h1>
            </div>
            <div className={styles.storeFrame}>
              <MotionLoop media={`store-${locale}`} label={t.tour} featured />
            </div>
            <div className={styles.heroDetails}>
              <p className={styles.summary}>{t.intro}</p>
              <div className={styles.actions}>
                {href ? <a href={href} download={!nativeFiles.length || undefined} className={styles.primary}><ArrowDown size={19} aria-hidden="true" />{downloadLabelPrimary}</a>
                  : <p className={styles.unavailable} role="status">{t.missing}</p>}
                <a href="#desktop-apps" className={styles.secondary}>{t.browse}<ArrowDownRight size={17} aria-hidden="true" /></a>
              </div>
              {href && <p className={styles.meta}>{[windows && "Windows x64", ...platforms].filter(Boolean).join(" · ")} <span aria-hidden="true">/</span> FR · EN</p>}
            </div>

          </div>
        </div>
      </section>

      <section id="desktop-apps" className={styles.catalog} aria-labelledby="desktop-catalog-title">
        <div className="editorial-container">
          <div className={styles.sectionLead}>
            <h2 id="desktop-catalog-title" className="font-display">{t.catalogTitle}</h2>
          </div>
          {listings?.length ? <DesktopDemos apps={listings} locale={locale} requestedDemo={requestedDemo} />
            : <p className={styles.catalogStatus} role="status">{listings ? t.empty : t.catalogMissing}</p>}
        </div>
      </section>

      <section id="desktop-downloads" className={styles.downloads} aria-labelledby="desktop-download-title">
        <div className="editorial-container">
          <div className={styles.sectionLead}>
            <h2 id="desktop-download-title" className="font-display" tabIndex={-1}>{t.downloadTitle}</h2>
            {href && <p>{t.downloadSubtitle}</p>}
          </div>
          <div className={styles.downloadGroups}>
            {windows && <article>
              <h3><Monitor size={22} aria-hidden="true" />Windows</h3>
              <ul><li><a className={styles.packageButton} href={`${downloads}/${windows.name}`} download>
                <span><strong>{t.windows}</strong><small>x64 · .exe · {windows.version}</small></span>
                <Download size={20} aria-hidden="true" />
              </a></li></ul>
            </article>}
            {platforms.map(platform => <article key={platform}>
              <h3>{platform === "macOS" ? <Apple size={22} aria-hidden="true" /> : <Terminal size={22} aria-hidden="true" />}{platform}</h3>
              <p>{platform === "macOS" ? t.mac : t.linux}</p>
              <p>{t.native}</p>
              <ul>
                {nativeFiles.filter(file => file.platform === platform).map(file => <li key={file.name}>
                  <a className={styles.packageButton} href={`${downloads}/${file.name}`} download>
                    <span><strong>{downloadLabel(file)}</strong><small>{file.version} · {size.format(file.bytes / 1_000_000)} {fr ? "Mo" : "MB"}</small></span>
                    <Download size={20} aria-hidden="true" />
                  </a>
                </li>)}
              </ul>
            </article>)}
            {!href && <p className={styles.unavailable} role="status">{t.missing}</p>}
          </div>
        </div>
      </section>
    </main>
    <Footer locale={locale} />
  </>;
}
