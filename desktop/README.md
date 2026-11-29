# kayaXstudio Desktop

Le store Windows et TestMe se construisent et se publient séparément. Le store vérifie le catalogue et les paquets avec une clé publique Ed25519 intégrée à son installateur. Les versions publiées d’un paquet sont immuables et les nouveaux paquets compatibles apparaissent après actualisation du catalogue.

Le catalogue est public et l’installation ne réserve aucun essai. Les outils locaux s’ouvrent sans compte. L’entraînement gratuit de TestMe est décompté à l’émission du jeton Gemini Live. Les entraînements suivants se font avec un compte vérifié et sa clé Google AI Studio. Les fonctions Gemini de OneForAllVideo demandent aussi une clé personnelle.

[Maquette Google Stitch du store](https://stitch.withgoogle.com/projects/7366298912736221174/screens/b31a6fdd1cf942b882e40c73e6e1756a)

## Construire une version

Dans le dépôt web, installer les dépendances du site, puis celles de `desktop`. Utiliser Node 24 pour le site et la compilation, puis configurer `KAYAX_DESKTOP_SIGNING_KEY` avec le **chemin** de la clé privée correspondant à `trust/public.pem`. Conserver cette clé dans le coffre de publication. La clé privée n’entre dans aucun binaire.

Depuis `desktop`, lancer `npm run dist:release`, `npm run release:prepare` puis `npm run release:stage-site` sous Windows. `npm run dist` produit un installateur de test local. Si le ZIP Electron est déjà en cache, passer son dossier à Electron Builder avec `--config.electronDist=CHEMIN_DU_CACHE`. Pour un certificat Authenticode de kayaXstudio accessible sur le poste de publication, configurez Electron Builder et renseignez l’empreinte approuvée du certificat dans `KAYAX_DESKTOP_WINDOWS_SIGNER_THUMBPRINT`. La préparation pour le site vérifie l’éditeur, la chaîne de confiance Windows et l’horodatage.

Pour [Azure Artifact Signing](https://learn.microsoft.com/fr-fr/azure/artifact-signing/quickstart), utiliser un profil **Public Trust** après validation de l’identité. Accorder le rôle **Artifact Signing Certificate Profile Signer** au compte de compilation. Avec Electron Builder 26, renseigner `win.azureSignOptions` dans la configuration de publication. Les paramètres `endpoint`, `codeSigningAccountName`, `certificateProfileName` et `publisherName` viennent du profil approuvé. L’authentification utilise les variables Azure Entra prévues par [Electron Builder 26](https://www.electron.build/v26/docs/features/code-signing/code-signing-win/). Pour `release:stage-site`, renseigner `KAYAX_DESKTOP_WINDOWS_ARTIFACT_SIGNING_EKU` avec l’EKU propre au profil Public Trust approuvé et `KAYAX_DESKTOP_WINDOWS_SIGNER_SUBJECT` avec le sujet X.509 du signataire. Ce contrôle accepte les renouvellements quotidiens du certificat de ce profil. [Gestion des certificats Azure](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-certificate-management)

`release:stage-site` prépare `public/downloads/desktop`. Déployer ce répertoire avec la release du site. Nginx sert ce répertoire directement. Pour ajouter un agent ensuite, transférer son paquet avant de remplacer atomiquement `catalog.json` au même emplacement. Conserver les paquets référencés jusqu’à la mise en ligne du nouveau catalogue. Le moteur distribué consulte `https://kayaxstudio.com/downloads/desktop/catalog.json`. La page publique vérifie la présence du catalogue et de l’installateur sur le disque du serveur.

Pour publier uniquement des mises à jour d’applications sans nouveaux fichiers de moteur ou de modèle, lancer `npm run release:prepare -- --apps-only --no-default --inherit=CATALOGUE_ACTUEL` en ajoutant `--testme` ou les dossiers des autres paquets à publier. Le dossier hérité doit contenir le catalogue signé et ses fichiers `.kaya`. Vérifier les nouvelles versions sur le Store déjà distribué, téléverser les nouveaux paquets et basculer le catalogue en dernier. L’installateur et les ressources externes sont distribués à leur emplacement existant.

## Intégrer une application développée ailleurs

Fournir un dossier de distribution autonome avec du HTML, CSS, JavaScript et ses ressources locales. Construire les dépendances en amont dans le projet de l’application. Ajouter un `manifest.json` sur le modèle de [TestMe](agents/vibetest/manifest.json). Utiliser un identifiant stable en minuscules, une version à trois nombres, un point d’entrée HTML, `kind: "agent"` ou `kind: "app"` et des noms, descriptions et catégories en français et en anglais.

Les agents s’ouvrent dans leur propre fenêtre Chromium isolée. Les ressources sont chargées depuis le paquet. Le moteur transmet la langue via le paramètre `lang`. Le manifeste peut déclarer `microphone` pour un produit vocal et `network` pour autoriser des origines HTTPS précises, également utilisables en WSS. Le serveur de l’agent gère son accès et sa politique CORS. Le relais `vibetest-api` est réservé à TestMe et donne accès à ses opérations de préparation, d’entretien et de bilan. Une nouvelle capacité native demande une permission délimitée dans le moteur et une version minimale correspondante.

Les nouveaux agents qui utilisent Gemini doivent relier leur API au contrôle d’accès du compte côté serveur. Les clés du studio et les clés personnelles restent sur le serveur. Le paquet utilise des jetons temporaires ou un relais adapté à ses opérations.

Envoyer le dossier prêt à publier à l’équipe qui signe le catalogue. Lancer `npm run release:prepare -- CHEMIN_DU_PAQUET` depuis `desktop` en passant tous les dossiers tiers à inclure dans le catalogue. TestMe et VoiceMe sont inclus par défaut. Publier les fichiers signés produits dans `release/`. Une application continue à être distribuée sous le même identifiant quand sa version change.

## Parcours VoiceMe

VoiceMe nécessite kayaXstudio Desktop 1.5.0 et Windows x64 avec AVX2. L’installation de l’agent depuis le store télécharge et vérifie le modèle de la langue du store et le moteur Windows Pocket TTS avant de rendre le bouton Ouvrir disponible. Prévoir environ 227 Mo. La seconde langue, disponible dans VoiceMe, ajoute environ 219 Mo à la demande. L’application ouvre et génère un WAV sans Internet après installation. La désinstallation retire les modèles et le moteur. Une case permet aussi de supprimer les profils vocaux des deux langues.

Pour préparer une release, l’opérateur récupère les poids officiels de clonage après avoir accepté les conditions du modèle avec le compte du studio. Depuis `desktop`, exécuter `npm run voiceme:models` avec une authentification Hugging Face locale ou un jeton de lecture dans `KAYAX_VOICEME_HF_TOKEN`. Si les poids ont été téléchargés depuis le navigateur connecté du studio, exécuter `npm run voiceme:models -- --import <fr|en> <fichier> <sha256>` pour chaque langue, avec l’empreinte publiée sur Hugging Face pour la révision épinglée dans `engine/voiceme-assets.mjs`.

Conserver `desktop/.local/voiceme-models` avec les attestations d’origine ou pointer `KAYAX_VOICEME_MODELS_DIR` vers ce dossier. Les étapes de release publient les ressources sous `models/voiceme/` et inscrivent leurs empreintes dans le paquet signé. Le poste client n’utilise aucun jeton Hugging Face.

Pour ajouter VoiceMe à une publication, fournir à `npm run release:prepare -- --inherit=CHEMIN_DU_CATALOGUE_ACTUEL` une copie locale du catalogue signé et des fichiers qu’il référence. L’assemblage conserve les paquets existants et refuse de remplacer une version publiée par un contenu différent. Le nouvel installateur, les paquets et les ressources de modèle doivent être en place avant l’activation du nouveau catalogue.

Pocket TTS est un modèle de Kyutai sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). VoiceMe adapte les configurations aux chemins locaux et distribue les poids sans modification. [Modèle et conditions Kyutai](https://huggingface.co/kyutai/pocket-tts)

La voix se crée depuis 10 à 30 secondes d’un enregistrement personnel. Le profil par langue reste dans les données VoiceMe du compte Windows et se supprime depuis VoiceMe. Les prises de travail et les rendus temporaires sont effacés après chaque traitement. Les WAV enregistrés restent à l’emplacement choisi.

Pour essayer la rédaction Gemini en développement privé, définir `KAYAX_VOICEME_DRAFTS=1` côté site et côté Electron, démarrer Next en développement sur une adresse de boucle locale, puis configurer `KAYAX_DESKTOP_SOURCE` vers cette adresse. La route utilise `gemini-3.5-flash-lite` avec les clés locales Gemini et requiert des extraits de sources pour l’actualité. Les paquets exécutés par un installateur de production affichent l’éditeur de texte et la synthèse locale.

`npm run test:voiceme:windows` vérifie sous Electron qu’un échec du téléchargement laisse l’agent non installé et l’essai disponible. Pour vérifier le clonage jusqu’à l’export WAV, fournir le dossier des poids officiels d’une langue via `KAYAX_VOICEME_TEST_MODEL_DIR`, le ZIP Pocket TTS via `KAYAX_VOICEME_TEST_RUNTIME_ZIP` et le WAV autorisé du locuteur via `KAYAX_VOICEME_TEST_REFERENCE_WAV`. Utiliser `KAYAX_TEST_ELECTRON` si l’exécutable Electron vient d’un cache local.

## Vérifier le parcours

- Avec Node 24, lancer `npm run preview -- --public` depuis `desktop` pour ouvrir le Store React avec le catalogue public signé et un profil Windows dédié. Pour un catalogue signé local, lancer `npm run preview` avec `KAYAX_DESKTOP_RELEASE` pointant vers son dossier. `KAYAX_PREVIEW_ELECTRON` permet de sélectionner un exécutable Electron local.
- `npm run build:renderer` compile le thème Astryx et l’interface React dans `ui`. `npm run typecheck:renderer` vérifie les types après la compilation du thème. Les polices et les couvertures sont chargées depuis le lanceur.
- `npm test` valide les signatures, l’intégration d’un paquet indépendant, le cache et la désinstallation.
- `npm run test:windows` ouvre Electron avec un profil vierge, installe TestMe, simule une session audio et un bilan, puis retire l’agent. Préparer une release signée au préalable. `KAYAX_TEST_CATEGORY` sélectionne `job-interview` (par défaut), `business-pitch` ou `social-me`. Utiliser `KAYAX_TEST_ELECTRON` pour indiquer un exécutable Electron extrait du cache si nécessaire.
- Depuis la racine du dépôt, `node --import tsx --test deploy/test-testme-feedback.ts` vérifie la bascule du bilan, l’annulation de la requête restante, la limite d’attente et la validation des citations.
- Pour le test de publication, utiliser un profil Windows vierge et les URLs publiques. Télécharger l’installateur, installer TestMe, effectuer un entretien en français et un en anglais, puis valider la transition du premier essai offert à une clé personnelle avec un compte de test. Le test local automatisé utilise un service et une source audio simulés.

Le thème Astryx utilise Barlow Condensed pour les titres et Geist pour la lecture. Les couvertures originales sont conservées dans `ui/assets`. Leur brief ImageGen commun privilégie les aplats de couleur, l’encrage noir et la trame imprimée des comics de super-héros, avec des motifs propres à chaque produit et une composition lisible en vignette. TestMe montre un micro de diffusion, VoiceMe une voix qui se propage, VibePDF des feuilles en mouvement et OneForAllVideo une pellicule en diagonale.

L’aperçu de TestMe utilise une [forme d’onde animée](ui/waveform.js) dessinée avec Canvas. Pendant l’entretien, l’indicateur de niveau réagit au signal réel du micro. Les transitions et la parallaxe tiennent compte du réglage système de réduction des animations.

## Parcours TestMe

1. Le store vérifie le catalogue, puis installe le paquet TestMe à la demande. Son identifiant `vibetest` permet de mettre à jour une installation VibeTest existante. Les opérations serveur et les clés d’avis et de télémétrie conservent aussi leurs identifiants.
2. L’utilisateur choisit Job Interview, Business Pitch ou SocialMe. Dans Job Interview, il peut renseigner un poste ou un lien d’offre HTTPS et joindre un CV PDF, DOCX ou TXT. TestMe lit les CV contenant du texte sur le PC et transmet un extrait au serveur. Les scans PDF de 5 Mo au plus peuvent être lus par Gemini. Pour un scan plus lourd, fournir une version avec texte sélectionnable, un DOCX ou un TXT. Business Pitch adapte les questions du jury au stade et à la description du projet. SocialMe propose quatre situations et trois niveaux de difficulté.
3. Après autorisation de Windows, l’agent ouvre le micro et demande un jeton Gemini Live de courte durée au serveur. Il utilise Gemini 3.8 Live, avec Gemini 3.1 Flash Live Preview en secours. Le démarrage invité peut essayer la deuxième clé du studio sur une erreur de quota. La reconnexion réutilise la clé choisie pour la session. L’essai gratuit est partagé entre les trois catégories et décompté à l’émission du jeton. Les entraînements suivants nécessitent un compte vérifié et sa clé Google AI Studio.
4. L’agent envoie l’audio à Gemini Live, joue la voix de l’interlocuteur et affiche la transcription. Il tente de restaurer la conversation en cas de coupure et arrête la capture à la fermeture de la fenêtre ou à la fin de la session.
5. La préparation d’entretien et le bilan essaient Gemini 3.8 Flash, 3.7 Flash, 3.6 Flash, 3.5 Flash puis 3.5 Flash-Lite. Google redirige 3.7 Flash vers 3.8 Flash et 3.5 Flash vers 3.6 Flash. Après confirmation d’un quota journalier épuisé, le serveur saute les appels sur la clé et le modèle concernés jusqu’au délai annoncé par Google, alias compris. Pour le bilan, le premier secours démarre si la tentative initiale échoue ou dépasse quatre secondes. Les secours suivants démarrent après un échec récupérable. Le serveur vérifie que les citations figurent dans les réponses du candidat quel que soit le modèle utilisé. La préparation invitée privilégie la clé principale et le bilan invité privilégie la deuxième clé. Le premier bilan validé est affiché. Au bout de 28 secondes de génération sans résultat, le candidat peut relancer le bilan depuis la même session. Les éléments de préparation expirent 35 minutes après la préparation ou, si l’entraînement démarre, 35 minutes après son démarrage.

La police Geist est distribuée avec sa [licence SIL Open Font License](https://kayaxstudio.com/downloads/desktop/geist-license.txt).


## VibePDF pour Windows

Depuis le dépôt web, exécuter `node scripts/vibepdf-assets.mjs` pour préparer PDFium, PDF.js et Tesseract. Depuis `desktop`, lancer `npm run build:vibepdf`. Le dossier `.local/vibepdf-<version>` contient le paquet AnythingPDF à signer. Utiliser `release:prepare` avec `--no-default`, `--inherit=CHEMIN_DU_CATALOGUE_PUBLIC` et le dossier du paquet pour reprendre le catalogue existant. Vérifier le paquet avec `node tests/vibepdf-windows-smoke.mjs` en configurant `KAYAX_DESKTOP_RELEASE` sur la release signée. Pour mettre à jour TestMe dans le même catalogue, ajouter `--testme` à la commande `release:prepare -- --no-default --inherit=CHEMIN_DU_CATALOGUE_PUBLIC` et passer le dossier AnythingPDF si les deux paquets doivent être publiés ensemble.

Dans une version de développement Electron, le chat privé exige `KAYAX_VIBEPDF_PRIVATE_CHAT=1` et `KAYAX_DESKTOP_SOURCE` sur un serveur HTTP de boucle locale. Démarrer ce serveur avec `VIBEPDF_LOCAL_MODE=true` et les clés Gemini du projet. L’installateur distribué propose l’édition locale, l’OCR et l’export Windows.

Sur le VPS, construire la nouvelle release Linux à partir du lien de production courant avec seulement la page Desktop et la route d’accès Desktop. Vérifier le build et les téléchargements en canari. Mettre l’installateur et le nouveau paquet en place avant d’activer le catalogue signé hérité. Conserver la release courante et le catalogue précédent pour un retour arrière.
# OneForAllVideo

Le dossier Windows x64 est produit par `studio/package-oneforallvideo.ps1` dans le dépôt Editing_agent. Préparer des distributions portables de FFmpeg et FFprobe, de Python avec SQLite FTS5, LanceDB et faster-whisper, et les poids Whisper. Inclure les licences et les sources correspondantes des binaires redistribués. Le script vérifie les dépendances avant d’assembler le runtime.

Dans `desktop`, exécuter `npm run build:oneforallvideo -- PORTABLE`. Pour préparer un catalogue de test, utiliser `npm run release:prepare -- --no-default --inherit=CATALOGUE_ACTUEL --oneforallvideo-runtime=PORTABLE .local/oneforallvideo-1.0.0`. Les fichiers du runtime et leurs empreintes sont associés au paquet signé. Le premier appel Gemini demande la clé personnelle du compte kayaXstudio.

Configurer `KAYAX_TEST_ONEFORALLVIDEO_PROFILE` avec le chemin d’un profil Windows de recette qui contient le paquet signé et son moteur complet. `npm run test:oneforallvideo:windows` redémarre le Store avec un catalogue inaccessible, ouvre l’éditeur depuis « Mes applications » et mesure le délai jusqu’à la fenêtre Windows. Le test vérifie aussi le message du Store lorsqu’un raccourci pointe vers une installation incomplète.
