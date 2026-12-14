"use client";

import { useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

export function LoginForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    if (response?.ok) {
      window.location.assign(next);
      return;
    }
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    setError(body?.error ?? "Connexion impossible.");
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="stack">
      <label className="sr-only" htmlFor="password">Mot de passe</label>
      <input id="password" className="input" type="password" autoComplete="current-password" autoFocus
        value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mot de passe" style={{ height: 44, fontSize: 15 }} />
      <button className="btn btn-primary" disabled={pending || !password} style={{ height: 44 }}>
        {pending ? <LoaderCircle className="spin" /> : <ArrowRight />} Entrer
      </button>
      <p role="alert" style={{ minHeight: 20, margin: 0, color: "var(--risk)", fontSize: 13 }}>{error}</p>
    </form>
  );
}
