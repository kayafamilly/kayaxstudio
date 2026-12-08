# VibePDF — conception autonome et édition locale

Le PDF est traité dans un worker PDFium 2.15.1. PDF.js assure l’affichage et une vérification indépendante du rendu et du texte. Le chat propose une composition entière, une retouche ou une recherche locale. Une seule confirmation ajoute le résultat à l’historique.

## Traitements de fichiers dans AnythingFile Desktop

Depuis le chat Windows, joindre des fichiers, choisir un dossier ou utiliser le PDF ouvert et les résultats précédents. Le plan peut enchaîner plusieurs opérations dans une même demande. Les outils manuels permettent d’appliquer la même opération à un fichier ou à un lot. Les résultats vérifiés sont exportés dans un nouveau dossier.

Gemini prépare le plan à partir de la demande et des noms et tailles des fichiers. Les moteurs open source traitent les documents, images, tableaux, vidéos et pistes audio sur le poste. Le Store télécharge les moteurs nécessaires à la première utilisation et vérifie leurs empreintes. Les mots de passe PDF et de certificat se saisissent dans le formulaire local de l’opération. [Modules et essais Windows](../../desktop/README.md)

## Parcours livré

1. Ouvrir un PDF et décrire le résultat voulu. Un clic ou un glissement précise la cible ; les outils manuels restent facultatifs.
2. Pour une conception complète, inventorier toutes les pages concernées et construire un registre de contenu non tronqué. L’agent dispose d’une page libre : blocs de positions et largeurs différentes, taille/couleur/alignement par bloc, illustrations vectorielles à l’échelle de la page et panneaux colorés derrière le texte. La composition locale utilise les métriques réelles des polices ; le contraste est contrôlé sur le fond effectivement présent sous chaque bloc.
3. Vérifier les identifiants, la version, chaque bloc de texte, les objets graphiques, les dimensions, la lisibilité, les débordements et les collisions. Demander jusqu’à deux corrections à l’agent si nécessaire. Refuser un résultat qui reste invalide.
4. Afficher l’aperçu. Une nouvelle instruction affine cette proposition visible ; une zone peut être sélectionnée directement dans l’aperçu. Des suppressions ou changements de contenu explicitement demandés peuvent être préparés avant le redesign, dans la même transaction.
5. Confirmer, annuler ou comparer à l’état précédent. Annuler/Rétablir fonctionnent aussi après export. L’original est conservé indépendamment de l’historique récent.

Le PDF exporté contient du texte Noto intégré et des objets PDF natifs. Il peut être réimporté et réédité. Les modifications de pages explicites sont prises en charge ; la conception seule conserve le nombre et les dimensions des pages.

Une composition de zone peint son fond réel dans les limites sélectionnées. Le contraste est donc contrôlé sur le fond réellement exporté. Un texte ou un objet de premier plan qui traverse ces limites, ou une annotation qui chevauche la zone, provoque un refus avant mutation ; les annotations extérieures restent en place. Les anciennes décorations entièrement contenues dans la zone sont remplacées. Les mots ordinaires trop larges déclenchent d’abord une réduction de taille jusqu’au plancher de 9 points, puis un diagnostic de débordement ; les longues URL peuvent toujours être réparties sur plusieurs lignes sans perdre de caractères.

Les demandes explicites d’asymétrie, de grande illustration et de refus d’une grille de cartes sont transmises par l’agent comme exigences contrôlables indépendamment de sa proposition graphique. Un grand trait ou une icône agrandie ne suffisent pas au contrôle d’une scène composée. Ces contrôles géométriques ne constituent pas un jugement esthétique. L’ancien compilateur de colonnes reste compatible avec les propositions précédentes, mais le concepteur produit désormais directement des cadres et des dessins libres.

## Repagination dans l’agent privé

Une consigne de refonte du document avec un nouveau nombre de pages, un format papier ou une orientation distincte active une composition sur de nouvelles pages. Par exemple, « Recompose tout en quatre pages A5 paysage ». Le moteur place les blocs sur les pages de sortie et contrôle à la réouverture les textes, les dimensions et les objets déplacés. Le comparateur permet de retrouver un élément sur sa page d’origine et dans la proposition. Une modification de contenu demandée apparaît dans la proposition, avec le texte avant et après pour une retouche textuelle ciblée.

