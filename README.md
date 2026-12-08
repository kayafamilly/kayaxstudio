# kayaXstudio

Vitrine bilingue de kayaXstudio, studio de création de produits numériques.

[kayaXstudio Desktop](desktop/README.md) distribue et exécute les applications Windows à partir de paquets indépendants. VibeTest est le premier agent du catalogue.

## Démarrer

1. Copier `.env.example` vers `.env.local` et renseigner `BREVO_API_KEY`.
2. Installer les dépendances avec `npm install`.
3. Lancer `npm run dev`.

Le formulaire de contact envoie les demandes à `kayaxstudio@gmail.com` via Brevo, depuis l'expéditeur vérifié `contact@kayaxstudio.com`. L'adresse du visiteur est utilisée comme adresse de réponse.

Labs (`/fr/labs` et `/en/labs`) présente VibeTest, VibeAR, GmailVibe, VibePDF, Shadow, Vocalia, VibeMobileStudio et Recruitment Agent sous la marque kayaXlabs. VibeAR, Shadow, Vocalia, VibeMobileStudio et Recruitment Agent sont affichés comme projets en développement, sans accès à une bêta publique depuis Labs. Pour utiliser VibeTest localement, définir `GEMINI_API_KEY` et `VIBETEST_SIGNING_SECRET` dans `.env.local`. La clé est utilisée uniquement côté serveur pour obtenir des jetons Gemini Live temporaires ; les CV, transcriptions et bilans ne sont pas enregistrés. L'index métier ROME est généré par `python app_store/vibetest/data/build_rome.py` à partir de l'export public de France Travail.

La conversation utilise toujours `gemini-3.8-live`. La préparation et le bilan privilégient `gemini-3.8-flash`, puis essaient `gemini-3.7-flash`, `gemini-3.6-flash` et `gemini-3.5-flash-lite` uniquement si un modèle renvoie une erreur de quota ou d'indisponibilité (429/503).

GmailVibe est accessible sur `/fr/labs/gmailvibe` et `/en/labs/gmailvibe`. Après connexion Gmail, l’utilisateur recherche, lit, résume, répond, rédige et organise ses emails à la voix. Un aperçu contextuel suit les messages consultés ; chaque action attend une confirmation orale explicite. Labs active son bouton « Essayer » quand `GMAILVIBE_PUBLIC_ENABLED=true`. L'accès public est actuellement ouvert, mais Google n'a pas encore validé `gmail.modify` et limite les autorisations. L’application réutilise `GEMINI_API_KEY` côté serveur ; voir [`app_store/gmailvibe/README.md`](app_store/gmailvibe/README.md).

La configuration du VPS et les notes d'exploitation sont dans [`deploy/`](deploy/README.md).

VibeDetector dispose d’un MVP privé FR/EN : analyse CPU UnivFD, statistiques FFT/DCT, embeddings Google et décision Clef via OpenRouter, retours testeurs et export CSV. Il exige une liste de comptes autorisés et un worker local ; voir [la documentation VibeDetector](app_store/VibeDetector/README.md) pour l’installation et les tests.

VibePDF est accessible sur /fr/labs/vibepdf et /en/labs/vibepdf. Son agent propose des retouches et des compositions complètes éditables, avec aperçu, confirmation et historique. L’accès public gratuit ne nécessite pas de compte dans les quotas disponibles ; BYOK est facultatif et le mode local utilise la clé locale sans limite d’essai. Voir [la documentation VibePDF](app_store/vibepdf/README.md).
