import type { Metadata } from "next";
import { NewNoteButton } from "@/components/NewNoteButton";

export const metadata: Metadata = { title: "Notebook" };

export default function NotebookHome() {
  return (
    <div style={{ display: "grid", placeItems: "center", minHeight: "60vh", textAlign: "center" }}>
      <div>
        <div className="orb" data-brain="claude" style={{ width: 64, height: 64, margin: "0 auto 20px" }}><span /></div>
        <h1 className="title" style={{ fontSize: 36 }}>Ton <span className="serif">carnet</span> de studio</h1>
        <p className="subtitle" style={{ margin: "10px auto 22px" }}>Specs, idées, comptes rendus, journal. Shadow lit tout et peut écrire pour toi : « fais-moi une spec de l&apos;onboarding Vocalia ».</p>
        <NewNoteButton primary />
      </div>
    </div>
  );
}
