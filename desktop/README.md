# kayaXstudio Desktop

Le store Windows et TestMe se construisent et se publient séparément. Le store vérifie le catalogue et les paquets avec une clé publique Ed25519 intégrée à son installateur. Les versions publiées d’un paquet sont immuables et les nouveaux paquets compatibles apparaissent après actualisation du catalogue.

Le catalogue et l’installation restent accessibles sans compte. Un seul essai invité est partagé entre TestMe, AnythingFile et VoiceMe. Il est décompté à l’émission du premier jeton Gemini Live, à la première réponse de l’agent PDF, au premier export PDF réalisé sans l’agent ou à la première génération audio valide. Une demande PDF peut comporter plusieurs étapes, avec un export inclus dans la même fenêtre. Un compte vérifié est ensuite requis. OneForAllVideo exige un compte vérifié dès l’ouverture. TestMe et le chat AnythingFile après l’essai, ainsi que les fonctions Gemini de OneForAllVideo, nécessitent une clé Google AI Studio personnelle.

Lorsqu’un compte vérifié sans clé ouvre une application qui propose Gemini, Desktop affiche un dialogue avec accès au guide de configuration et la possibilité de continuer sans Gemini. Une action Gemini sans clé ouvre aussi le dialogue de configuration.

Desktop envoie l’empreinte hachée de l’installation Windows aux routes de contrôle d’accès. Le serveur ne conserve qu’une empreinte protégée par le secret de signature existant. Réinstaller Desktop ou effacer son profil ne réinitialise pas l’essai sur la même installation Windows. Le contrôle d’accès nécessite Internet. Déployer le serveur compatible avec la politique d’essai avant de distribuer le nouvel installateur. Conserver la base de comptes et le secret de signature lors des mises à jour.

