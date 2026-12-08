# VibeDetector — MVP privé

## État de la qualité après le premier essai

Le premier essai utilisateur du 8 octobre 2026 porte sur sept images déclarées
générées par IA : aucune n’a été détectée comme générée. Les sept verdicts
enregistrés sont indéterminés ; quatre sont accompagnés d’un score central
UnivFD faible et du message trompeur « penche vers une photographie réelle ».
Le corpus de références est vide. Ce test invalide l’efficacité attendue sur
ces cas, même si les tests techniques et les appels API fonctionnent.

Le message a été supprimé et un faible score ne peut plus produire de verdict
« réelle ». Cette correction évite une conclusion injustifiée ; elle ne
constitue pas une amélioration démontrée de la détection. Les images ne sont
pas conservées : leur réévaluation exige les fichiers originaux. La prochaine
approche doit être comparée sur ces mêmes images à une lecture visuelle
indépendante, sans communiquer les scores UnivFD au modèle de comparaison.

## Essais sur cet ordinateur

Avec Node.js 24 et les modèles installés, lancer `npm run dev:vibedetector`,
puis ouvrir `http://127.0.0.1:3037/fr/labs/vibedetector`. Ce lancement démarre
Next et le worker CPU, génère leur secret de communication en mémoire et
réutilise la variable serveur partagée `OPENROUTER_API_KEY` de `.env.local` ou
de l’environnement. Aucune seconde clé n’est nécessaire.

En développement sur localhost : aucun compte, aucune liste d’emails et aucun
quota quotidien. Les résultats et retours locaux appartiennent au testeur
local et sont exportables en CSV. Envoyer des photos classiques, des générations
et des retouches dont l’origine est connue, puis renseigner cette origine après
chaque analyse. Le moteur traite une image à la fois ; les limites de format et
taille restent nécessaires à son fonctionnement. Les appels OpenRouter restent
facturés selon la clé existante. Le corpus de référence est facultatif pour
commencer les essais.

Le mode sans compte est réservé à `NODE_ENV=development` et aux requêtes
localhost, sans provenance de proxy externe. Il n’est jamais actif en production.

## Accès privé en production

Page FR/EN : `/fr/labs/vibedetector` et `/en/labs/vibedetector`. L’accès exige
un compte kayaXstudio vérifié dont l’email figure dans `VIBEDETECTOR_TESTER_EMAILS`.
Sans `VIBEDETECTOR_ENABLED=true`, la page retourne 404 et les API restent fermées.
La carte Labs apparaît uniquement aux testeurs autorisés. Le MVP n’est pas dans
le sitemap et ses pages/API sont `noindex` et `no-store`.

## Moteurs réels

- Métadonnées en premier sur le fichier original : XMP IPTC DigitalSourceType
  et manifeste C2PA actif, lu avec la sortie JSON standard de `c2patool`.
  Une déclaration explicite de génération/retouche produit un résultat
  `basis=metadata`, sans score pixel inventé et sans appel OpenRouter (coût 0).
  L’interface indique « déclarée dans le fichier » ; une déclaration non signée
  ou un signataire non approuvé sont signalés. Les noms d’outils EXIF restent
  des indices seulement. Sans déclaration explicite, le traitement
  expérimental ci-dessous reste actif.
- UnivFD : backbone OpenAI CLIP ViT-L/14 + tête officielle du commit
  `030495aea3300a8b54c0ec37ec7fe1dd7e63c619`, exécutés sur CPU. Prétraitement
  identique à l’évaluation officielle : crop central 224, normalisation CLIP,
  pas de redimensionnement CLIP préalable. Neuf crops régionaux sur les images
  d’au moins 672 px de côté ; un seul sur les petites images.
- FFT/DCT, résidu de bruit et discontinuités JPEG : statistiques descriptives.
- Gemini Embedding 2 : entrée image par `POST /api/v1/embeddings` OpenRouter.
  Comparaison cosinus à un corpus explicitement étiqueté, limité à 1000 images.
- Clef : `POST https://openrouter.ai/api/alpha/decisions`, question `choice`,
  état multimodal contenant une partie `text` (indices JSON) et une partie
  `image_url` (copie visuelle). Aucun remplacement silencieux par un autre modèle.
  Les embeddings image de 768 dimensions et les décisions Clef avec image ont
  été vérifiés par des appels réels le 8 octobre 2026 ; cela vérifie le contrat
  d’API et ne mesure pas la précision de détection.
