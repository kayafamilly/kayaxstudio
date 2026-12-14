# KayaFamily

Le cerveau de kayaXstudio, sur `kayafamily.kayaxstudio.com`. Une seule personne s'y connecte. Au centre, **Shadow** : l'agent IA qui connaît les projets, les tâches, les notes, l'agenda, les contenus, la stratégie et la mémoire du studio, et qui pilote la plateforme.

- **Deux cerveaux, une mémoire.** Shadow pense avec Claude (Claude Opus 5.5 par défaut, l'effort varie avec la profondeur) ou avec Codex (`gpt-6.3-astra`). L'historique est stocké dans un format neutre, donc on bascule à tout moment sans rien perdre.
- **Autonome dans la plateforme, rien au-dehors.** Shadow crée, modifie et range ; chaque action est journalisée et annulable. Il n'a aucun outil pour envoyer des emails, publier ou déployer.
- **MCP.** `/api/mcp` expose les mêmes outils à Claude Code et à Codex, avec un jeton personnel.

## Développement

```bash
cd kayafamily
npm install
npm run dev          # http://localhost:3020, mot de passe de dev : kayafamily
npm test && npm run typecheck && npm run lint && npm run build
```

La base SQLite de dev est créée dans `.data/` et pré-remplie avec les espaces du studio. Sans clé API, l'interface fonctionne et Shadow reste endormi.

## Variables d'environnement

Voir `.env.example`. En production, toutes vont dans `/home/kayaxstudio/.env.kayafamily` (permissions `600`, hors Git) :

| Variable | Rôle |
|---|---|
| `KAYAFAMILY_SECRET` | Signe le cookie de session. 32 caractères aléatoires ou plus, stable. |
| `KAYAFAMILY_PASSWORD_HASH` | Hash scrypt du mot de passe, produit par `npm run hash-password`. |
| `KAYAFAMILY_DB_PATH` | `/var/lib/kayafamily/kayafamily.sqlite` |
| `KAYAFAMILY_ANALYTICS_DB_PATH` | `/var/lib/kayaxstudio/analytics.sqlite`, lu en lecture seule pour le graphique d'audience. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | Les cerveaux de Shadow. Une seule suffit ; les deux activent la bascule. |
| `SHADOW_MONTHLY_BUDGET_USD` | Plafond de dépense par cerveau et par mois (60 par défaut). |
| `KAYAFAMILY_MCP_TOKEN` | Jeton du serveur MCP et du brief automatique. 32 caractères aléatoires ou plus. |

## Déploiement (VPS Hostinger)

Rien n'est déployé automatiquement. Les fichiers de `deploy/` décrivent la cible, sur le modèle de `kayaxstudio.service` :

1. DNS : un enregistrement `A` `kayafamily` vers l'IP du VPS.
2. Dossiers : `/srv/kayafamily/releases/` et `/var/lib/kayafamily` (propriétaire `kayaxstudio`, mode `700`).
3. Release : copier `kayafamily/` dans `/srv/kayafamily/releases/<date>`, puis `npm ci && npm run build` avec Node 24 ; pointer `/srv/kayafamily/current` dessus.
4. systemd : copier `kayafamily.service`, `kayafamily-brief.service` et `kayafamily-brief.timer` dans `/etc/systemd/system/`, puis `systemctl enable --now kayafamily.service kayafamily-brief.timer`.
5. nginx : `kayafamily-rate.nginx.conf` vers `/etc/nginx/conf.d/kayafamily-rate.conf`, `kayafamily.nginx.conf` vers `sites-available` (lien dans `sites-enabled`), certificat avec `certbot --nginx -d kayafamily.kayaxstudio.com`, puis `nginx -t` et rechargement.

Le service écoute uniquement sur `127.0.0.1:3020`. Pour revenir en arrière : repointer `current` vers la release précédente et redémarrer `kayafamily.service`.

## Brancher Claude Code et Codex

```bash
claude mcp add --transport http kayafamily https://kayafamily.kayaxstudio.com/api/mcp \
  --header "Authorization: Bearer $KAYAFAMILY_MCP_TOKEN"
```

```toml
# ~/.codex/config.toml
[mcp_servers.kayafamily]
url = "https://kayafamily.kayaxstudio.com/api/mcp"
bearer_token_env_var = "KAYAFAMILY_MCP_TOKEN"
```
