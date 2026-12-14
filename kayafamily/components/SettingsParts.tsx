"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { saveProfileAction, setDefaultProviderAction } from "@/app/actions";
import type { BrainId } from "@/lib/ui";

export function BrainDefault({ current, options }: { current: BrainId | null; options: Array<{ id: BrainId; label: string; available: boolean }> }) {
  const [value, setValue] = useState(current ?? "");
  const [, startTransition] = useTransition();
  return (
    <div className="row">
      <label htmlFor="default-brain" className="muted" style={{ fontSize: 13 }}>Cerveau par défaut</label>
      <select id="default-brain" className="select brain-select" value={value} style={{ maxWidth: 260 }}
        onChange={(e) => { const id = e.target.value as BrainId; setValue(id); startTransition(() => setDefaultProviderAction(id)); }}>
        {!value && <option value="">Aucun cerveau connecté</option>}
        {options.map((o) => <option key={o.id} value={o.id} disabled={!o.available}>{o.label}{o.available ? "" : " · non connecté"}</option>)}
      </select>
    </div>
  );
}

export function ProfileEditor({ initial }: { initial: string }) {
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <form action={(f) => startTransition(async () => { await saveProfileAction(f); setSaved(true); setTimeout(() => setSaved(false), 2000); })} className="stack">
      <textarea name="profile" className="textarea mono" defaultValue={initial} style={{ minHeight: 260, fontSize: 13 }} aria-label="Profil permanent" />
      <div className="row"><span className="spacer" />
        <button className="btn btn-primary" disabled={pending}>{saved ? <><Check /> Enregistré</> : "Enregistrer le profil"}</button>
      </div>
    </form>
  );
}