- EXIF/XMP : seule une synthèse limitée est exposée, sans identité, coordonnées,
  commentaires ni XML brut. C2PA via le binaire open source `c2patool`. Un manifeste présent
  n’est jamais assimilé à de l’IA. Une déclaration explicite de création IA
  est distinguée de la confiance `Trusted` dans la signature et son identité.
  Les ingrédients et actions de retouche ne sont pas
  assimilés à une génération de toute l’image. Sans binaire, le résultat
  précise que C2PA n’a pas été vérifié. Aucun détecteur SynthID n’est simulé.

Les scores sont **non calibrés**. Les quatre hypothèses sont réelle, générée,
retouchée ou indéterminée. Le verdict « réelle » est désactivé depuis l’échec
du premier essai ; les photos d’apparence réelle restent d’origine indéterminée.
Les seuils expérimentaux sont dans `fusion.ts` :
accord fort Clef/local requis ; les voisins sémantiques ne forcent pas un
verdict. La carte affiche des régions issues de crops, pas une segmentation
validée. Les cadres couvrent uniquement les crops de 224 pixels examinés, pas
les cellules complètes de la grille. Pour les panoramas extrêmes, les petits
côtés de l’échantillon statistique sont portés à 8 pixels afin de garder des
mesures finies. L’objectif de couverture de 80 % reste à mesurer lors des essais.
Noiseprint++/TruFor et NFA-ViT ne sont pas intégrés : leurs licences/dépendances
ne permettent pas encore de confirmer un usage produit.

## Installation locale

Le lecteur local détecte automatiquement `.data/vibedetector-tools/c2patool.exe`
sous Windows (ou `c2patool` sous Linux), sinon utiliser `VIBEDETECTOR_C2PATOOL`.
Sur cet ordinateur, la version officielle v0.28.2 a été installée, archive
SHA256 `64ffece01fe6407f239e07e9fa5b4a335f8d4b01e326b09cab97e4c26891cc95`.
Téléchargement gratuit depuis les releases de `contentauth/c2patool` ; conserver
ses licences MIT/Apache-2.0. La lecture désactive le téléchargement de manifestes
distants et les requêtes OCSP. L’absence de métadonnées ne prouve jamais une photo réelle.

Node.js 24 (comme GmailVibe), Python 3.10–3.12, git, environ 2 Go de disque pour modèles/environnement et RAM
disponible pour CLIP sont nécessaires. L’installation utilise des logiciels et
poids ouverts, sans abonnement. Mesurer la mémoire et la latence sur le VPS
avant activation ; le service limite le calcul à une analyse simultanée.

```powershell
python -m venv .data/vibedetector-venv
.data/vibedetector-venv/Scripts/python.exe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
.data/vibedetector-venv/Scripts/python.exe -m pip install -r app_store/VibeDetector/worker/requirements.txt
.data/vibedetector-venv/Scripts/python.exe app_store/VibeDetector/worker/download_models.py
```

Sous Linux, utiliser `.data/vibedetector-venv/bin/python`. Renseigner dans
`.env.local` :

```dotenv
OPENROUTER_API_KEY= # clé réelle, serveur uniquement
VIBEDETECTOR_ENABLED=true
VIBEDETECTOR_TESTER_EMAILS= # emails des comptes vérifiés autorisés
VIBEDETECTOR_WORKER_TOKEN= # secret aléatoire d’au moins 32 caractères
VIBEDETECTOR_WORKER_URL=http://127.0.0.1:3015
VIBEDETECTOR_MODELS_DIR=.data/vibedetector-models
```