Les scans et pages mixtes sont relus en local. La revue demande de confirmer ou corriger les mots incertains et les chiffres avant la composition. Elle permet aussi de garder un fragment ou une page entière sous forme d’image. Les grilles simples dont les cellules peuvent être isolées restent groupées avec leurs valeurs éditables. Une grille ambiguë reste une image. Les liens HTTP(S), mailto et les destinations PDF directes sont repositionnés si le bloc source peut être identifié sans ambiguïté. Les liens complexes, annotations non prises en charge, formulaires interactifs et signatures numériques peuvent entraîner un refus de cette refonte.

La limite est de douze pages en entrée et en sortie. Une demande trop dense ou incompatible avec ces limites laisse le document original disponible. Le paquet Windows public garde son parcours local. La nouvelle composition est validée dans le mode privé.

## Scans et cas difficiles

OCR français/anglais local, rendu limité à 2 400 pixels, sans service OCR externe ni cache OCR persistant. Seule la page difficile est reconstruite. Les textes reconnus et isolables deviennent éditables ; les graphismes et lignes imbriquées restent des images locales. Tous les pixels résiduels sont conservés dans des régions graphiques, sans génération d’image. Les incertitudes et pertes d’interactivité des liens/annotations sont annoncées avant confirmation et conservées lors des affinements.

L’initialisation Tesseract et la reconnaissance sont hébergées dans un worker supervisé, avec une limite de deux minutes. Annuler termine cet arbre de workers même si l’initialisation n’a pas rendu de résultat. Les erreurs de démarrage et les expirations ont des messages FR/EN dédiés. Le chargement partagé de police peut également être abandonné par la demande sans laisser de rejet non géré.

Les formulaires interactifs sont refusés pour une conception complète. Les fonds texturés, clips internes, ressources graphiques ambiguës et reconnaissances incertaines ne permettent pas de garantir une édition native parfaite. Un échec laisse le document précédent intact. Une retouche visuelle n’est jamais présentée comme un caviardage sécurisé.

Limites de conception : 12 pages concernées, 30 Mo, 120 000 caractères, 2 000 blocs, 6 minutes par demande. La conception historique à pagination constante conserve les blocs sur leur page d’origine. Le regroupement et la qualité esthétique restent soumis à la vérification humaine ; les contrôles structurels ne prouvent pas une qualité supérieure à celle des concurrents.

## Confidentialité et accès

PDF, historique, images importées et signatures dessinées restent dans la mémoire de l’onglet. Aucun octet d’image ou de signature n’est joint aux requêtes agent. Le texte, le style et la géométrie du périmètre demandé sont transmis à Gemini ; une conception entière transmet donc le texte de toutes les pages concernées. Une capture requiert une activation explicite ; elle est désactivée après introduction d’une image privée ou d’une signature.

L’accès public utilise les clés studio : 3 demandes/visiteur/jour, 10/IP/jour, budget partagé de 500 000 jetons réservés/jour. Une panne rembourse le crédit visiteur, sans effacer les tentatives fournisseur ni le compteur anti-abus IP. Édition locale, signature et export restent disponibles. BYOK facultatif via Labs ; une session personnelle révoquée ne bascule pas automatiquement sur les clés studio. Les sessions publiques durent 24 h. Les compteurs de plus de 30 jours sont purgés au prochain accès.

En local, `VIBEPDF_LOCAL_MODE=true`, accès loopback direct et clé Gemini serveur activent l’usage sans limite d’essai VibePDF. Pour les appels studio, le routage peut utiliser `GEMINI_API_KEY_Fallback` si `GEMINI_API_KEY` est refusée. Après un délai dépassé, un autre modèle passe avant la deuxième clé du modèle lent. Une session personnelle utilise sa clé enregistrée. `VIBEPDF_MODELS` permet d’imposer une liste de quatre modèles maximum.

Les préférences et indisponibilités temporaires sont suivies séparément pour le chat court et la conception structurée : une réponse de chat ne remet pas en tête un modèle qui échoue à concevoir. Un quota 429 est partagé entre ces deux usages pour la même clé et le même modèle. Une conception dispose de 150 secondes de routage fournisseur dans la limite globale de six minutes ; aucun identifiant secret n’est journalisé.

## Exécution et preuves

