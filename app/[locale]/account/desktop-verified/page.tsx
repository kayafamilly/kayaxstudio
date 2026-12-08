import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { desktopAccountApp } from "@/lib/desktop-account";
import { isLocale } from "@/lib/site";

export default async function DesktopVerified({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ app?: string; error?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { app, error } = await searchParams;
  const id = desktopAccountApp(app);
  const query = new URLSearchParams({ locale });
  if (id) query.set("app", id);
  const launch = `kayaxstudio://account/verified?${query}`;
  const verified = !error && Boolean((await auth.api.getSession({ headers: await headers() }))?.user.emailVerified);
  const fr = locale === "fr";
  const title = error ? fr ? "Lien de validation indisponible" : "Verification link unavailable"
    : verified ? fr ? "Adresse email validée" : "Email address verified"
    : fr ? "Reprendre la connexion dans Desktop" : "Continue signing in on Desktop";

  return <main className="grid min-h-screen place-items-center bg-[#f4f1ea] p-6 text-[#0d0e12]">
    <section className="max-w-lg rounded-[2rem] border border-black/10 bg-white/75 p-8 sm:p-12">
      <p className="text-sm font-semibold text-[#4c5cff]">kayaXstudio Desktop</p>
      <h1 className="mt-4 font-display text-4xl tracking-tight">{title}</h1>
      <p className="mt-4 text-sm leading-6 text-black/75">{error ? fr ? "Rouvrez Desktop et essayez de vous connecter pour recevoir un nouveau lien si nécessaire." : "Open Desktop and try signing in to request a new link if needed."
        : fr ? "Ouvrez Desktop et connectez-vous pour reprendre la configuration." : "Open Desktop and sign in to finish setting up."}</p>
      <a href={launch} className="mt-6 inline-flex rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-semibold text-white">{fr ? "Ouvrir kayaXstudio Desktop" : "Open kayaXstudio Desktop"}</a>
      <p className="mt-4 text-xs leading-5 text-black/65">{fr ? "Si le bouton ne fonctionne pas, ouvrez kayaXstudio Desktop et cliquez sur Mon compte." : "If the button does not work, open kayaXstudio Desktop and choose My account."}</p>
    </section>
  </main>;
}
