"use client";

import { useTransition } from "react";
import { Plus } from "lucide-react";
import { createNoteAction } from "@/app/actions";

export function NewNoteButton({ project, primary }: { project?: string; primary?: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <button className={primary ? "btn btn-primary" : "btn btn-ghost btn-sm"} disabled={pending} onClick={() => startTransition(() => createNoteAction(project))}>
      <Plus /> Nouvelle note
    </button>
  );
}