Utiliser Node 24, compatible avec le module SQLite installé. Les commandes du lanceur placent uniquement les caches et temporaires VibePDF dans `D:\VibePDF`. Les jonctions `.next-vibepdf-d-*` pointent vers D ; code et dépendances partagés restent dans le dépôt.

```powershell
npm run dev:vibepdf
npm run typecheck:vibepdf
npm run test:vibepdf:design
npm run test:vibepdf:design:provider
npm run test:vibepdf:autonomous
npm run test:vibepdf:autonomous:live
npm run build:vibepdf
```

Les tests navigateur utilisent Playwright (`KAYAX_PLAYWRIGHT_MODULE` peut fournir son chemin absolu). Les contrôles Poppler utilisent `VIBEPDF_PDFTOPPM`. Les artefacts et rapports sont sous `D:\VibePDF\tmp` ; aucun PDF personnel n’est écrasé. Les réponses agent simulées sont distinguées des appels Gemini réels dans les rapports.

`build:vibepdf` compile exclusivement les routes VibePDF et leurs imports partagés réels dans un instantané sous `D:\VibePDF\builds\production-*`. Les autres routes des labs ne sont pas incluses. Le layout, les styles, les workers, les ressources locales PDF/OCR et les contrôles TypeScript sont conservés ; aucune erreur de typage n'est ignorée. Webpack résout les dépendances partagées entre les disques C et D. `build-report.json` contient le résultat et les empreintes des sources ; `current.json` n'est mis à jour qu'après succès.

`npm run start:vibepdf` sert ce dernier build réussi sur `127.0.0.1:3029` (ou `-- --port 3031` pour conserver le serveur de développement). Les variables locales sont chargées depuis le dépôt sans copier les fichiers secrets dans l'instantané. Par défaut, les données de compte/quota de cette instance restent dans `D:\VibePDF\data\accounts.sqlite` ; un `KAYAX_ACCOUNT_DB_PATH` explicite est respecté. Ce build conserve les appels aux services de compte partagés du site, mais n'embarque pas leurs pages ni celles des autres projets.

Pendant la collecte des routes, les bases utilisées sont exclusivement temporaires dans l'instantané de build, avec un seul worker pour éviter les verrous d'initialisation SQLite. Les bases du site ne sont pas utilisées par cette phase. Une base neuve sans schéma Better Auth produit un diagnostic de schéma absent ; la connexion aux comptes partagés nécessite son service configuré et migré.

Le build isolé du 19 octobre est réussi, contrôles TypeScript inclus. Sa version `next start` a passé le parcours autonome (11 contrôles) et les tests OCR FR/EN (8 contrôles), avec export réel et historique. Les pages et l'API de session locale répondent en HTTP 200, sans limite d'essai locale. `D:\VibePDF\builds\current.json` référence le build et son `production-validation.json`. Ces tests emploient des réponses agent simulées et les vrais moteurs PDF/OCR locaux ; ils ne constituent pas un nouvel essai Gemini réel.

Un premier benchmark comparatif réel est disponible dans `D:\VibePDF\benchmarks\review-20261018-j8cNfH\verdict.html` et `verdict.json`. Le même CV fictif (25 informations), son scan et les mêmes consignes sont utilisés. Sejda réussit la suppression native manuelle ; Acropea réussit cette suppression par chat dans PDF.js, refuse la recomposition entière et produit un export de scan blanc dans deux moteurs. VibePDF réussit la recomposition native en deux colonnes (25/25 informations, 36 objets texte éditables, 9 tracés, aucune image) et conserve l’apparence du scan corrigé. Le scan garde toutefois une couche OCR non éditable, avec seulement 17/24 informations exactement extractibles : son édition native complète n’est pas validée.

Ce résultat démontre un avantage sur ces demandes Acropea, pas une supériorité sur les meilleurs concurrents. Acrobat et Foxit n’ont pas été exécutés avec compte/essai ; PDFgear Desktop n’a pas été testé. Canva a été importé et inspecté avec une session gratuite existante, sans soumission d’une recomposition autonome. RedesignPDF demande une connexion pour générer et annonce un export image. Ces restrictions ne sont jamais comptées comme des échecs techniques. La qualité esthétique reste modeste ; la promesse d’une conception autonome sans limites n’est pas validée. Les premiers essais et les corrections de méthode sont conservés.

## Conception éditoriale et tracés originaux

