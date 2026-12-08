# Rapport analytique : détecteur d’images IA

## Résumé exécutif  
Le volume d’images synthétiques générées par IA explose (Midjourney, DALL·E, Stable Diffusion, etc.). Un outil web de détection IA d’images doit identifier aussi bien des images *totalement générées* que des images réelles partiellement éditées, tout en surpassant la concurrence. Ce système proposerait : (1) **détection IA complète/partielle** (segments forgés vs authentiques) ; (2) **attribution du générateur probable** (prédire le modèle source, ex. Stable Diffusion vs Midjourney) ; (3) **score de confiance** calibré (par ex. un intervalle [0,1] indiquant la certitude) ; (4) **option de refus de trancher** si l’image est trop incertaine. La solution combine plusieurs techniques de forensique numérique : détection de marques de provenance (C2PA/SynthID), analyse fine des pixels/fréquences (DCT, FFT, « bruit »), extraction d’empreintes visuelles via embeddings (p. ex. Gemini Embedding 2) et recherche par plus proches voisins, puis décision centralisée par un modèle de type *System One* (p. ex. Clef ou GPT-Luna). Nous décrivons ci-dessous les objectifs produits, exigences, architecture détaillée, données d’entraînement, protocoles de test, attribution et workflow humain pour cas incertains, risques fondamentaux (recombinaison JPEG, photos d’écran, etc.), plan R&D (MVP et jalons), comparaison concurrentielle et recommandations techniques (stack, API, infra). Des tableaux et diagrammes illustrent ces choix et un exemple d’interface utilisateur est fourni.

## Objectifs produit  
- **Détection complète ou localisée** : classifier chaque image comme « 100 % IA » ou « 100 % photo réelle » ou « mixte ». Dans le cas mixte, localiser et segmenter la partie générée (inpainting, collage, retouche).  
- **Attribution du générateur** : si possible, identifier le modèle ou service IA qui a produit le contenu (ex. “Stable Diffusion v2.1”). Ce peut être basé sur un apprentissage supervisé multi-classe ou sur matching d’empreintes.  
- **Score de confiance** : chaque décision (faux/réel) est accompagnée d’un score de confiance/calibré (par ex. « 85 % réel, 15 % synthétique ») pour guider la fiabilité.  
- **Option d’abstention** : si l’image est trop ambiguë (score proche de 50/50), le système peut retourner « incertain – revoir manuellement ».  
- **Traçabilité et explications** : fournir une explication ou visualisation (par ex. carte thermique de zones suspectes, ou score SynthID) pour étayer la décision.  

## Exigences fonctionnelles  
- **Interface web** : formulaire d’upload d’image(s) (JPEG, PNG, etc.) depuis le navigateur ou URL, API REST/GraphQL pour intégration.  
- **Analyse multi-modalités** : accepter images simples et métadonnées (EXIF, JSON C2PA).  
- **Résultats détaillés** : pour chaque image, indiquer « générée IA », « réelle », ou « mixte », avec score de confiance, nom hypothétique du générateur, et visualisation (ex. masquage des zones modifiées).  
- **Temps de réponse court** : l’outil doit fournir le verdict rapidement (visant <1 s par image en inférence, voir exigence non-fonctionnelle).  
- **Historique et logs** : journaliser les requêtes, permet l’audit et retours manuels en cas d’erreurs.  

