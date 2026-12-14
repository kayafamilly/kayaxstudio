import type { Metadata } from "next";
import { Brain, KeyRound, Server, UserRound } from "lucide-react";
import { BrainDefault, ProfileEditor } from "@/components/SettingsParts";
import { brainFamily } from "@/lib/ui";
import { getMeta } from "@/lib/data";
import { modelFor, modelLabel, providerInfo, providerOrder, type Provider } from "@/lib/shadow/brains";
import { defaultProvider } from "@/lib/shadow/core";

export const metadata: Metadata = { title: "Réglages" };

export default function SettingsPage() {
  const base = (process.env.KAYAFAMILY_URL || "https://kayafamily.kayaxstudio.com").replace(/\/$/, "");
  const mcpReady = (process.env.KAYAFAMILY_MCP_TOKEN?.length ?? 0) >= 32;
  const HOW: Record<Provider, string> = {
    "claude-code": "Sur ton PC : claude setup-token, puis CLAUDE_CODE_OAUTH_TOKEN sur le serveur (Claude Code installé).",
    codex: "Sur le serveur : codex login --device-auth avec CODEX_HOME=/var/lib/kayafamily/agent-home/.codex.",
    claude: "ANTHROPIC_API_KEY",
    openai: "OPENAI_API_KEY",
    gemini: "GEMINI_API_KEY",
    openrouter: "OPENROUTER_API_KEY (SHADOW_OPENROUTER_MODEL pour choisir le modèle)",
    custom: "SHADOW_CUSTOM_BASE_URL, SHADOW_CUSTOM_MODEL et SHADOW_CUSTOM_API_KEY (toute API compatible OpenAI, gratuite ou locale)",
  };
  const brains = providerOrder().map((id) => ({
    ...providerInfo(id), how: HOW[id],
    models: (["fast", "standard", "deep"] as const).map((d) => modelLabel(modelFor(id, d))),
  }));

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
        <BrainDefault current={defaultProvider()} options={brains.map((b) => ({ id: b.id, label: b.label, available: b.available }))} />
        <div className="stack" style={{ marginTop: 16, gap: 8 }}>
          {brains.map((b, index) => (
            <div key={b.id} className="row" style={{ padding: "10px 14px", borderRadius: 14, background: "var(--elev)", border: "1px solid var(--line)", alignItems: "flex-start" }}>
              <span className="mono faint" style={{ width: 18, paddingTop: 4 }}>{index + 1}</span>
              <div className="orb" data-brain={b.available ? brainFamily(b.id) : "none"} style={{ width: 24, height: 24, marginTop: 2 }}><span /></div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="row" style={{ gap: 8 }}>
                  <strong>{b.label}</strong>
                  <span className="chip">{b.kind === "subscription" ? "Abonnement" : "Clé API"}</span>
                  <span className="spacer" />
                  <span className={`chip ${b.available ? "" : "chip-late"}`} style={b.available ? { color: "var(--good)" } : undefined}>{b.available ? "Connecté" : "Non connecté"}</span>
                </div>
                <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                  {b.models[1] ? `Normal : ${b.models[1]}${b.models[0] !== b.models[1] ? ` · Rapide : ${b.models[0]}` : ""}` : "Modèle à définir"}
                </div>
                {!b.available && <div className="faint mono" style={{ fontSize: 11.5, marginTop: 4 }}>{b.how}</div>}
              </div>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>
          Tous les cerveaux lisent la même mémoire et le même historique : tu peux basculer au milieu d&apos;une conversation. Si le cerveau choisi échoue avant d&apos;agir (quota atteint, connexion expirée), Shadow passe au suivant dans cet ordre, modifiable avec SHADOW_BRAIN_ORDER. Plafond mensuel des clés API : {process.env.SHADOW_MONTHLY_BUDGET_USD || 60} $ par cerveau ; les abonnements n&apos;ont pas de plafond ici.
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