Générer le secret avec `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
Puis lancer dans deux terminaux :

```powershell
node --env-file=.env.local scripts/vibedetector-worker.mjs
npm run dev
```

La page autorisée indique si le moteur ou la clé n’est pas configuré. Le worker
écoute uniquement sur `127.0.0.1`, exige le secret pour chaque requête et ne
télécharge aucun modèle à l’exécution. `VIBEDETECTOR_PYTHON` permet de choisir
un autre exécutable Python.

## Corpus de référence

Créer hors du répertoire public un manifeste JSON avec uniquement des images
dont l’origine et les droits sont connus. Équilibrer les photos caméra et les
images générées, varier les sujets ; garder les images d’évaluation séparées.
Les vecteurs de l’image exacte analysée sont exclus par SHA256. Cette exclusion
ne détecte pas les duplications par recompression ; conserver les variantes
d’une même image dans le même lot.

```json
[
  {"file":"photos/photo.jpg","label":"real","source":"photo équipe 001","rights":"photo personnelle, accord du propriétaire"},
  {"file":"images/generation.png","label":"generated","source":"génération contrôlée 001","rights":"droits d’utilisation vérifiés"}
]
```

```powershell
node --env-file=.env.local --conditions=react-server --import tsx scripts/vibedetector-references.ts chemin/manifest.json
```

L’indexation consomme OpenRouter pour les embeddings. Elle ne conserve que les
vecteurs, étiquettes, empreintes, sources et déclaration de droits dans SQLite.
Elle est explicite et n’est jamais déclenchée par le retour utilisateur. Sans
corpus, le MVP fonctionne mais signale l’absence de références représentatives.

## Données, limites et exploitation

Les images restent en mémoire, avec un fichier temporaire supprimé si C2PA est
activé. Une copie JPEG sans EXIF (1536 px maximum) est transmise à OpenRouter ;
les conditions de conservation du fournisseur s’appliquent. Le serveur ne
journalise ni pixels ni erreurs brutes des fournisseurs. SQLite conserve le
SHA256, compte testeur, résultat, scores bruts et retour pendant 30 jours.
Installer le timer de purge pour appliquer cette durée même sans trafic.
L’export CSV est limité aux résultats du compte connecté et neutralise les
formules de tableur. Les retours ne sont pas des données d’entraînement.

En production, par défaut : 50 analyses/jour au total, 20 par testeur, une à la fois. En local, aucun quota quotidien. Les
tentatives échouées restent comptées pour empêcher le contournement du quota.
Chaque analyse utilise au maximum un appel embedding et un appel Clef, sans
retry automatique. Ces plafonds bornent le nombre d’appels, pas un montant
monétaire garanti ; compléter par une limite de crédits sur la clé OpenRouter.
Les sources ne publient pas toujours le coût réel : dans ce cas `costUsd=null`.
Les limites nginx d’upload existantes de 6 Mo suffisent pour le fichier 5 Mo.

Sur VPS, placer venv et modèles dans `/var/lib/kayaxstudio/vibedetector/`,
configurer `VIBEDETECTOR_PYTHON`, `VIBEDETECTOR_MODELS_DIR`,
`VIBEDETECTOR_DB_PATH=/var/lib/kayaxstudio/vibedetector.sqlite` et les secrets
dans le fichier d’environnement partagé. Installer le service
`deploy/kayaxstudio-vibedetector.service` et le timer de purge fournis après
vérification des ressources. Next doit autoriser 300 s sur cette route ; pour
nginx ajouter un `proxy_read_timeout 310s` à `/api/vibedetector/analyze` en
conservant les autres restrictions de la configuration. Aucun déploiement
automatique ni changement d’abonnement n’est réalisé par les scripts.

## Vérification

```powershell
node --conditions=react-server --import tsx deploy/test-vibedetector.ts
python -m unittest discover -s app_store/VibeDetector/worker -p "test_*.py"
npm run typecheck
```

Le test navigateur `npm run test:vibedetector:browser` exige Playwright
(`KAYAX_PLAYWRIGHT_MODULE` peut désigner son chemin installé). Il utilise
une base temporaire, un compte synthétique et des fournisseurs simulés,
puis enregistre les aperçus desktop/mobile dans `.data/vibedetector-preview`.
Le smoke test `worker/smoke_model.py` exécute réellement UnivFD sur CPU après
téléchargement des poids ; il vérifie le fonctionnement, pas la précision.

Le test TypeScript simule les fournisseurs pour vérifier formats, fusion,
quotas, isolation des comptes et erreurs ; il ne mesure aucune précision IA.
Pour mesurer la qualité, tester des photos personnelles à origine connue,
des générations et retouches contrôlées, puis leurs variantes compressées.
Exporter les résultats. Après ce retour terrain, figer un lot indépendant et
comparer aux outils publics et commerciaux accessibles gratuitement.

Références : [UnivFD](https://github.com/WisconsinAIVision/UniversalFakeDetect),
[OpenAI CLIP](https://github.com/openai/CLIP) (licences MIT, attribution à
conserver avec les modèles), [embeddings OpenRouter](https://openrouter.ai/docs/api_reference/embeddings),
[Clef](https://openrouter.ai/cloudflare/clef),
[schéma image Clef](https://developers.cloudflare.com/workers-ai/models/clef/schema-input.json).
