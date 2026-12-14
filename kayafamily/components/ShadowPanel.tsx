"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRightLeft, ArrowUp, CircleCheck, CircleX, MessageSquarePlus, PanelRightClose, Square } from "lucide-react";
import { loadConversationAction, setDefaultProviderAction } from "@/app/actions";
import { brainFamily, moduleFor, type BrainInfo } from "@/lib/ui";
import { Markdown } from "./Markdown";

type ToolCall = { name: string; label: string; ok: boolean };
type Message = { id: string; role: "user" | "assistant"; content: string; tools: ToolCall[]; provider?: string | null; cost?: number; error?: boolean; notes?: string[] };
type Depth = "fast" | "standard" | "deep";

const SUGGESTIONS = [
  "Prépare ma journée et dis-moi par quoi commencer",
  "Qu'est-ce qui est en retard, tous projets confondus ?",
  "Où en est Vocalia ? Propose les 3 prochaines étapes",
  "Planifie 3 vidéos YouTube kayaXstudio pour janvier",
];

const DEPTHS: Array<{ id: Depth; label: string }> = [
  { id: "fast", label: "Rapide" },
  { id: "standard", label: "Normal" },
  { id: "deep", label: "Profond" },
];

export function ShadowPanel({ brains, brain, onBrainChange, onClose }: {
  brains: BrainInfo[];
  brain: BrainInfo["id"] | null;
  onBrainChange: (brain: BrainInfo["id"]) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [depth, setDepth] = useState<Depth>("standard");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const current = brains.find((b) => b.id === brain);
  const anyBrain = brains.some((b) => b.available);

  useEffect(() => {
    const saved = localStorage.getItem("kf-conversation");
    const savedDepth = localStorage.getItem("kf-depth") as Depth | null;
    if (savedDepth) setDepth(savedDepth);
    if (saved) {
      setConversationId(saved);
      loadConversationAction(saved).then((rows) => setMessages(rows.slice(-30))).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = useCallback(async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setDraft("");
    setBusy(true);
    const replyId = crypto.randomUUID();
    setMessages((m) => [...m,
      { id: crypto.randomUUID(), role: "user", content: message, tools: [] },
      { id: replyId, role: "assistant", content: "", tools: [], provider: brain },
    ]);
    const patch = (fn: (m: Message) => Message) => setMessages((all) => all.map((m) => (m.id === replyId ? fn(m) : m)));
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/shadow/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, conversationId, provider: brain, depth, page: moduleFor(pathname)?.label ?? pathname }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error(response.status === 401 ? "Session expirée, reconnecte-toi." : "Shadow ne répond pas.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "meta") {
            setConversationId(event.conversationId);
            localStorage.setItem("kf-conversation", event.conversationId);
          } else if (event.type === "text") {
            patch((m) => ({ ...m, content: m.content + event.delta }));
          } else if (event.type === "tool") {
            patch((m) => ({ ...m, tools: [...m.tools, { name: event.name, label: event.label, ok: event.ok }] }));
          } else if (event.type === "fallback") {
            const name = (id: string) => brains.find((b) => b.id === id)?.label ?? id;
            patch((m) => ({ ...m, content: "", notes: [...(m.notes ?? []), `${name(event.from)} indisponible, relais par ${name(event.to)}`] }));
          } else if (event.type === "done") {
            patch((m) => ({ ...m, cost: event.costUsd, provider: event.provider }));
          } else if (event.type === "error") {
            patch((m) => ({ ...m, content: m.content || event.message, error: true }));
          }
        }
      }
      router.refresh();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        patch((m) => ({ ...m, content: error instanceof Error ? error.message : "Erreur", error: true }));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }, [brain, brains, busy, conversationId, depth, pathname, router]);

  useEffect(() => {
    const onAsk = (event: Event) => {
      const q = (event as CustomEvent<string>).detail;
      if (q) send(q);
    };
    window.addEventListener("shadow:ask", onAsk);
    return () => window.removeEventListener("shadow:ask", onAsk);
  }, [send]);

  function newConversation() {
    abortRef.current?.abort();
    setConversationId(null);
    setMessages([]);
    localStorage.removeItem("kf-conversation");
    inputRef.current?.focus();
  }

  function switchBrain(id: BrainInfo["id"]) {
    onBrainChange(id);
    setDefaultProviderAction(id).catch(() => undefined);
  }

  return (
    <section className="shadow-panel" aria-label="Shadow">
      <header className="shadow-head">
        <div className="orb" data-brain={current?.available ? brainFamily(brain) : "none"} data-state={busy ? "thinking" : "idle"} style={{ width: 38, height: 38 }}><span /></div>
        <div style={{ minWidth: 0 }}>
          <div className="shadow-name">Shadow</div>
          <div className="shadow-sub">{current?.available ? `${current.model}${current.kind === "subscription" ? " · abonnement" : " · clé API"}` : anyBrain ? "Choisis un cerveau" : "Aucun cerveau connecté"}</div>
        </div>
        <span className="spacer" />
        <button className="icon-btn" onClick={newConversation} title="Nouvelle conversation" aria-label="Nouvelle conversation"><MessageSquarePlus /></button>
        <button className="icon-btn" onClick={onClose} title="Masquer (⌘J)" aria-label="Masquer Shadow"><PanelRightClose /></button>
      </header>
      <div className="shadow-controls">
        <label className="sr-only" htmlFor="brain-select">Cerveau</label>
        <select id="brain-select" className="select brain-select" value={brain ?? ""} onChange={(e) => switchBrain(e.target.value as BrainInfo["id"])} disabled={!anyBrain}>
          {!brain && <option value="">Aucun cerveau</option>}
          {brains.map((b) => (
            <option key={b.id} value={b.id} disabled={!b.available}>{b.label}{b.available ? "" : " · non connecté"}</option>
          ))}
        </select>
        <div className="segmented" role="group" aria-label="Profondeur">
          {DEPTHS.map((d) => (
            <button key={d.id} aria-pressed={depth === d.id} onClick={() => { setDepth(d.id); localStorage.setItem("kf-depth", d.id); }}>
              {depth === d.id && <motion.span layoutId="depth-active" className="seg-active" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="shadow-messages" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <div style={{ marginTop: "auto" }}>
            <p className="serif" style={{ fontSize: 26, lineHeight: 1.15, margin: "0 0 6px" }}>Je connais tout kayaXstudio.</p>
            <p className="muted" style={{ margin: 0 }}>
              {anyBrain ? "Demande, délègue ou réfléchis à voix haute. J'agis dans KayaFamily et tout est annulable." : "Ajoute ANTHROPIC_API_KEY ou OPENAI_API_KEY sur le serveur pour me réveiller."}
            </p>
            <div className="suggestions">
              {SUGGESTIONS.map((s) => <button key={s} className="suggestion" onClick={() => send(s)} disabled={!anyBrain}>{s}</button>)}
            </div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className={m.role === "user" ? "msg-user" : "msg-shadow"}>
              {m.role === "user" ? m.content : (
                <>
                  {m.notes?.map((n) => <div key={n} className="tool-chip" style={{ marginBottom: 6 }}><ArrowRightLeft />{n}</div>)}
                  {m.tools.length > 0 && (
                    <div style={{ marginBottom: 6 }}>
                      {m.tools.map((t, i) => (
                        <motion.span key={i} className={`tool-chip ${t.ok ? "ok" : "fail"}`} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                          {t.ok ? <CircleCheck /> : <CircleX />}{t.label}
                        </motion.span>
                      ))}
                    </div>
                  )}
                  {m.content ? (
                    m.error ? <p style={{ color: "var(--risk)", margin: 0 }}>{m.content}</p> : <Markdown>{m.content}</Markdown>
                  ) : busy ? <ThinkingDots /> : null}
                  {m.cost !== undefined && m.cost > 0 && (
                    <div className="msg-foot">{brains.find((b) => b.id === m.provider)?.label ?? m.provider} · {m.cost.toFixed(3)} $</div>
                  )}
                </>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="shadow-input">
        <form onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <label htmlFor="shadow-input" className="sr-only">Message à Shadow</label>
          <textarea id="shadow-input" ref={inputRef} rows={1} value={draft} placeholder={anyBrain ? "Demande à Shadow…  (⌘J)" : "Shadow est endormi"}
            disabled={!anyBrain}
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); }
            }} />
          {busy ? (
            <button type="button" className="send-btn" onClick={() => abortRef.current?.abort()} aria-label="Arrêter"><Square /></button>
          ) : (
            <button className="send-btn" disabled={!draft.trim() || !anyBrain} aria-label="Envoyer"><ArrowUp /></button>
          )}
        </form>
      </div>
    </section>
  );
}

function ThinkingDots() {
  return (
    <span className="thinking" aria-label="Shadow réfléchit">
      <i /><i /><i />
    </span>
  );
}
