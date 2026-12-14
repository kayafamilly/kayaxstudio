"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { generateBriefAction } from "@/app/actions";

export function BriefButton({ hasBrief, disabled }: { hasBrief: boolean; disabled?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="row wrap">
      <button className={hasBrief ? "btn btn-ghost btn-sm" : "btn btn-primary"} disabled={pending || disabled}
        onClick={() => startTransition(async () => {
          const result = await generateBriefAction();
          setError(result?.error ?? null);
        })}>
        {pending ? <LoaderCircle className="spin" /> : hasBrief ? <RefreshCw /> : <Sparkles />}
        {pending ? "Shadow prépare ta journée…" : hasBrief ? "Régénérer" : "Demander le brief à Shadow"}
      </button>
      {error && <span style={{ color: "var(--risk)", fontSize: 12.5 }}>{error}</span>}
    </div>
  );
}