## Exigences non-fonctionnelles  
- **Latence** : chaque requête d’analyse doit être rapide (<1 s). Par exemple, Cloudflare rapporte un temps médian d’inférence de ~209 ms pour son modèle Clef (vs 524 ms pour Jev). Une solution locale avec GPU (ou serveur dédié) et quantification peut atteindre ces ordres de grandeur. Les requêtes vectorielles (recherche de voisins) ont aussi de faibles latences : par ex. Qdrant offre ~4,6 ms médian pour des requêtes de vecteurs (millions d’éléments).  
- **Scalabilité** : le système doit traiter potentiellement des centaines d’images simultanément. On utilisera une architecture distribuée (par ex. microservices Docker/Kubernetes) : un service d’inférence GPU pour la détection, un service de recherche de similarité vectorielle (FAISS/Milvus/Qdrant pour le nearest neighbor des embeddings), et un orchestration (API gateway). Le design sans état (stateless) permettra d’ajouter dynamiquement des nœuds GPU.  
- **Coût** : estimation dépend de l’hébergement GPU. En prototype, on peut utiliser des instances cloud (GPU T4/V100). Le coût principal vient du calcul intensif (CNN, Transformers) et du stockage des modèles/embeddings. L’usage d’un service « decision model » cloud (ex. API Clef/GPT-Luna) impose des coûts par requête. En absence de contrainte, on prévoit un budget matériel comparable à d’autres projets IA (~100k€) pour un prototype.  
- **Vie privée** : les images d’utilisateurs ne doivent pas être stockées indéfiniment ni partagées. Idéalement, tout le traitement s’effectue en interne, et les images d’entrée sont supprimées après analyse. A minima, informer l’utilisateur des données utilisées. C2PA et autres métadonnées peuvent transporter des informations sensibles ; il faut traiter ces métadonnées avec précaution.  
- **Robustesse et sécurité** : le système doit être résistant aux entrées malveillantes (filtres anti-virus/injection) et aux manipulations adversariales (voir limites).  

## Architecture technique  

```mermaid
flowchart LR
    A[Image d'entrée] --> B[Pré-traitement (EXIF, C2PA, SynthID, métadonnées)]
    B --> C{Détection de preuves IA}
    C --> C1[SynthID/C2PA (watermarks)]
    C --> C2[Analyse Forensic Bas-niveau]
    C2 --> C21[Analyse pixel (CNN / diffusion dct/fft)]
    C2 --> C22[Analyse bruit (Noiseprint++)]
    C2 --> C23[Analyse patch (localisation)]
    B --> D[Extraction d'empreintes]
    D --> D1[Gemini Embedding 2 (multimodal)]
    D1 --> D2[Base de vecteurs/NNS (FAISS, Qdrant)]
    C1 & C21 & C22 & C2 --> E[Fusion des indices]
    D2 --> E
    E --> F[Moteur de décision structuré (Clef/OneJev/GPT-Luna)]
    F --> G[Sortie : verdict IA / réel (+ segment, attribut, confiance)]
```

