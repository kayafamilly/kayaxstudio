"use client";

import { useEffect, useState } from "react";

type Item = { id: string; appId: string; stars: number; text: string | null; author: string; status: "visible" | "hidden"; reports: number; reply: string | null; updatedAt: number };
const names: Record<string, string> = { vibetest: "TestMe", vibepdf: "AnythingFile", voiceme: "VoiceMe", oneforallvideo: "OneForAllVideo", vibecodingstudio: "VibeCodingStudio" };

export function RatingsModeration() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});

  async function load() {
    setError("");
    const response = await fetch("/api/management/ratings", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) { setError("Avis indisponibles."); return; }
    setItems((await response.json() as { ratings: Item[] }).ratings);
  }
  useEffect(() => { void load(); }, []);

  async function change(id: string, body: { status?: "visible" | "hidden"; reply?: string | null }) {
    const response = await fetch("/api/management/ratings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) }).catch(() => null);
    if (!response?.ok) setError("La modification a échoué.");
    await load();
  }

  if (error && !items) return <p role="alert" className="mt-6 text-sm text-red-700">{error}</p>;
  if (!items) return <p className="mt-6 text-sm text-slate-500">Chargement…</p>;
  return <section className="mt-6 grid gap-3">
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!items.length && <p className="text-sm text-slate-500">Aucun avis pour l’instant.</p>}
    {items.map((item) => <article key={item.id} className={`rounded-2xl border bg-white p-5 ${item.status === "hidden" ? "border-red-200" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-semibold">{names[item.appId] ?? item.appId} · {"★".repeat(item.stars)}{"☆".repeat(5 - item.stars)} · {item.author}</p>
        <p className="text-slate-500">{new Date(item.updatedAt).toLocaleDateString("fr-FR")} · {item.reports} signalement{item.reports > 1 ? "s" : ""} · {item.status === "hidden" ? "Masqué" : "Visible"}</p>
      </div>
      {item.text && <p className="mt-2 text-sm text-slate-700">{item.text}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm" onClick={() => void change(item.id, { status: item.status === "hidden" ? "visible" : "hidden" })}>{item.status === "hidden" ? "Rendre visible" : "Masquer"}</button>
      </div>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void change(item.id, { reply: replies[item.id] ?? item.reply ?? "" }); }}>
        <input className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm" placeholder="Réponse du studio" maxLength={600}
          value={replies[item.id] ?? item.reply ?? ""} onChange={(event) => setReplies({ ...replies, [item.id]: event.target.value })} />
        <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white">Répondre</button>
      </form>
    </article>)}
  </section>;
}