Pour une demande illustrée portant sur des pages structurées, l'agent compose des groupes de lecture (titre et paragraphes liés) dans des bandes et cellules de proportions libres. Le compilateur calcule les coordonnées, les gouttières et les panneaux colorés ; les rubriques ne sont plus coupées entre des cadres éloignés. Les titres déduits de la taille de police sont reconnus même si l'inventaire les classe initialement en corps de texte. Les pages peu structurées conservent le canvas libre.

L'illustration éditoriale est désormais dessinée avec des contours originaux, sans dépendre du vocabulaire de dix motifs. Le modèle décrit uniquement des commandes géométriques M/L/H/V/C/Q/Z dans un repère local ; aucun SVG complet, script, URL ou balise n'est accepté. Les courbes sont échantillonnées et ajustées avec leurs proportions physiques, puis deviennent des tracés PDF natifs rééditables. Les réservations vides et les assemblages de quelques formes simples restent refusés. Une limite de complexité ne constitue pas une appréciation artistique.

Une revue éditoriale distincte examine le plan et peut déclencher deux révisions automatiques avant l'aperçu. Elle ne voit aucun pixel et ne remplace pas une inspection visuelle. Les défauts de conservation, de placement et de texte sont vérifiés par les moteurs locaux ; un refus final laisse le PDF intact, avec un message FR/EN et la demande conservée. Les compositions d’une seule page créées par bandes peuvent agrandir leur typographie selon la place réellement mesurée, sans déplacer les cadres ni changer le texte. Les documents multipages conservent l’échelle typographique choisie par le modèle afin de ne pas donner des tailles incohérentes aux paragraphes de même niveau. Cette adaptation est bornée et les anciens plans manuels conservent leurs tailles.

Les tentatives de conception, de critique et de révision réservent chacune leur budget. Un brouillon valide n'est pas régénéré lorsqu'un modèle de revue est indisponible ; la bascule essaie la revue sur les autres routes disponibles. Les clés et leurs quotas restent séparés. Les alias Gemini redirigeant vers le même modèle ne servent plus de faux secours. Les illustrations privilégient les modèles Flash complets avant le secours Lite ; une configuration explicite reste respectée.

Les preuves finales de cette campagne sont référencées par `D:\VibePDF\benchmarks\latest-editorial-proof.json`. Les appels Gemini réels, les refus intermédiaires, les rejeux de plans enregistrés et l'inspection visuelle doivent être distingués. Ni une note de la revue IA ni un test interne réussi ne prouvent une supériorité sur tous les concurrents.

## Première itération : illustrations et retours utilisateurs du 19 octobre 2026

La conception peut produire des scènes vectorielles liées aux identifiants du contenu : dix objets reconnaissables, leurs dimensions, positions et connexions sont choisis par l'agent puis développés localement en tracés PDF éditables. Le dessin vectoriel libre reste possible. Une illustration ample ne peut plus être validée par trois formes géométriques génériques. Références de contenu, limites de page et collisions scène/texte sont contrôlées ; les traits secondaires visent un contraste de 3:1 sur leurs fonds clairs ou sombres. Ces critères structurels ne garantissent pas une qualité artistique professionnelle.

La preuve avant/après est dans `D:\VibePDF\benchmarks\creative-improvement-20261019-kt0oQG\verdict.html`. Mêmes CV, rapport et affiche, mêmes consignes : 79/79 informations attendues, aucun export aplati, réouverture et réédition native des trois exports, annulation exacte. Les plans proviennent de Gemini réel ; le premier essai du rapport a échoué sur des erreurs fournisseur puis une nouvelle tentative a réussi avec réparation d'un débordement. Les exports finaux sont un rejeu explicitement enregistré après correction du contraste. Les quatre pages Poppler ont été inspectées visuellement. La composition reste parfois conventionnelle.

La campagne `vibepdf-autonomous-release-0fMkE2` passe 22/22 suites avant la dernière correction de palette ; ensuite repassent les tests illustrations/contraste, TypeScript, ESLint, le build isolé `production-haLmpx`, les trois rejeux navigateur et les rééditions natives. Les témoignages concurrents sourcés et leurs limites figurent dans `user-reports.html` du même dossier : ils décrivent des difficultés concrètes et des réussites, sans démontrer une incapacité générale des concurrents. La supériorité créative sur les meilleurs outils n'est pas encore établie.

