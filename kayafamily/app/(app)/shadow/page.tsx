import type { Metadata } from "next";
import { Brain, History, Wallet } from "lucide-react";
import { Bars } from "@/components/Charts";
import { Journal } from "@/components/Journal";
import { MemoryList } from "@/components/MemoryList";
import { listMemory, shadowSpendThisMonth } from "@/lib/data";
import { gradientOf } from "@/lib/gradients";
import { journal } from "@/lib/journal";
import { providerInfo, type Provider } from "@/lib/shadow/brains";
import { conversations } from "@/lib/shadow/core";
import { timeAgo } from "@/lib/views";

export const metadata: Metadata = { title: "Shadow" };

export default function ShadowPage() {
  const memory = listMemory();
  const spend = shadowSpendThisMonth();
  const cap = Number(process.env.SHADOW_MONTHLY_BUDGET_USD || 60);
  const recent = conversations(10);

  return (
    <div className="page">
      <header className="page-head" style={{ alignItems: "center" }}>
        <div className="row" style={{ gap: 22 }}>
          <div className="orb" data-brain="claude" style={{ width: 84, height: 84 }}><span /></div>
          <div>
            <div className="eyebrow">L&apos;agent cerveau</div>
            <h1 className="title">Shadow, <span className="serif">ton second cerveau</span></h1>
            <p className="subtitle">Une seule mémoire, deux cerveaux interchangeables (Claude et Codex). Tout ce qu&apos;il sait est ici, et tout ce qu&apos;il fait est annulable.</p>
          </div>
        </div>
      </header>

      <div className="grid grid-12">
        <section className="tile span-7">
          <h2 className="tile-title"><Brain /> Ce que Shadow sait · {memory.length}</h2>
          <MemoryList items={memory.map((m) => ({ id: m.id, fact: m.fact, source: m.source, when: timeAgo(m.updated_at), by: m.created_by }))} />
        </section>
        <div className="span-5 stack" style={{ gap: 14 }}>
          <section className="tile">
            <h2 className="tile-title"><Wallet /> Dépense du mois</h2>
            {spend.length ? (
              <Bars items={spend.map((s, i) => ({
                label: providerInfo(s.provider as Provider)?.label ?? s.provider,
                value: s.usd, colors: gradientOf(["coral", "turquoise", "lime", "indigo", "amber"][i % 5]),
                hint: `${s.usd.toFixed(2)} $ · ${Math.round((s.input + s.output) / 1000)} k tokens`,
              }))} />
            ) : <div className="empty">Aucune dépense ce mois-ci.</div>}
            <p className="faint" style={{ fontSize: 12, margin: "10px 0 0" }}>Plafond de {cap} $ par clé API. Les abonnements Claude et Codex ne coûtent rien de plus ici.</p>
          </section>
          <section className="tile">
            <h2 className="tile-title"><History /> Conversations récentes</h2>
            {recent.length ? recent.map((c) => (
              <div key={c.id} className="row" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title}</span>
                <span className="spacer" />
                <span className="faint" style={{ fontSize: 11.5, flex: "none" }}>{timeAgo(c.updated_at)}</span>
              </div>
            )) : <div className="empty">Aucune conversation.</div>}
          </section>
        </div>
        <section className="tile span-12">
          <h2 className="tile-title"><History /> Journal complet des actions</h2>
          <Journal entries={journal(40)} />
        </section>
      </div>
    </div>
  );
}
