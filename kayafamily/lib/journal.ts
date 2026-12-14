import "server-only";
import { listActions } from "./data";
import { timeAgo } from "./views";
import type { JournalEntry } from "@/components/Journal";

export function journal(limit = 12): JournalEntry[] {
  return listActions(limit).map((a) => ({
    id: a.id, actor: a.actor, summary: a.summary, when: timeAgo(a.created_at), status: a.status,
    undoable: a.entity !== "" && (a.before_json !== null || a.after_json !== null),
  }));
}
