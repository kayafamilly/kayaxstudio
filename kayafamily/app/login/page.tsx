import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <main className="login">
      <div className="frame-tint" aria-hidden />
      <div className="login-card">
        <div className="orb" data-brain="claude" style={{ width: 72, height: 72, margin: "0 auto 22px" }}><span /></div>
        <p className="eyebrow">kayaXstudio</p>
        <h1 className="title" style={{ fontSize: 40 }}>Kaya<span className="serif">Family</span></h1>
        <p className="subtitle" style={{ margin: "10px auto 26px" }}>Shadow t&apos;attend. Entre ton mot de passe.</p>
        <LoginForm next={target} />
      </div>
    </main>
  );
}