[Maquette Google Stitch du store](https://stitch.withgoogle.com/projects/7366298912736221174/screens/b31a6fdd1cf942b882e40c73e6e1756a)

## Construire une version

### Téléchargements macOS et Linux

La première édition macOS et Linux propose TestMe. Les clients utilisent le même catalogue signé. Le téléchargement des mises à jour de Desktop se fait sur la page publique.

Sur un hôte natif avec Node 24, utiliser `npm ci` puis `npm run dist:linux -- --x64` ou `--arm64`. Installer `rpm` pour la cible Fedora. Sur macOS, `npm run dist:mac -- --x64` ou `--arm64` produit un DMG de validation. Pour publier un DMG, utiliser `scripts/distribute-mac.sh` sur macOS avec un certificat Developer ID Application et un accès de notarisation. Le workflow `Desktop packages` active le job signé sur `desktop-v<version>` et lit `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `MAC_NOTARY_KEY_BASE64`, `MAC_NOTARY_KEY_ID`, `MAC_NOTARY_ISSUER` et la variable `MAC_TEAM_ID` dans l’environnement `desktop-macos-release`.

Sur une machine propre, vérifier l’installation, le retour du lien `kayaxstudio://` et le parcours TestMe en français et en anglais. Vérifier le micro et la reprise après validation de compte. Sous Linux, le test `xvfb-run -a node tests/installed-linux-smoke.mjs /usr/bin/kayaxstudio-desktop` couvre le paquet `.deb` installé avec le bac à sable actif.

Rassembler les fichiers de distribution validés dans un dossier dédié et exécuter `npm run release:prepare-downloads -- DOSSIER` sur le poste de publication avec `KAYAX_DESKTOP_SIGNING_KEY`. Préparer les installateurs dans la nouvelle release du site et vérifier leur SHA-256 contre le manifeste signé. Publier `downloads.json` après les installateurs. Conserver les noms versionnés déjà publiés et changer la version de Desktop pour tout nouveau contenu. Le site charge le manifeste et la clé `desktop/trust/public.pem` à chaque requête. En cas de retrait, restaurer le manifeste précédent et redémarrer la version précédente du site si nécessaire.

### Téléchargements Windows

À partir de la 1.7.6, Desktop vérifie les nouvelles versions en arrière-plan. Une fois l’installateur téléchargé et vérifié, l’utilisateur choisit « Redémarrer pour mettre à jour ». Les applications ouvertes et les opérations en cours doivent être terminées avant le redémarrage. Depuis une version antérieure, lancer une fois le nouvel installateur depuis le site.

Après la compilation de l’installateur final, exécuter `npm run release:prepare-update -- DOSSIER_DE_L_INSTALLATEUR` avec la clé de publication Ed25519. La commande écrit `desktop-update.json` dans le même dossier. `release:stage-site` contrôle le manifeste et l’installateur avant de préparer la distribution Authenticode. Pour le canal de téléchargement direct, téléverser l’installateur versionné avant de publier atomiquement `desktop-update.json` dans `/downloads/desktop/`. Chaque mise à jour lie le numéro de version, la taille et le SHA-256 de l’installateur à cette signature de publication.

Dans le dépôt web, installer les dépendances du site, puis celles de `desktop`. Utiliser Node 24 pour le site et la compilation. Sur le poste Windows de publication, la clé privée du Store se trouve dans `%LOCALAPPDATA%\kayaXstudio-Release\desktop-signing.pem`. Dans PowerShell, configurer son chemin avant de signer.

```powershell
$env:KAYAX_DESKTOP_SIGNING_KEY = Join-Path $env:LOCALAPPDATA 'kayaXstudio-Release/desktop-signing.pem'
```

Les scripts vérifient que la clé correspond à `trust/public.pem`. La clé privée reste sur le poste de publication et seules les signatures sont distribuées. La signature Ed25519 du catalogue et du manifeste de mise à jour fonctionne localement, sans Azure.

Depuis `desktop`, lancer `npm run dist:release`, `npm run release:prepare-update`, `npm run release:prepare` puis `npm run release:stage-site` sous Windows. `npm run dist` produit un installateur de test local. Si le ZIP Electron est déjà en cache, passer son dossier à Electron Builder avec `--config.electronDist=CHEMIN_DU_CACHE`. Pour un certificat Authenticode de kayaXstudio accessible sur le poste de publication, configurez Electron Builder et renseignez l’empreinte approuvée du certificat dans `KAYAX_DESKTOP_WINDOWS_SIGNER_THUMBPRINT`. La préparation pour le site vérifie l’éditeur, la chaîne de confiance Windows et l’horodatage.

Pour [Azure Artifact Signing](https://learn.microsoft.com/fr-fr/azure/artifact-signing/quickstart), utiliser un profil **Public Trust** après validation de l’identité. Accorder le rôle **Artifact Signing Certificate Profile Signer** au compte de compilation. Avec Electron Builder 26, renseigner `win.azureSignOptions` dans la configuration de publication. Les paramètres `endpoint`, `codeSigningAccountName`, `certificateProfileName` et `publisherName` viennent du profil approuvé. L’authentification utilise les variables Azure Entra prévues par [Electron Builder 26](https://www.electron.build/v26/docs/features/code-signing/code-signing-win/). Pour `release:stage-site`, renseigner `KAYAX_DESKTOP_WINDOWS_ARTIFACT_SIGNING_EKU` avec l’EKU propre au profil Public Trust approuvé et `KAYAX_DESKTOP_WINDOWS_SIGNER_SUBJECT` avec le sujet X.509 du signataire. Ce contrôle accepte les renouvellements quotidiens du certificat de ce profil. [Gestion des certificats Azure](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-certificate-management)

`release:stage-site` prépare `public/downloads/desktop`. Déployer ce répertoire avec la release du site. Nginx sert ce répertoire directement. Pour ajouter un agent ensuite, transférer son paquet avant de remplacer atomiquement `catalog.json` au même emplacement. Conserver les paquets référencés jusqu’à la mise en ligne du nouveau catalogue. Le moteur distribué consulte `https://kayaxstudio.com/downloads/desktop/catalog.json`. La page publique vérifie la présence du catalogue et de l’installateur sur le disque du serveur.

Pour publier uniquement des mises à jour d’applications sans nouveaux fichiers de moteur ou de modèle, lancer `npm run release:prepare -- --apps-only --no-default --inherit=CATALOGUE_ACTUEL` en ajoutant `--testme` ou les dossiers des autres paquets à publier. Le dossier hérité doit contenir le catalogue signé et ses fichiers `.kaya`. Vérifier les nouvelles versions sur le Store déjà distribué, téléverser les nouveaux paquets et basculer le catalogue en dernier. L’installateur et les ressources externes sont distribués à leur emplacement existant.

### Mises à jour des applications installées

Depuis Desktop 1.10.0, le Store compare chaque application installée au catalogue au démarrage, à chaque actualisation et toutes les quatre heures. Une version plus récente affiche une fenêtre « Mise à jour de … disponible » avec la version installée, la nouvelle version et les nouveautés. Une mise à jour facultative propose « Plus tard » et n’est plus annoncée pour cette version. Pour rendre une mise à jour obligatoire, ajouter `--min-version=IDENTIFIANT:X.Y.Z` à `npm run release:prepare`. Une copie installée plus ancienne ne s’ouvre alors qu’après la mise à jour, et la fenêtre ne propose plus « Plus tard ». Les nouveautés viennent du champ facultatif `releaseNotes` (`fr` et `en`, 300 caractères au plus) du `manifest.json`. Hors ligne, l’application installée reste utilisable sauf si le dernier catalogue connu l’a déclarée obsolète. Une application ouverte n’est jamais interrompue : TestMe affiche un bandeau et le Store propose la mise à jour à sa fermeture. Le relais TestMe envoie `X-KayaX-App-Version` et le serveur répond `426 APP_UPDATE_REQUIRED` sous `TESTME_MIN_VERSION`, ce qui ouvre la même fenêtre.

## Intégrer une application développée ailleurs

Fournir un dossier de distribution autonome avec du HTML, CSS, JavaScript et ses ressources locales. Construire les dépendances en amont dans le projet de l’application. Ajouter un `manifest.json` sur le modèle de [TestMe](agents/vibetest/manifest.json). Utiliser un identifiant stable en minuscules, une version à trois nombres, un point d’entrée HTML, `kind: "agent"` ou `kind: "app"` et des noms, descriptions et catégories en français et en anglais.

Les agents s’ouvrent dans leur propre fenêtre Chromium isolée. Les ressources sont chargées depuis le paquet. Le moteur transmet la langue via le paramètre `lang`. Le manifeste peut déclarer `microphone` pour un produit vocal et `network` pour autoriser des origines HTTPS précises, également utilisables en WSS. Le serveur de l’agent gère son accès et sa politique CORS. Le relais `vibetest-api` est réservé à TestMe et donne accès à ses opérations de préparation, d’entretien et de bilan. Une nouvelle capacité native demande une permission délimitée dans le moteur et une version minimale correspondante.

Les nouveaux agents qui utilisent Gemini doivent relier leur API au contrôle d’accès du compte côté serveur. Les clés du studio et les clés personnelles restent sur le serveur. Le paquet utilise des jetons temporaires ou un relais adapté à ses opérations.

Envoyer le dossier prêt à publier à l’équipe qui signe le catalogue. Lancer `npm run release:prepare -- CHEMIN_DU_PAQUET` depuis `desktop` en passant tous les dossiers tiers à inclure dans le catalogue. TestMe et VoiceMe sont inclus par défaut. Publier les fichiers signés produits dans `release/`. Une application continue à être distribuée sous le même identifiant quand sa version change.

## Parcours VoiceMe

VoiceMe 1.0.2 nécessite kayaXstudio Desktop 1.7.9 et Windows x64 avec AVX2. À l’installation, le Store vérifie le modèle Pocket TTS, son moteur Windows et le vérificateur Whisper partagé par les deux langues. Prévoir environ 290 Mo au total. La seconde langue ajoute environ 219 Mo à la demande. VoiceMe synthétise puis vérifie le WAV sur le PC après le contrôle d’accès en ligne. Une omission suspecte déclenche une seconde génération du passage. Chaque langue conserve un profil et demande une confirmation avant le remplacement. La désinstallation retire les modèles et les exécutables. Une case permet de supprimer aussi les deux profils vocaux.

Pour préparer une release, l’opérateur récupère les poids officiels de clonage après avoir accepté les conditions du modèle avec le compte du studio. Depuis `desktop`, exécuter `npm run voiceme:models` avec une authentification Hugging Face locale ou un jeton de lecture dans `KAYAX_VOICEME_HF_TOKEN`. Si les poids ont été téléchargés depuis le navigateur connecté du studio, exécuter `npm run voiceme:models -- --import <fr|en> <fichier> <sha256>` pour chaque langue, avec l’empreinte publiée sur Hugging Face pour la révision épinglée dans `engine/voiceme-assets.mjs`.

Conserver `desktop/.local/voiceme-models` avec les attestations d’origine ou pointer `KAYAX_VOICEME_MODELS_DIR` vers ce dossier. L’opérateur prépare le vérificateur et le traitement de débit avec `npm run voiceme:quality` sous Windows, avec Visual Studio 2022 Build Tools et CMake. Définir `KAYAX_VOICEME_CMAKE` si CMake n’est pas dans le PATH. Les étapes de release publient les ressources sous `models/voiceme/` et inscrivent leurs empreintes dans le paquet signé. Le poste client n’utilise aucun jeton Hugging Face.

Pour mettre à jour VoiceMe, fournir à `npm run release:prepare -- --inherit=CHEMIN_DU_CATALOGUE_ACTUEL --voiceme` une copie locale du catalogue signé et des fichiers qu’il référence. L’assemblage conserve les autres paquets et refuse de remplacer une version déjà publiée par un contenu différent. Le nouvel installateur, les paquets et les ressources de modèle doivent être en place avant l’activation du nouveau catalogue.

Pocket TTS est un modèle de Kyutai sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). VoiceMe adapte les configurations aux chemins locaux et distribue les poids sans modification. [Modèle et conditions Kyutai](https://huggingface.co/kyutai/pocket-tts)

La voix se crée depuis 10 à 30 secondes d’un enregistrement personnel. Le profil par langue reste dans les données VoiceMe du compte Windows et se supprime depuis VoiceMe. Les prises de travail et les rendus temporaires sont effacés après chaque traitement. Les WAV enregistrés restent à l’emplacement choisi.

Pour essayer la rédaction Gemini en développement privé, définir `KAYAX_VOICEME_DRAFTS=1` côté site et côté Electron, démarrer Next en développement sur une adresse de boucle locale, puis configurer `KAYAX_DESKTOP_SOURCE` vers cette adresse. La route utilise `gemini-3.5-flash-lite` avec les clés locales Gemini et requiert des extraits de sources pour l’actualité. Les paquets exécutés par un installateur de production affichent l’éditeur de texte et la synthèse locale.

`npm run test:voiceme:windows` vérifie sous Electron qu’un échec du téléchargement laisse l’agent non installé et l’essai disponible. Pour vérifier le clonage jusqu’à l’export WAV, fournir le dossier des poids officiels d’une langue via `KAYAX_VOICEME_TEST_MODEL_DIR`, le ZIP Pocket TTS via `KAYAX_VOICEME_TEST_RUNTIME_ZIP` et le WAV autorisé du locuteur via `KAYAX_VOICEME_TEST_REFERENCE_WAV`. Utiliser `KAYAX_TEST_ELECTRON` si l’exécutable Electron vient d’un cache local.

## Vérifier le parcours

- Avec Node 24, lancer `npm run preview -- --public` depuis `desktop` pour ouvrir le Store React avec le catalogue public signé et un profil Windows dédié. Pour un catalogue signé local, lancer `npm run preview` avec `KAYAX_DESKTOP_RELEASE` pointant vers son dossier. `KAYAX_PREVIEW_ELECTRON` permet de sélectionner un exécutable Electron local.
- `npm run build:renderer` compile le thème Astryx et l’interface React dans `ui`. `npm run typecheck:renderer` vérifie les types après la compilation du thème. Les polices et les couvertures sont chargées depuis le lanceur.
- `npm test` valide les signatures, l’intégration d’un paquet indépendant, le cache, la désinstallation et les règles de mise à jour.
- `npm run test:windows:local` rejoue le test Windows de TestMe sur les sources actuelles avec une release de test signée par une clé jetable. `npm run test:app-update:windows` vérifie la fenêtre de mise à jour : facultative avec « Plus tard », obligatoire à l’ouverture, hors ligne, publication pendant une session ouverte et application tierce. Ces deux commandes demandent Node 24.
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

Depuis le dépôt web, exécuter `node scripts/vibepdf-assets.mjs` pour préparer PDFium, PDF.js et Tesseract. Depuis `desktop`, lancer `npm run build:vibepdf`. Le dossier `.local/vibepdf-<version>` contient le paquet AnythingFile à signer. Utiliser `release:prepare` avec `--no-default`, `--inherit=CHEMIN_DU_CATALOGUE_PUBLIC` et le dossier du paquet pour reprendre le catalogue existant. Vérifier le paquet avec `node tests/vibepdf-windows-smoke.mjs` en configurant `KAYAX_DESKTOP_RELEASE` sur la release signée. Pour mettre à jour TestMe dans le même catalogue, ajouter `--testme` à la commande `release:prepare -- --no-default --inherit=CHEMIN_DU_CATALOGUE_PUBLIC` et passer le dossier AnythingFile si les deux paquets doivent être publiés ensemble.

AnythingFile 1.1 utilise le moteur Desktop 1.8. Pour préparer une release Windows x64, renseigner `ANYTHINGPDF_RUNTIME_ARCHIVES` avant le build et la signature. Ce dossier contient un `versions.json` dont les clés correspondent aux huit modules ci-dessous et une archive ZIP par module. Chaque archive contient `LICENSES.txt` à sa racine, avec les licences et la provenance des exécutables, bibliothèques et poids distribués.

| Archive | Contenu |
| --- | --- |
| `documents.zip` | `python/python.exe` de CPython 3.12 x64, `bin/resvg.exe`, `bin/qpdf.exe` avec ses DLL, `site/` avec Pillow, pillow-heif, pypdf, pypdfium2, ReportLab, openpyxl, defusedxml, python-docx, NumPy et OpenCV headless |
| `media.zip` | `bin/ffmpeg.exe` et `bin/ffprobe.exe`, avec x264, VP9, LAME, Opus et Vorbis |
| `office.zip` | Convertisseur open source x2t sous `converter/`, ressources du SDK, polices et DLL Windows de prise en charge fournies dans le dossier du convertisseur, et Pandoc sous `bin/pandoc.exe` |
| `ocr.zip` | `site/` avec tesserocr 2.11 Windows x64 pour CPython 3.12, modèles `eng.traineddata`, `fra.traineddata` et `osd.traineddata` dans `tessdata/` |
| `vision.zip` | `site/` avec ONNX Runtime, `models/` avec `u2netp.onnx`, `face-yunet.onnx`, `realesrgan-x2.onnx` et `realesrgan-x4.onnx` à dimensions d’entrée dynamiques |
| `layout.zip` | `site/` avec Docling, python-docx et python-pptx, `models/` avec les artefacts locaux de structure de page et de tableau de Docling |
| `translation.zip` | `site/` avec Argos Translate, `models/` avec les paquets `translate-fr_en-1_9` et `translate-en_fr-1_9` décompressés, chacun avec le poids MiniSBD correspondant à la langue source (`minisbd/fr.onnx` ou `minisbd/en.onnx`) |
| `signature.zip` | `site/` avec pyHanko, Factur-X et SaxonC HE, OpenJDK sous `java/` et le JAR autonome de veraPDF sous `verapdf/verapdf.jar` |

Le build génère `runtimes.json` dans le paquet. Les archives sont copiées à l’identique au moment de signer et de préparer le site. Au premier traitement, le Store télécharge automatiquement le moteur requis, vérifie sa taille et son empreinte, puis le prépare dans ses propres données. Le chat affiche la progression et permet d’annuler la demande.

Windows peut préparer les archives avec `node scripts/anythingpdf-zip-runtimes.mjs SOURCE ARCHIVES`. Organiser `SOURCE` en huit sous-dossiers portant les noms des modules et y placer `versions.json`. Les deux poids officiels Real-ESRGAN peuvent être convertis au format attendu avec `python scripts/anythingpdf-export-upscalers.py DOSSIER_POIDS` dans un environnement contenant PyTorch CPU, Spandrel et ONNX.

Pour préparer `office/`, prendre le convertisseur Windows x64 du [SDK Document Builder 10.0.0](https://github.com/ONLYOFFICE/DocumentBuilder/releases/tag/v10.0.0), identifié par le SHA-256 `a3313b65ea5503d1460295914e4406f8cae766745d8696de49912730692f783f`. Conserver `x2t.exe`, ses DLL, `DoctRenderer.config`, `cmap.bin`, les données ICU et les répertoires `fonts/`, `sdkjs/`, `dictionaries/` et `empty/` dans `converter/`. Ajouter les trois DLL x64 `msvcp140.dll`, `vcruntime140.dll` et `vcruntime140_1.dll` du dossier redistribuable `Microsoft.VC143.CRT` de Visual Studio à côté de l’exécutable. Fournir dans l’archive les avis de licence et les références vers les sources des versions distribuées.

Pour Factur-X, joindre le PDF/A-3 de la facture et son XML. L’agent peut produire le PDF/A-3b à partir du document Office d’origine avant l’assemblage. La validation contrôle le PDF/A-3 avec veraPDF et le XML avec le schéma et les règles métier du profil. En développement, configurer `ANYTHINGPDF_JAVA` et `ANYTHINGPDF_VERAPDF_JAR` pour ces opérations.

Pour un essai développeur sans archives, les traitements utilisent le Python et FFmpeg du poste. Les variables `ANYTHINGPDF_PYTHON`, `ANYTHINGPDF_FFMPEG`, `ANYTHINGPDF_FFPROBE`, `ANYTHINGPDF_RESVG`, `ANYTHINGPDF_QPDF`, `ANYTHINGPDF_OFFICE` et `ANYTHINGPDF_PANDOC` permettent de définir les chemins des binaires. En développement, `ANYTHINGPDF_OFFICE_FONTS` pointe vers le cache produit par `x2t.exe -create-allfonts CACHE converter/fonts`. Le Store prépare ce cache automatiquement. Avec les dépendances OCR et `TESSDATA_PREFIX` configurées, lancer `node --test desktop/tests/anythingpdf-tools.test.mjs` depuis la racine. Le parcours Store se teste avec `node desktop/tests/anythingpdf-chat-windows.mjs` après construction du paquet.

Dans l’application empaquetée, le chat AnythingFile passe par le relais vers le serveur kayaXstudio. La demande, le contexte PDF pertinent et une capture si l’utilisateur la joint peuvent être transmis à Gemini. Le plan est prévisualisé et les modifications sont appliquées sur le PC. En développement Electron, le chat de test exige `KAYAX_VIBEPDF_PRIVATE_CHAT=1` et `KAYAX_DESKTOP_SOURCE` sur un serveur HTTP de boucle locale. Pour le test privé, démarrer ce serveur avec `VIBEPDF_LOCAL_MODE=true` et les clés Gemini du projet.

Sur le VPS, construire la nouvelle release Linux à partir du lien de production courant avec seulement la page Desktop et la route d’accès Desktop. Vérifier le build et les téléchargements en canari. Mettre l’installateur et le nouveau paquet en place avant d’activer le catalogue signé hérité. Conserver la release courante et le catalogue précédent pour un retour arrière.
# OneForAllVideo

Le dossier Windows x64 est produit par `studio/package-oneforallvideo.ps1` dans le dépôt Editing_agent. Préparer des distributions portables de FFmpeg et FFprobe, de Python avec SQLite FTS5, LanceDB et faster-whisper, et les poids Whisper. Inclure les licences et les sources correspondantes des binaires redistribués. Le script vérifie les dépendances avant d’assembler le runtime.

Dans `desktop`, exécuter `npm run build:oneforallvideo -- PORTABLE`. Pour préparer un catalogue de test, utiliser `npm run release:prepare -- --no-default --inherit=CATALOGUE_ACTUEL --oneforallvideo-runtime=PORTABLE .local/oneforallvideo-1.0.0`. Les fichiers du runtime et leurs empreintes sont associés au paquet signé. Le premier appel Gemini demande la clé personnelle du compte kayaXstudio.

Configurer `KAYAX_TEST_ONEFORALLVIDEO_PROFILE` avec le chemin d’un profil Windows de recette qui contient le paquet signé et son moteur complet. `npm run test:oneforallvideo:windows` redémarre le Store avec un catalogue inaccessible, ouvre l’éditeur depuis « Mes applications » et mesure le délai jusqu’à la fenêtre Windows. Le test vérifie aussi le message du Store lorsqu’un raccourci pointe vers une installation incomplète.
