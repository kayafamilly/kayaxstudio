"use client";

import { useState, useTransition } from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { saveProfileAction, setDefaultProviderAction } from "@/app/actions";

export function BrainDefault({ current, available }: { current: "claude" | "openai" | null; available: Array<"claude" | "openai"> }) {
  const [value, setValue] = useState(current);
  const [, startTransition] = useTransition();
  const options = [{ id: "claude" as const, label: "Claude" }, { id: "openai" as const, label: "Codex" }];
  return (
    <div className="segmented" role="group" aria-label="Cerveau par défaut">
      {options.map((o) => (
        <button key={o.id} aria-pressed={value === o.id} disabled={!available.includes(o.id)}
          onClick={() => { setValue(o.id); startTransition(() => setDefaultProviderAction(o.id)); }} style={{ padding: "0 18px" }}>
          {value === o.id && <motion.span layoutId="default-brain" className="seg-active" />}
          {o.label}
        </button>
      ))}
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