Ce pipeline combine plusieurs approches complémentaires :  
- **Provenance & métadonnées** – On vérifie d’abord les métadonnées embarquées : l’**absence** de métadonnées n’indique rien de particulier, mais la présence d’un certificat C2PA signé ou d’une marque SynthID fournit une *preuve forte* de création IA. Le standard C2PA regroupe metadata signées (source, usage), tandis que **SynthID** (DeepMind/Google) insère un watermark invisible dans les pixels (détectable par Google). En résumé, si SynthID est détecté, on marque “Généré par Google AI” avec confiance très élevée, sinon on poursuit l’analyse.  
- **Analyse pixel/fréquence** – Un détecteur IA traditionnel examine les artefacts statistiques dans l’image. On applique par exemple un CNN entraîné sur le spectre fréquentiel FFT/DCT des images (selon la littérature) ou un détecteur basé sur Noiseprint (tracé de bruit). Ces pistes mettent en évidence les incohérences subtiles laissées par les générateurs (bandes de fréquences manquantes, bruit spatial atypique). Pour la détection partielle, on découpe l’image en patches et on recherche les régions potentiellement retouchées (techniques de segmentation). Un exemple est le modèle **NFA-ViT** qui apprend à “amplifier” les faibles traces de falsification via une branche *bruit* et une attention couplée. On dispose ainsi de plusieurs signaux forensiques (fréquences, bruit, etc.).  
- **Embeddings et vecteurs** – On transforme l’image en vecteur sémantique (p. ex. *Gemini Embedding 2*, modèle multimodal de Google). Ce vecteur capture le contenu de l’image (objets, scènes). On compare alors ce vecteur à une base de données d’images connues (réelles et synthétiques) via une recherche de plus proches voisins (ANN). Par exemple, la recherche dans un index Qdrant (HNSW) peut s’exécuter en ~5 ms par requête pour des millions de vecteurs. Cette comparaison peut suggérer le générateur : si l’image est très proche d’images générées par Stable Diffusion 3 dans la base, on peut étiqueter le générateur probable. De plus, le vecteur global sert de caractéristique supplémentaire pour la décision finale.  
- **Décision finale (fusion)** – Tous ces indices (SynthID, scores forensiques, distance aux images connues, métadonnées) sont agrégés pour produire le verdict. Plutôt qu’un modèle unique, on peut employer un *moteur de décision structuré* de type “System One” (classification à choix fixes), tel que **Clef** (Cloudflare) ou **OneJev**/**GPT-Luna** (OpenAI). Ces modèles évaluent en parallèle plusieurs catégories définies (ex. « IA généré / Réel / Incertain ») en retournant des probabilités calibrées. Clef, par exemple, supporte directement du multimodal (images+texte) et est optimisé pour des réponses rapides (versus Jev). De même, OpenAI a annoncé “Luna” dans son Decisions API 2026, un modèle de décision avec *espaces de sortie finis* et qui accepte du contexte image. Ces décodeurs retournent la classe gagnante et un score de confiance. Les erreurs dues à un seul détecteur sont ainsi diminuées par un vote ensembliste (technique inspirée par HEDGE, qui montre l’efficacité de combiner plusieurs sources d’information multi-échelles et multi-modèles pour la robustesse).  

## Pipeline d’entraînement et jeux de données  

- **Sources publiques** : on exploitera diverses sources d’images réelles (MS COCO, Shutterstock, etc.) et synthétiques. Un dataset utile est *AI vs Human Generated* (85 500 images) qui juxtapose paires d’images réelles de Shutterstock et de versions générées par IA. Pour les visages/manipulations de personnes, *FaceForensics++* fournit des milliers de vidéos (1000+), mais il est orienté deepfake vidéo. Pour le contenu général manipulé, le récent benchmark *BR-Gen* propose 150 000 images avec modifications localisées (objet, fond, “stuff”), générées par 5 modèles d’inpainting (LaMa, SDXL, etc.) dans un pipeline automatisé. Des alternatives : *CocoAIGenerated* (subset MS-COCO + diffusion), *OpenAI GLIDE dataset* (si disponible), ou *Kaggle RealVsFake* (~80k visages).  
- **Données propriétaires** : on pourra créer des jeux synthétiques supplémentaires. Par exemple, générer des images par Midjourney, DALL·E, Stable Diffusion (diverses versions) sur des prompts variés, puis coupler avec des images réelles similaires (sortant de CC0 ou licences). Pour la détection partielle, il faut des annotations de masque, réalisables via pipelines automatiques (ex. éditer des régions d’images réelles avec l’IA). Les données peuvent être enrichies en incluant des exemples *ambiguës* (filtrées, bruitées) pour mieux calibrer le modèle.  
- **Étiquetage** : chaque exemple doit être classé *réel vs IA* et, pour les images mixtes, un masque de zone éditée. On peut aussi étiqueter le générateur de l’IA (classes “Midjourney”, “StableDiffusion”, etc.) si on veut un classement multi-classe.  
- **Équilibrage** : le jeu de données d’entraînement doit idéalement être équilibré entre images réelles et IA (éviter le biais d’accès). On veillera aussi à couvrir une diversité de formats, résolutions et scénarios (intérieurs, extérieurs, visages, paysages, etc.).  
- **Augmentation** : appliquer des transformations réalistes pour simuler le « monde réel » : compression JPEG, recadrages, rotations, modification d’éclairage, surcompression WebP, etc. Ceci aide à rendre le détecteur robuste à la recompression et aux clichés d’écran (qui altèrent les signatures IA). Par exemple, la recompression abîme le spectre haute-fréquence où se cachent des artefacts IA, il faut donc entraîner aussi sur des images compressées.  
- **Pipeline synthétique→réel** : on peut d’abord entraîner sur un vaste corpus synthétique (où les labels sont sûrs), puis affiner sur des cas réels et mixtes (approche « synthetic-to-real »). On inclura des exemples extrêmes (faible qualité, bruité) pour évaluer les limites.  

### Exemples de jeux de données clés

| Jeu de données                 | Contenu                                                          | Taille     | Étiquettes         | Remarques                                            |
| ------------------------------ | ---------------------------------------------------------------- | ---------- | ------------------ | ---------------------------------------------------- |
| **AI vs Human Generated (Kaggle)** | Images réelles Shutterstock vs images synthétiques (divers générateurs) | 85 500     | Réel / IA         | Corpus équilibré par paires (Apache 2.0)        |
| **BR-Gen**        | Images réelles avec modifications locales (« sky », « eau », etc.) | 150 000    | Partiel (mask)    | Généré via pipeline automatisé (GAN + diffusion) |
| FaceForensics++                | Vidéos de visages réels et deepfakes (FaceSwap, Face2Face, etc.)  | ~1000 vidéos |  Réel / Deepfake   | Spécifique visages, compression H.264                   |
| **Generateur™ (interne)**      | Images générées par modèles cibles (SD, MJ, DALL·E, etc.)         | ≥100 000   |  IA (nom du modèle) | Créé maison pour augmenter diversité (SA/Shelf ou Cloud) |
| Autres publics                 | MS-COCO (80k images), ImageNet, etc.                              | large      | Réel               | Utilisés pour pré-entrainement et données réelles.   |

(*Synthèse* : les données réelles et synthétiques doivent être bien équilibrées et représentatives. Le tableau ci-dessus cite brièvement des jeux connus. Les sources primaires officielles comme des pubs académiques servent de référence pour les benchmarks de détection image.)  

## Métriques d’évaluation et protocoles de test  

- **ROC-AUC et courbes ROC** : pour la tâche binaire “IA vs réel”, on mesure l’aire sous la courbe ROC (AUC), qui résume le compromis taux de vrais positifs vs faux positifs. Par exemple, un modèle **FFT-EfficientNet+U-Net** a atteint ~85,5 % de précision et AUC ≈ 92,99 % sur un dataset COCOIA. On utilisera ces métriques globales pour comparer les modèles et seuils.  
- **Métriques de classification** : précision, rappel (sensibilité), F1-score sur la classe « IA » (ou « réel ») à différents seuils, et taux d’erreur (EER). On peut également calculer la *courbe PR* (precision-recall) si les classes sont déséquilibrées.  
- **Calibration des scores** : un bon détecteur doit fournir des probabilités bien calibrées. On peut mesurer l’erreur de calibration (ECE, Brier) pour vérifier que p(confidence)≈p(vérité). Les modèles décisionnels (Clef/GPT-Luna) sont conçus pour ce type de sortie structurée, mais il faut le vérifier (diagramme de fiabilité).  
- **Généralisation OOD** : tester le détecteur sur des images IA venant de modèles **non vus** durant l’entraînement (ou sur des transformations fortes). Par exemple, entraîner sur Midjourney/DALL·E/SD1 et tester sur SD2, DiffusionXL, etc. La chute de performance indique la robustesse *out-of-distribution*. Une bonne solution devrait garder un AUC élevé (>0.9) même sur ces nouveaux cas.  
- **Robustesse adversariale** : évaluer la sensibilité aux attaques simples (ajout de bruit, filtres) ou sophistiquées (exemple: appliquer une légère post-traitement pour tromper le détecteur). Par exemple, évaluer la détection après recompression JPEG forte, photographie d’écran, ou ajout d’un dithering.  
- **Métriques locales** : pour la détection partielle, on peut mesurer l’Intersection over Union (IoU) entre le masque prédit et le masque vrai, le score pixel-wise (accuracy) et la F-mesure spatiale. On calcule aussi la proportion d’images pour lesquelles *toute* la région IA est détectée (rappel segmentation).  
- **Workflow humain** : enfin, définir un protocole « humain dans la boucle » pour les cas ambigus. Par exemple, si le score de confiance < T (p. ex. 0,6), envoyer l’image à un expert humain pour vérification. On peut mesurer l’efficacité de ce workflow hybride en termes de précision générale et de coût humain.  

## Stratégie d’attribution et cas ambigus  
- **Attribution de générateur** : on peut entraîner un classifieur multi-classe (ou one-vs-all) sur les vecteurs d’images, où chaque classe correspond à un modèle génératif connu (Stable Diffusion, Midjourney, etc.). Alternativement, on étiquette le plus proche voisin dans la DB : si l’image est proche de celles générées par un certain modèle, on propose ce modèle. Ce score d’attribution est moins fiable (plus faible confiance) mais utile en complément de la simple détection binaire.  
- **Seuils et refus de décider** : il faut fixer des seuils de décision pour la classification binaire (« IA / réel »). Par exemple, si le score IA est entre 0.4 et 0.6, on peut renvoyer « incertain ». Ces seuils peuvent être déterminés lors de la calibration (ex : ce qui minimise la somme des faux positifs/négatifs). En cas d’ambiguïté persistante, le système doit recommander une revue manuelle.  
- **Workflow humain** : pour un usage pratique, les images rejetées ou peu sûres seraient redirigées vers un analyste ou modérateur. Ce processus garantit qu’aucune image douteuse n’est automatiquement classée sans vérification, améliorant la fiabilité globale.  

## Risques et limites fondamentales  
- **Photographie d’écran (screen photo)** : prendre en photo l’écran affichant une image IA introduit du « bruit caméra » et des artefacts (mosaïque, réflexion) qui peuvent masquer les signatures IA. Des recherches montrent que ceci réduit fortement la détectabilité par un détecteur standard.  
- **Recompression et rééchantillonnage** : soumettre une image IA à plusieurs compressions JPEG/PNG, recadrages ou redimensionnements supprime souvent les traces haute-fréquence et le watermark SynthID, rendant l’image plus difficile à distinguer d’une vraie.  
- **Filtres et retouches** : appliquer des filtres de flou, de brume, ou style artistique peut effacer les artefacts IA. Par exemple, un léger flou (Gaussian blur) ou du bruit d’encre numérique peut tromper les détecteurs de texture.  
- **Nouveaux modèles** : les générateurs évoluent rapidement. Un détecteur entraîné sur des anciennes architectures (ex. SD1) peut être balayé par un nouveau modèle plus performant. Il faut donc mettre à jour périodiquement les modèles et données d’entraînement.  
- **Limites inhérentes** : certaines images IA très haute qualité (par ex. visages hyperréalistes) peuvent être quasiment indiscernables des vraies. Inversement, certaines photos réelles (noisy, basse qualité) pourraient être faussement classifiées comme IA. Aucune méthode n’est infaillible – d’où l’importance des scores de confiance et de la revue manuelle pour les cas limites.  

## Plan de R&D et roadmap  

```mermaid
gantt
    dateFormat  YYYY-MM
    title Feuille de route projet
    section Recherche & Prototype
    Recherche initiale                 :done,    2026-10, 3mo
    Collecte & préparation données     :active,  2027-01, 3mo
    Entraînement prototype (MVP)       :crit,    2027-04, 3mo
    section Développement
    Intégration modules IA             :         2027-07, 2mo
    Développement interface & API      :         2027-09, 2mo
    section Tests & Lancement
    Tests robustesse et calibration    :         2027-11, 2mo
    Mise en production (MVP beta)      :2028-01, 1mo
    Améliorations itératives           :2028-02, 4mo
```

- **Phase de recherche (Q4 2026 – Q1 2027)** : collecte de données, revue bibliographique (forensic IA, SynthID/C2PA) et prototypage d’un modèle basique (CNN/FFT).  
- **MVP (Q2 2027)** : entraînement d’un pipeline complet (comme décrit ci-dessus) en version minimale. Validation sur un petit panel (Kaggle, BR-Gen).  
- **Intégration et interface (Q3 2027)** : développement d’une interface web (avec téléchargement et API) et d’une visualisation des résultats (scores, segments, explications).  
- **Tests finaux & déploiement (Q4 2027)** : tests de performance (latence, charge), d’authenticité et d’adversarial. Préparation au lancement public.  
- **Améliorations (2028)** : ajustements basés sur retours d’usage, mise à jour des modèles (ajout nouveaux générateurs), extension des langues et formats.  

*Ressources estimées* : une petite équipe IA (data scientists, devs full-stack, IA engineer) de 3–5 personnes. Une infrastructure GPU (Nvidia A40/V100 ou équivalent) pour entraînement, plus des serveurs de production (CPU/GPU) pour le service en ligne. En l’absence de contraintes budgétaires fixées, on prévoit plusieurs centaines de milliers d’euros/an pour R&D.  

## Comparatif concurrentiel  

| Outil / Service               | Détection d’images IA | Partiel | Attribution | API publique | Remarques clés                |
| ----------------------------- | --------------------- | ------- | ----------- | ------------ | ----------------------------- |
| **TruthScan (DeepAI)** | Oui (IA vs réel)       | Non     | Non         | SaaS/API      | Gratuit en ligne (Pro payant). Récemment acquiert *imagedetector.com* (2026). Détecte large éventail de générateurs (Midjourney, DALL·E, Gemini…). |
| **Sensity / Reality Defender** | Profils/Visages (Deepfake) | Partiel  | Non         | API (SaaS)    | Spécialisé vidéos et images de visage. Moins d’infos sur mise à jour.           |
| **Illuminarty.ai**           | Oui (IA vs réel)      | Non     | Non         | Service Web   | Outil en ligne gratuit. Données limitées publiquement, orientation pédagogie.    |
| **Hugging Face (detection)** | Modules open-source   | Non     | Non         | Bibliothèques | Ex. modèle *yatima-inc/detectgpt* ou autres. Pas de produit clé en main, tests divers. |
| **HEDGE** (recherche)        | Détection robuste (paper) | —       | —           | —            | Article CVPR 2026; implémentation non publique. Montre que l’ensemble de multiples architectures (DINOv3, CLIP, haute résolution) donne SOTA. |
| **Meta / Nvidia / Autres**     | VRéalité augmentée, DeepFake labs | Non     | —           | Externes      | (Divers projets R&D / press). Pas de produit commercial largement diffusé. |

Le tableau ci-dessus résume quelques initiatives existantes. Par exemple, DeepAI/TruthScan propose une détection générale avec interface web gratuite. Sensity/Reality Defender se focalise davantage sur les deepfakes vidéo. À notre connaissance, aucun concurrent n’offre simultanément détection totale/partielle, attribution de modèle et API rapide intégrée. Le projet BR-Gen (Xiamen Univ.) et la solution HEDGE (CVPR 2026) sont des références académiques fortes mais non accessibles directement comme services web. Notre solution vise à combiner ces avancées dans un produit cohérent et complet.

## Recommandations d’implémentation  
- **Technologies** : back-end en Python (Flask/Django) pour orchestrer l’analyse ; bibliothèques ML en PyTorch/TensorFlow pour les détecteurs CNN et embeddings. Pour Gemini Embedding 2, utiliser l’API Google Cloud (Vertex AI) ou HuggingFace (si disponible). Pour la décision, on peut utiliser le modèle Clef via un SDK cloud (ou déployer un modèle open-source Llama/Qwen pré-entraîné en classification structurée).  
- **Base de vecteurs** : utiliser FAISS (Facebook) pour des recherches rapides en local, ou Qdrant/Milvus pour une solution DB complète. Ces systèmes permettent la persistance, le filtrage par métadonnées et la montée en charge.  
- **Infrastructure** : hébergement cloud conseillé (AWS/GCP/Azure) avec GPU pour l’inférence (min. 1 GPU par instance pour support simultané) et CPU pour API. Déploiement conteneurisé (Docker/Kubernetes) pour scalabilité. CDN pour frontend.  
- **APIs et intégration** : exposer une API RESTful (authentification via jeton) retournant JSON structuré (labels, scores, URI segments). Prévoir un SDK ou wrapper client pour faciliter l’usage par d’autres services.  
- **Privacy by design** : implémenter un traitement “on-the-fly” : une fois l’analyse terminée, supprimer l’image. Utiliser des flux d’image chiffrés (HTTPS). Ne stocker que des métadonnées ou extraits nécessaires (pas les pixels). Considérer l’option d’un mode offline (self-host) pour les clients nécessitant confidentialité maximale.  
- **Protection des données** : suivre le principe du moindre privilège : ex. si on stocke une base d’images réelles (ex. COCO), veiller à respecter licences. Pour les vecteurs, n’inclure que des vignettes ou hashes d’images publiques.  

## Exemples d’UX et sorties  

*Figure : exemple d’interface utilisateur (DeepAI)* – Une application typique guide l’utilisateur en trois étapes : (1) téléverser ou prendre une photo, (2) l’outil analyse l’image en quelques secondes, (3) affichage du résultat (ici « 1 % vraisemblablement réel » avec barre de confiance). Notre interface proposerait un affichage similaire : au téléchargement, une animation de chargement, puis un verdict clair accompagné d’un score. Par exemple, après analyse on pourrait afficher **« 92 % générée par IA (Stable Diffusion) »** ou **« 5 % de chance d’être synthétique »**, ainsi qu’une surimpression bicolore indiquant les régions suspectes.  

*Figure : interface d’analyse en cours (DeepAI)* – Durant l’analyse (étape 2/3), le système peut montrer visuellement les différentes étapes (extraction d’empreintes, diffusion, etc.), pour l’utilisateur un indicateur visuel de progression.  

*Figure : exemple de verdict (DeepAI)* – En sortie (étape 3/3), le score de confiance est précisé avec texte et diagramme. Notre prototype affichera, par exemple, un pourcentage IA vs réel et éventuellement le nom probable du générateur (ex. un petit logo ou texte « Générateur : **Stable Diffusion v2.1** (score 87 % confiances) »). Nous inclurons aussi un lien « en savoir plus » ouvrant une explication technique simplifiée (ex. « artefacts hautes fréquences détectés »). Chaque élément de l’UX sera conçu pour la clarté et la pédagogie vis-à-vis de l’utilisateur, comme requis.

---

**Sources et références :** Nous nous appuyons sur de nombreuses sources académiques et industrielles récentes. Par exemple, le standard C2PA et la watermark SynthID permettent la traçabilité des images. Des articles arXiv 2026 décrivent des méthodes de détection fondées sur FFT/CNN, ainsi que des ensembles de données de référence (BR-Gen 150k). Le modèle multimodal **Gemini Embedding 2** (Google DeepMind, 2023) sert de point de départ pour la vectorisation des images. Enfin, les nouveaux modèles de « décision AI » (Clef de Cloudflare, Luna d’OpenAI) offrent des solutions clé en main pour agréger les signaux. Les illustrations DeepAI sont montrées à titre d’exemple (DeepAI/TruthScan fournit un détecteur en ligne gratuit). Les citations ci-dessus permettent de vérifier ces éléments techniques dans la littérature.  

