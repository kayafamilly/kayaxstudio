import type { Metadata } from "next";
import { ContentBoard } from "@/components/ContentBoard";
import { listContent } from "@/lib/data";
import { NETWORKS } from "@/lib/ui";

export const metadata: Metadata = { title: "Contenus" };

export default function ContentPage() {
  const items = listContent();
  const perNetwork = Object.entries(NETWORKS).map(([id, n]) => ({ id, ...n, count: items.filter((i) => i.network === id && i.stage !== "published").length }));
  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      <header className="page-head">
        <div>
          <div className="eyebrow">Contenus</div>
          <h1 className="title">Le studio <span className="serif">en public</span></h1>
          <p className="subtitle">YouTube @kayaxstudio, Instagram, Reddit u/kayaxstudio et le compte X à lancer. De l&apos;idée à la publication, glisse les cartes d&apos;une colonne à l&apos;autre.</p>
        </div>
      </header>
      <div className="row wrap" style={{ gap: 8, marginBottom: 18 }}>
        {perNetwork.map((n) => (
          <span key={n.id} className="chip" style={{ height: 28, padding: "0 12px" }}><span className="dot" style={{ background: n.color }} />{n.label} · {n.count}</span>
        ))}
      </div>
      <ContentBoard items={items.map((i) => ({ id: i.id, title: i.title, network: i.network, stage: i.stage, planned_for: i.planned_for, created_by: i.created_by }))} />
    </div>
  );
}
