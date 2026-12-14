import type { Metadata } from "next";
import { Brain, KeyRound, Server, UserRound } from "lucide-react";
import { BrainDefault, ProfileEditor } from "@/components/SettingsParts";
import { getMeta } from "@/lib/data";
import { availableProviders, modelFor, modelLabel } from "@/lib/shadow/brains";
import { defaultProvider } from "@/lib/shadow/core";

export const metadata: Metadata = { title: "Réglages" };

export default function SettingsPage() {
  const available = availableProviders();
  const base = (process.env.KAYAFAMILY_URL || "https://kayafamily.kayaxstudio.com").replace(/\/$/, "");
  const mcpReady = (process.env.KAYAFAMILY_MCP_TOKEN?.length ?? 0) >= 32;
  const brains = [
    { id: "claude" as const, label: "Claude", models: ["fast", "standard", "deep"].map((d) => modelLabel(modelFor("claude", d as "fast"))), env: "ANTHROPIC_API_KEY" },
    { id: "openai" as const, label: "Codex", models: ["fast", "standard", "deep"].map((d) => modelLabel(modelFor("openai", d as "fast"))), env: "OPENAI_API_KEY" },
  ];

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <header className="page-head">
        <div>
          <div className="eyebrow">Réglages</div>
          <h1 className="title">Régler <span className="serif">Shadow</span></h1>
          <p className="subtitle">Le cerveau par défaut, ce que Shadow sait de toi en permanence, et l&apos;accès depuis Claude Code et Codex.</p>
        </div>
      </header>

      <section className="tile">
        <h2 className="tile-title"><Brain /> Cerveau par défaut</h2>
        <BrainDefault current={defaultProvider()} available={available} />
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 16 }}>
          {brains.map((b) => (
            <div key={b.id} style={{ padding: 14, borderRadius: 14, background: "var(--elev)", border: "1px solid var(--line)" }}>
              <div className="row">
                <div className="orb" data-brain={available.includes(b.id) ? b.id : "none"} style={{ width: 26, height: 26 }}><span /></div>
                <strong>{b.label}</strong>
                <span className="spacer" />
                <span className={`chip ${available.includes(b.id) ? "" : "chip-late"}`} style={available.includes(b.id) ? { color: "var(--good)" } : undefined}>
                  {available.includes(b.id) ? "Connecté" : `${b.env} manquante`}
                </span>
              </div>
              <dl className="kv" style={{ marginTop: 10, gridTemplateColumns: "90px 1fr" }}>
                <dt>Rapide</dt><dd>{b.models[0]}</dd>
                <dt>Normal</dt><dd>{b.models[1]}</dd>
                <dt>Profond</dt><dd>{b.models[2]}</dd>
              </dl>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>
          Les deux cerveaux lisent la même mémoire et le même historique : tu peux basculer au milieu d&apos;une conversation. Plafond mensuel : {process.env.SHADOW_MONTHLY_BUDGET_USD || 60} $ par cerveau.
        </p>
      </section>

      <section className="tile section">
        <h2 className="tile-title"><UserRound /> Profil permanent</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Ce texte est donné à Shadow à chaque échange. Garde-le court et vrai : qui tu es, tes priorités, ta façon de travailler.</p>
        <ProfileEditor initial={getMeta("profile") ?? ""} />
      </section>

      <section className="tile section">
        <h2 className="tile-title"><Server /> Shadow dans Claude Code et Codex (MCP)</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Le serveur MCP donne à Claude Code et à Codex les mêmes outils que Shadow : ils peuvent lire tes projets, créer des tâches ou consigner une décision pendant que tu codes.
          {mcpReady ? " Le jeton est configuré sur le serveur." : " Ajoute d'abord KAYAFAMILY_MCP_TOKEN (32 caractères ou plus) dans l'environnement du serveur."}
        </p>
        <div className="stack">
          <Snippet title="Claude Code" code={`claude mcp add --transport http kayafamily ${base}/api/mcp \\\n  --header "Authorization: Bearer $KAYAFAMILY_MCP_TOKEN"`} />
          <Snippet title="Codex (~/.codex/config.toml)" code={`[mcp_servers.kayafamily]\nurl = "${base}/api/mcp"\nbearer_token_env_var = "KAYAFAMILY_MCP_TOKEN"`} />
        </div>
      </section>

      <section className="tile section">
        <h2 className="tile-title"><KeyRound /> Raccourcis</h2>
        <dl className="kv" style={{ gridTemplateColumns: "120px 1fr" }}>
          <dt className="mono">⌘K</dt><dd>Palette : chercher partout, aller à un espace, demander à Shadow</dd>
          <dt className="mono">⌘J</dt><dd>Ouvrir Shadow et écrire</dd>
          <dt className="mono">⇧⌘L</dt><dd>Thème clair ou sombre</dd>
        </dl>
      </section>
    </div>
  );
}

function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 6 }}>{title}</div>
      <pre className="mono" style={{ margin: 0, padding: 14, borderRadius: 12, background: "var(--elev-strong)", border: "1px solid var(--line)", fontSize: 12.5, overflowX: "auto", whiteSpace: "pre" }}>{code}</pre>
    </div>
  );
}
