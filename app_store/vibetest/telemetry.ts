import "server-only";
import { recordDetail } from "@/lib/management/analytics";

type TestMeEvent = "preparation_ready" | "session_authorized";
type Fields = { category: string; appVersion: string; requestedModel?: string; obtainedModel?: string };

/**
 * Adds the category, models and app version to the events that trackedRoute already counts.
 * Nothing personal is recorded: no identifiers, content or keys.
 */
export function recordTestMe(event: TestMeEvent, fields: Fields) {
  const dimension = [fields.category, fields.requestedModel || "-", fields.obtainedModel || "-", fields.appVersion].join("|");
  console.info(`TestMe ${event}: category=${fields.category} requested=${fields.requestedModel || "-"} obtained=${fields.obtainedModel || "-"} app=${fields.appVersion}`);
  recordDetail(`testme_${event}`, dimension);
}