## Revue du 19 octobre 2026

Cinq défauts corrigés : fond de zone réellement peint, protection du contenu traversant une zone et des liens existants, annulation de toute l'initialisation OCR, réduction typographique avant découpe des mots ordinaires et refus de masquer des pixels de scan non reconnus. Ces refus précèdent la mutation ; l'original reste disponible.

La campagne `D:\VibePDF\tmp\vibepdf-autonomous-release-mH1YBZ\report.json` passe 21/21 suites, dont un parcours Gemini réel. Le dernier garde-fou des scans a été ajouté ensuite : TypeScript et ESLint repassent, ainsi que les tests de composition, le parcours autonome et huit contrôles navigateur OCR FR/EN (`vibepdf-review-browser-Pu8Fvr`). Les démarrages OCR défaillants sont simulés ; la reconnaissance après reprise utilise réellement Tesseract local. Les essais interrompus et corrections du harnais sont conservés et documentés dans le rapport.

La preuve reproductible est dans `D:\VibePDF\benchmarks\review-20261019-pRKGdB\proof.html` et `proof.json`. Le témoin avant est une copie isolée désactivant les deux correctifs de fond/protection régionale. Même PDF source, mêmes zones, quatre rotations et recadrages : zéro pixel changé hors de la zone, avec une marge de comparaison de deux points au bord. Les quatre pages corrigées ont été rendues par Poppler et inspectées visuellement. Cette preuve technique ne démontre ni une qualité esthétique supérieure ni une supériorité sur les meilleurs concurrents. Le build de référence est désormais celui isolé à VibePDF, décrit ci-dessus.

## Validation du 18 octobre 2026

La nouvelle campagne après revue et corrections compte 18/18 suites réussies : TypeScript, ESLint, moteur PDF, contrats agent, bascule des clés, quotas/BYOK, OCR, composition libre, transactions, signatures et parcours navigateur FR/EN. Elle inclut un parcours complet avec Gemini réel. TypeScript, ESLint, OCR et contrats agent ont été revérifiés après les dernières corrections. Les ponctuations OCR utilisent la hauteur de leur ligne plutôt que la seule hauteur d’encre, pour éviter de perdre des tirets ou points reconnus.

Le build de référence compile uniquement VibePDF et ses dépendances réelles. Le rapport de régression actuel est dans `D:\VibePDF\tmp\vibepdf-autonomous-release-KB1rkx\report.json`. La campagne se relance avec `npm run test:vibepdf:autonomous:release` ; `VIBEPDF_LINT_NODE` peut sélectionner le Node utilisé par ESLint indépendamment du Node 24 requis par SQLite.

Les nouveaux essais créatifs réels sont conservés dans `D:\VibePDF\benchmarks\creative-oigMRJ` (CV 25/25 informations, rapport 40/40, affiche 14/14) et `creative-nQJurg` (panneaux colorés 14/14 ; scan seulement 9/14 avant correction des ponctuations). Les trois premiers exports ne contiennent aucune image. L’affiche a été rouverte puis rééditée nativement, avec conservation de l’export initial. Ces résultats constituent un progrès de composition et de rééditabilité, pas une preuve de supériorité sur les meilleurs concurrents ; les illustrations restent parfois génériques. Les essais échoués et les défauts du premier harnais sont conservés, sans les compter comme réussites.

Le dernier scan réel (`creative-O5iwsj`) conserve 14/14 informations, avec 19 objets texte éditables, 8 tracés, une image source et un retour exact à l’original. Une réserve visuelle demeure : un fragment de ponctuation non reconnu est déplacé avec les images source. Les petits fragments font désormais l’objet d’un avertissement explicite dans l’aperçu ; ils ne sont pas supprimés silencieusement. L’essai précédent `creative-sHBWrS` avait été refusé après deux réparations. Son rejeu enregistré (`creative-replay-SZZc2E`, distinct d’un appel Gemini) a isolé un style typographique visant un graphisme. Le schéma Gemini contraint désormais les styles aux identifiants réels des blocs texte ; les erreurs de couverture identifient les cibles invalides. Le dernier scan a ensuite réussi avec Gemini réel. Une réussite structurelle ne constitue donc pas une réussite visuelle sans réserve ni une garantie sur tous les scans.
