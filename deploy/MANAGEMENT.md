# Management privé

`/management` affiche l’audience anonyme, les comptes et l’activité des Labs. Aucun lien public ne pointe vers cet espace. Les pages et toutes les lectures d’API vérifient la session administrateur ; les comptes publics n’accordent aucun accès.

## Installation

Installer les variables serveur dans `/home/kayaxstudio/.env.production.local`, sans les placer dans Git :

- `KAYAX_MANAGEMENT_DB_PATH=/var/lib/kayaxstudio/management.sqlite`
- `KAYAX_ANALYTICS_DB_PATH=/var/lib/kayaxstudio/analytics.sqlite`
- `KAYAX_MANAGEMENT_SECRET` et `KAYAX_ANALYTICS_SECRET` : deux secrets aléatoires distincts d’au moins 32 caractères, conservés entre les releases.
- `KAYAX_ANALYTICS_ENABLED=true` avant la compilation pour inclure le collecteur invisible.

Depuis la nouvelle release, lancer `deploy/setup-management.mjs` avec Node 24 sous l’utilisateur `kayaxstudio`. Le mot de passe initial est lu depuis l’entrée standard, sans être écrit dans les arguments, le code ou les logs. Le script migre uniquement la base management et installe l’administrateur `kayaxstudio@gmail.com`. Une nouvelle exécution conserve les identifiants existants. La bibliothèque hache le mot de passe ; aucune inscription management n’est exposée. Sessions de huit heures, sans prolongation, cookie distinct et limitation des tentatives persistante.

## Mesure et limites

Les visites commencent au déploiement. Les pages sont conservées sans paramètres et sans rattachement au compte. L’identifiant d’audience ne figure que dans les compteurs de navigateurs distincts et de visites, jamais dans les pages ou l’activité des comptes. Le cookie est valable 365 jours sans renouvellement automatique. Do Not Track et Global Privacy Control désactivent la collecte côté navigateur. Robots connus, préchargements et événements répétés sont filtrés. Les visiteurs représentent des navigateurs estimés, pas des personnes identifiées. Les volumes d’étapes de Labs ne constituent pas un entonnoir individuel.

Les actions authentifiées conservent uniquement l’identifiant du compte, le nom de l’app, le type d’action et la date. Les contenus privés, clés, jetons, CV, mails, audio et transcriptions ne sont pas enregistrés. Les actions backend sont relevées après la réponse ; un échec de suivi conserve la réponse d’origine. Les connexions VibeTest sont signalées après le `setupComplete` du fournisseur ; GmailVibe est mesuré dans le relais après connexion et validation de l’essai.

Le tableau de bord lit les bases des comptes et des avis en lecture seule. Il n’utilise pas les diagnostics Gmail du pilote ni les journaux Nginx partagés pour inventer un historique. Les likes et avis représentent les totaux actuellement présents ; les créations de compte et nouvelles mesures sont filtrées selon Europe/Paris. Une période partiellement mesurée est indiquée explicitement.

## Conservation et contrôle

Installer `kayaxstudio-analytics-prune.service` et son timer quotidien. La purge conserve 90 jours d’activité détaillée et 365 jours de statistiques anonymes, sans toucher aux bases sources. Les écritures effectuent également une purge au plus une fois par heure.

`node --import tsx deploy/test-management.ts` teste les données et l’authentification dans des bases temporaires indépendantes. Pour la recette navigateur, utiliser un canary avec une base analytics distincte. Contrôler la connexion, les trois vues, la recherche, les dates, la déconnexion, l’accès anonyme, les pages publiques et les routes d’accès des apps avant de remplacer atomiquement `/srv/kayaxstudio/current`. Conserver les deux dernières releases avec l’outil de rétention existant.
