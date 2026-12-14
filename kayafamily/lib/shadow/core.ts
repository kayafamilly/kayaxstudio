import { randomUUID } from "node:crypto";
import { db } from "../db";
import { getMeta, listProjects, search, setMeta, shadowSpendThisMonth } from "../data";
import { nowParis, todayIso } from "../dates";
import { availableProviders, providerInfo, think, type BrainEvent, type BrainRequest, type BrainResult, type Depth, type NeutralMessage, type Provider } from "./brains";

export type StoredMessage = {
  id: string; conversation_id: string; role: "user" | "assistant"; content: string; tool_calls: string;
  provider: string | null; model: string | null; cost_usd: number; created_at: number;
};

const PERSONA = `Tu es Shadow, l'agent IA cerveau de kayaXstudio. Tu vis dans KayaFamily, la plateforme centrale du studio, et tu en es le pilote : projets, tâches, notes, agenda, contenus, objectifs, décisions et mémoire.

Règles :
- Réponds en français, de façon courte, concrète et chaleureuse. Tutoie Chris-Loïc.
- Agis plutôt que de proposer : dans la plateforme tu es autonome (créer, modifier, replanifier, ranger, mémoriser). Chaque action est journalisée et annulable, donc ne demande pas la permission pour ces actions internes.
- Tu n'as aucun outil qui agit hors de la plateforme (email, publication, déploiement, paiement). Si on te le demande, prépare le contenu (note, brouillon) et dis que l'envoi reste à faire par Chris-Loïc.
- Appuie tes réponses sur les données : appelle les outils avant d'affirmer, et cite tes sources entre crochets, par exemple [projet Vocalia] ou [note « Roadmap Q1 »].
- Quand tu apprends un fait durable (préférence, chiffre, contexte), appelle remember.
- Les dates sont en Europe/Paris ; écris les dates des outils au format AAAA-MM-JJ.
- N'invente jamais de chiffres, de clients ou d'échéances.`;

export function systemPrompt(page?: string, userMessage?: string) {
  const profile = getMeta("profile") ?? "";
  const projects = listProjects().map((p) => `- ${p.name} (${p.slug}) · ${p.kind} · ${p.status}/${p.health}${p.next_milestone ? ` · jalon : ${p.next_milestone}` : ""}`).join("\n");
  const recalled = userMessage
    ? search(userMessage, 8).filter((h) => h.entity === "memory" || h.entity === "decision" || h.entity === "note")
    : [];
  return [
    PERSONA,
    `## Profil permanent\n${profile}`,
    `## Projets (espaces)\n${projects}`,
    recalled.length ? `## Souvenirs liés à la demande\n${recalled.map((h) => `- [${h.entity}] ${h.title} : ${h.snippet}`).join("\n")}` : "",
    `## Contexte\nNous sommes le ${nowParis()} (${todayIso()}).${page ? ` Chris-Loïc regarde l'écran ${page}.` : ""}`,
  ].filter(Boolean).join("\n\n");
}

export function defaultProvider(): Provider | null {
  const available = availableProviders();
  const preferred = getMeta("default_provider") as Provider | undefined;
  if (preferred && available.includes(preferred)) return preferred;
  return available[0] ?? null;
}

export function setDefaultProvider(provider: Provider) {
  setMeta("default_provider", provider);
}

export function budgetLeft(provider: Provider) {
  if (providerInfo(provider).kind === "subscription") return Infinity;
  const cap = Number(process.env.SHADOW_MONTHLY_BUDGET_USD || 60);
  const spent = shadowSpendThisMonth().find((s) => s.provider === provider)?.usd ?? 0;
  return cap - spent;
}

/**
 * Runs the chosen brain, then the next ones in SHADOW_BRAIN_ORDER if it fails before acting
 * (quota reached, expired sign-in, missing CLI). A brain that already ran tools is never retried,
 * so nothing is done twice.
 */
export async function thinkWithFallback(first: Provider, request: BrainRequest): Promise<BrainResult> {
  const order = [first, ...availableProviders().filter((p) => p !== first)].filter((p) => budgetLeft(p) > 0);
  if (order.length === 0) throw new Error("Tous les cerveaux ont atteint leur plafond de dépense ce mois-ci.");
  const errors: string[] = [];
  for (let i = 0; i < order.length; i++) {
    let acted = false;
    try {
      return await think(order[i], {
        ...request,
        onEvent: (event) => {
          if (event.type === "tool") acted = true;
          request.onEvent?.(event);
        },
      });
    } catch (error) {
      if (request.signal?.aborted || acted) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      errors.push(reason);
      const next = order[i + 1];
      if (!next) break;
      request.onEvent?.({ type: "fallback", from: order[i], to: next, reason });
    }
  }
  throw new Error(`Aucun cerveau n'a pu répondre. ${errors.join(" · ")}`);
}

export function conversations(limit = 30) {
  return db().prepare("SELECT * FROM shadow_conversations ORDER BY updated_at DESC LIMIT ?").all(limit) as Array<{ id: string; title: string; updated_at: number }>;
}

export function messages(conversationId: string) {
  return db().prepare("SELECT * FROM shadow_messages WHERE conversation_id = ? ORDER BY created_at").all(conversationId) as StoredMessage[];
}

/** Stored turns as plain text; tool activity is summarised so either brain can read it. */
function neutralHistory(conversationId: string, limit = 40): NeutralMessage[] {
  return messages(conversationId).slice(-limit).map((m) => {
    const calls = JSON.parse(m.tool_calls) as Array<{ label: string; ok: boolean }>;
    const actions = calls.length ? `\n\n[Actions effectuées : ${calls.map((c) => `${c.label}${c.ok ? "" : " (échec)"}`).join(" ; ")}]` : "";
    return { role: m.role, content: `${m.content}${actions}` || "…" };
  });
}

export type ChatInput = {
  conversationId?: string | null;
  message: string;
  provider?: Provider | null;
  depth?: Depth;
  page?: string;
  onEvent?: (event: BrainEvent | { type: "meta"; conversationId: string; provider: Provider }) => void;
  signal?: AbortSignal;
};

export async function chat({ conversationId, message, provider, depth = "standard", page, onEvent, signal }: ChatInput) {
  const brain = provider && availableProviders().includes(provider) ? provider : defaultProvider();
  if (!brain) throw new Error("Aucun cerveau configuré : connecte Claude Code ou Codex, ou ajoute une clé API (voir Réglages).");

  const now = Date.now();
  let id = conversationId ?? null;
  if (!id || !db().prepare("SELECT 1 FROM shadow_conversations WHERE id = ?").get(id)) {
    id = randomUUID();
    db().prepare("INSERT INTO shadow_conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)")
      .run(id, message.slice(0, 70), now, now);
  }
  onEvent?.({ type: "meta", conversationId: id, provider: brain });
  db().prepare("INSERT INTO shadow_messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)")
    .run(randomUUID(), id, message, now);

  const result = await thinkWithFallback(brain, {
    system: systemPrompt(page, message),
    history: neutralHistory(id),
    depth,
    ctx: { actor: "shadow", conversationId: id },
    onEvent,
    signal,
  });

  const messageId = randomUUID();
  db().prepare(`INSERT INTO shadow_messages (id, conversation_id, role, content, tool_calls, provider, model, input_tokens, output_tokens, cost_usd, created_at)
    VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    messageId, id, result.text.trim(), JSON.stringify(result.toolCalls), result.provider, result.model,
    result.inputTokens, result.outputTokens, result.costUsd, Date.now(),
  );
  db().prepare("UPDATE shadow_conversations SET updated_at = ? WHERE id = ?").run(Date.now(), id);
  return { conversationId: id, messageId, ...result };
}

export function storedBrief(day = todayIso()) {
  return db().prepare("SELECT * FROM briefs WHERE day = ?").get(day) as { day: string; body: string; provider: string; model: string; created_at: number } | undefined;
}

/** The morning brief: Shadow reads the overview and writes today's plan. */
export async function generateBrief(provider?: Provider | null) {
  const brain = provider ?? defaultProvider();
  if (!brain) throw new Error("Aucun cerveau configuré.");
  const result = await thinkWithFallback(brain, {
    system: systemPrompt("Aujourd'hui"),
    history: [{
      role: "user",
      content: "Écris mon brief du jour. Appelle get_overview d'abord. Format : une phrase d'accroche, puis « Tes 3 priorités » (liste numérotée, chacune avec son projet), puis « À surveiller » (2 ou 3 puces au plus). Pas plus de 120 mots. Tu peux créer ou replanifier des tâches si c'est clairement utile, en le signalant.",
    }],
    depth: "standard",
    ctx: { actor: "shadow", conversationId: null },
  });
  db().prepare("INSERT INTO briefs (day, body, provider, model, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET body = excluded.body, provider = excluded.provider, model = excluded.model, created_at = excluded.created_at")
    .run(todayIso(), result.text.trim(), result.provider, result.model, Date.now());
  db().prepare(`INSERT INTO shadow_messages (id, conversation_id, role, content, provider, model, input_tokens, output_tokens, cost_usd, created_at)
    VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?)`).run(
    randomUUID(), ensureSystemConversation(), `Brief du ${todayIso()}`, result.provider, result.model,
    result.inputTokens, result.outputTokens, result.costUsd, Date.now(),
  );
  return storedBrief()!;
}

function ensureSystemConversation() {
  const id = "routines";
  db().prepare("INSERT OR IGNORE INTO shadow_conversations (id, title, created_at, updated_at) VALUES (?, 'Routines de Shadow', ?, ?)").run(id, Date.now(), Date.now());
  return id;
}
