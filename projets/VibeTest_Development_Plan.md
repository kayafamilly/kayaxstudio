# VibeTest — Plan de développement complet

**Produit :** VibeTest  
**Marque :** KayaXStudio  
**URL principale :** `https://kayaxstudio.com/projects/vibetest`  
**Version du plan :** 1.0  
**Objectif de lancement :** publier une plateforme web de simulations vocales IA immédiatement testable dans le navigateur.  
**Principe IA :** Gemini en BYOK (*Bring Your Own Key*) : chaque utilisateur fournit sa propre clé API Gemini et consomme son propre quota.  
**Statut des expériences au lancement :**
- ✅ **Job Interview** — disponible et fonctionnelle.
- 🚧 **Knowledge Test** — en développement.
- 🚧 **Language Test** — en développement.
- 🚧 **Negotiation** — en développement.
- 🚧 **Sales Challenge** — en développement.
- 🚧 **Oral Exam** — en développement.
- 🚧 **Debate Me** — en développement.
- 🚧 **Difficult Conversation** — en développement.

---

# 1. Vision du produit

VibeTest est une collection de petites expériences vocales avec une IA temps réel.

Le principe doit être compris en quelques secondes :

> **Choose a challenge. Talk to AI. Get evaluated.**

L'utilisateur ne doit pas avoir besoin d'installer une application desktop ni mobile.

Le produit fonctionne directement depuis :

`kayaxstudio.com/projects/vibetest`

La première expérience réellement utilisable est **Job Interview**. Toutes les autres apparaissent dès le lancement afin de montrer la vision globale du produit, mais elles portent le statut **In development** et ne peuvent pas encore démarrer une session.

L'objectif n'est pas de créer huit architectures différentes. Il faut créer **un moteur vocal générique réutilisable**, puis brancher chaque expérience dessus avec :
- son prompt système ;
- son formulaire de préparation ;
- ses règles de conversation ;
- ses critères d'évaluation ;
- son écran de résultats.

---

# 2. Positionnement

## Proposition de valeur

**VibeTest**
> Real-time AI simulations to practice skills before they matter.

Exemples :
- entretien d'embauche ;
- test de connaissances ;
- anglais oral ;
- négociation ;
- vente ;
- examen oral ;
- débat ;
- conversation difficile.

## Public principal

1. Étudiants.
2. Jeunes diplômés.
3. Chercheurs d'emploi.
4. Professionnels.
5. Freelances.
6. Commerciaux.
7. Personnes apprenant une langue.
8. Créateurs de contenu tech/IA.
9. Personnes souhaitant s'entraîner à l'oral.

## Avantage principal

Contrairement à un chatbot classique :
- l'utilisateur **parle** ;
- l'IA **répond en direct** ;
- l'IA adopte un **rôle précis** ;
- la session a un **objectif** ;
- une **évaluation finale** est produite.

---

# 3. Architecture produit générale

```text
KayaXStudio
└── /projects/vibetest
    ├── Landing / Dashboard
    │
    ├── Job Interview            ✅ Available
    ├── Knowledge Test           🚧 In development
    ├── Language Test            🚧 In development
    ├── Negotiation              🚧 In development
    ├── Sales Challenge          🚧 In development
    ├── Oral Exam                🚧 In development
    ├── Debate Me                🚧 In development
    └── Difficult Conversation   🚧 In development
```

Chaque expérience utilisera le même noyau :

```text
User
  ↓
VibeTest UI
  ↓
Session Configuration
  ↓
Gemini BYOK Layer
  ↓
Gemini Live / Voice Session
  ↓
Transcript + Events
  ↓
Evaluation Engine
  ↓
Results
```

---

# 4. URLs recommandées

## Page principale

`/projects/vibetest`

## Expérience disponible

`/projects/vibetest/interview`

## Futures expériences

`/projects/vibetest/knowledge`

`/projects/vibetest/language`

`/projects/vibetest/negotiation`

`/projects/vibetest/sales`

`/projects/vibetest/oral-exam`

`/projects/vibetest/debate`

`/projects/vibetest/difficult-conversation`

Pour les expériences non disponibles :
- la route peut exister ;
- elle affiche une landing dédiée ;
- elle affiche **In development** ;
- elle explique en une phrase la future fonctionnalité ;
- aucun bouton ne doit lancer Gemini.

---

# 5. Design général

## Direction visuelle

Le produit doit donner l'impression d'un outil moderne et expérimental, mais pas d'un prototype amateur.

Principes :
- interface sombre ou claire très clean ;
- grandes cartes ;
- peu de texte ;
- animations très légères ;
- typographie moderne ;
- accent couleur unique VibeTest ;
- formes arrondies ;
- micro au centre pendant les conversations ;
- visualisation audio discrète ;
- priorité mobile-first.

## Composants globaux

### Header

À gauche :
- logo KayaXStudio ;
- `/`;
- VibeTest.

À droite :
- `Experiences`
- `How it works`
- `API Key`
- éventuellement `GitHub` plus tard.

### Footer

Liens :
- KayaXStudio ;
- Privacy ;
- Terms ;
- BYOK information ;
- Contact.

---

# 6. Page principale VibeTest

## Hero

### Titre

**Practice before it matters.**

### Sous-titre

> Real-time AI simulations for interviews, languages, negotiations and more.

### CTA principal

`Start a Job Interview`

### CTA secondaire

`Explore experiences`

---

# 7. Grille des expériences

Afficher toutes les expériences dès la V1.

## Carte 1 — Job Interview

**Badge :** `Available`

**Titre :**
Job Interview

**Description :**
Practice a realistic interview for any job with an AI recruiter.

**CTA :**
`Start`

---

## Carte 2 — Knowledge Test

**Badge :** `In development`

**Description :**
Choose any topic and let AI test how well you really understand it.

CTA désactivé :
`Coming soon`

---

## Carte 3 — Language Test

**Badge :** `In development`

**Description :**
Speak naturally with AI and get feedback on your language level.

CTA :
`Coming soon`

---

## Carte 4 — Negotiation

**Badge :** `In development`

**Description :**
Practice salary, business or everyday negotiations against an AI counterpart.

CTA :
`Coming soon`

---

## Carte 5 — Sales Challenge

**Badge :** `In development`

**Description :**
Sell a product to a skeptical AI customer and receive a sales performance review.

CTA :
`Coming soon`

---

## Carte 6 — Oral Exam

**Badge :** `In development`

**Description :**
Turn any subject into a realistic oral exam with an AI examiner.

CTA :
`Coming soon`

---

## Carte 7 — Debate Me

**Badge :** `In development`

**Description :**
Choose a topic. AI takes the opposite position. Defend your argument.

CTA :
`Coming soon`

---

## Carte 8 — Difficult Conversation

**Badge :** `In development`

**Description :**
Practice uncomfortable conversations before having them in real life.

CTA :
`Coming soon`

---

# 8. BYOK — Bring Your Own Gemini Key

## Objectif

KayaXStudio ne fournit pas de quota Gemini aux utilisateurs.

Chaque utilisateur utilise :
- sa propre clé Gemini ;
- son propre quota ;
- son propre compte Google AI.

## UX

Lorsqu'un utilisateur clique sur `Start` pour la première fois :

```text
Connect Gemini

VibeTest uses your own Gemini API key.

[ Gemini API Key __________________ ]

[ ] Remember for this browser session

[ Connect ]
```

Sous le champ :

> Your key is used only to connect VibeTest to Gemini. VibeTest should never intentionally log or permanently store your API key.

Ajouter :

`How to get a Gemini API key`

qui ouvre une courte modal explicative.

## Règles techniques

La clé ne doit jamais :
- apparaître dans les logs ;
- être envoyée à Analytics ;
- apparaître dans Sentry ;
- être sauvegardée dans une base KayaXStudio ;
- apparaître dans les URLs ;
- être enregistrée dans les transcripts.

Préférer :
- mémoire runtime ;
- ou `sessionStorage` si l'utilisateur demande explicitement de la conserver pour la session.

Éviter `localStorage` par défaut.

## Architecture d'accès Gemini

Créer une abstraction :

```text
GeminiProvider
├── connect()
├── disconnect()
├── startLiveSession()
├── sendAudio()
├── receiveAudio()
├── sendText()
└── endSession()
```

Le reste de VibeTest ne doit pas dépendre directement du SDK Gemini.

Cela permettra de changer le modèle ou la méthode de connexion plus tard sans réécrire toutes les expériences.

---

# 9. Application n°1 — Job Interview

**Statut : ✅ AVAILABLE**

C'est la seule expérience totalement fonctionnelle lors du lancement initial.

---

# 10. Objectif de Job Interview

Permettre à n'importe quel utilisateur de simuler un véritable entretien d'embauche avec un recruteur IA vocal.

L'utilisateur doit pouvoir utiliser VibeTest même pour un métier jamais prévu par KayaXStudio.

Le poste est donc un champ libre.

Exemples :

- Junior Accountant
- Flutter Developer
- Waiter
- Marketing Manager
- Sales Director
- Data Analyst
- UX Designer
- CFO
- Customer Support Agent
- Product Manager

Gemini génère dynamiquement le comportement du recruteur.

---

# 11. Flow Job Interview

```text
Landing VibeTest
      ↓
Job Interview
      ↓
Interview Setup
      ↓
Gemini API Key
      ↓
Microphone Permission
      ↓
Audio Test
      ↓
Start Interview
      ↓
Live Interview
      ↓
End Interview
      ↓
Evaluation
      ↓
Results
```

---

# 12. Job Interview — Setup

## Champ 1 — Job title

Obligatoire.

```text
What job are you interviewing for?

[ Senior Flutter Developer                  ]
```

---

## Champ 2 — Experience level

Options :

- Student / Internship
- Junior
- Mid-level
- Senior
- Lead / Manager
- Executive

---

## Champ 3 — Interview language

Liste initiale :

- English
- French
- Spanish
- German
- Italian
- Portuguese

Prévoir une architecture permettant d'ajouter d'autres langues.

---

## Champ 4 — Interview style

### Friendly

Recruteur encourageant.

### Standard

Entretien réaliste professionnel.

### Tough

Recruteur plus exigeant, questions plus précises et davantage de relances.

Par défaut :

`Standard`

---

## Champ 5 — Job description

Optionnel.

Textarea :

```text
Paste the job description

The AI recruiter will tailor the interview
to the actual position.
```

L'utilisateur peut copier une annonce LinkedIn, Indeed, Welcome to the Jungle, etc.

Limite raisonnable à prévoir.

---

## Champ 6 — CV / Resume

V1.1 ou fonctionnalité expérimentale.

Formats :
- PDF ;
- TXT.

Le CV doit être transformé en texte avant la session.

Gemini pourra alors interroger directement l'expérience réelle du candidat.

Exemple :

> “I noticed you worked for two years in financial controlling. How does this experience prepare you for this position?”

---

## Champ 7 — Interview duration

Options :

- Quick — ~5 minutes
- Standard — ~10 minutes
- Deep — ~20 minutes

La durée sert surtout à guider le nombre de questions.

---

# 13. Audio Check

Avant de démarrer :

```text
Microphone check

🎙 Speak for a few seconds

████████░░

Microphone detected

[ Start interview ]
```

Gérer :
- permission refusée ;
- aucun microphone ;
- niveau sonore trop faible ;
- navigateur incompatible.

---

# 14. Écran Live Interview

## Interface

Très minimaliste.

En haut :

```text
Job Interview
Senior Flutter Developer
Standard
```

Centre :

Avatar abstrait du recruteur ou cercle animé.

```text
AI Recruiter
● Speaking
```

ou :

```text
● Listening
```

En bas :

- bouton mute ;
- bouton end ;
- timer ;
- transcript optionnel.

Ne pas encombrer l'écran.

---

# 15. Comportement du recruteur IA

Le recruteur doit :

1. accueillir le candidat ;
2. se présenter brièvement ;
3. commencer avec une question relativement simple ;
4. écouter toute la réponse ;
5. poser des questions de suivi ;
6. adapter les questions au métier ;
7. ne pas simplement lire une liste pré-écrite ;
8. détecter les réponses vagues ;
9. demander des exemples ;
10. approfondir les incohérences ;
11. alterner comportemental et technique quand pertinent ;
12. ne pas donner la réponse au candidat pendant l'entretien ;
13. rester dans son rôle ;
14. conclure naturellement.

---

# 16. Structure du prompt système — Job Interview

Ne pas hardcoder un énorme prompt directement dans un composant React.

Créer :

`experiences/job-interview/prompts/system.ts`

Variables :

```text
JOB_TITLE
EXPERIENCE_LEVEL
INTERVIEW_STYLE
INTERVIEW_LANGUAGE
JOB_DESCRIPTION
CV_CONTEXT
TARGET_DURATION
```

Concept du prompt :

```text
You are conducting a realistic job interview.

ROLE:
Act as a professional recruiter interviewing the user for:
{JOB_TITLE}

LEVEL:
{EXPERIENCE_LEVEL}

STYLE:
{INTERVIEW_STYLE}

LANGUAGE:
{INTERVIEW_LANGUAGE}

JOB DESCRIPTION:
{JOB_DESCRIPTION}

CANDIDATE RESUME:
{CV_CONTEXT}

OBJECTIVE:
Evaluate the candidate through a natural spoken interview.

RULES:
- Ask one question at a time.
- Listen to the full response.
- Ask relevant follow-up questions.
- Do not coach the candidate during the interview.
- Adapt difficulty dynamically.
- Keep the conversation natural.
- Do not reveal internal evaluation criteria.
```

---

# 17. Transcription

Pendant la session, conserver une structure locale :

```json
[
  {
    "speaker": "ai",
    "text": "...",
    "timestamp": 0
  },
  {
    "speaker": "user",
    "text": "...",
    "timestamp": 14
  }
]
```

Le transcript doit permettre :
- génération du score final ;
- affichage optionnel ;
- relecture des réponses ;
- extraction des points forts/faibles.

V1 :
- session en mémoire ;
- aucune sauvegarde serveur obligatoire.

---

# 18. Fin d'entretien

Bouton :

`End interview`

Confirmation :

> End this interview?

Options :
- `Continue`
- `End & evaluate`

L'IA peut également terminer automatiquement lorsque :
- le nombre de questions cible est atteint ;
- la durée cible est atteinte ;
- le recruteur a suffisamment d'éléments.

---

# 19. Evaluation finale

Après l'entretien :

```text
Analyzing your interview...
```

Gemini reçoit :
- configuration ;
- transcript ;
- critères d'évaluation.

Il doit retourner un JSON structuré.

Exemple :

```json
{
  "overallScore": 76,
  "scores": {
    "communication": 82,
    "relevance": 79,
    "answerStructure": 74,
    "technicalKnowledge": 77,
    "confidence": 71
  },
  "strengths": [],
  "improvements": [],
  "bestAnswer": {},
  "weakestAnswer": {},
  "recommendedPractice": []
}
```

Toujours valider le JSON avec un schema côté application.

---

# 20. Page Results

## Bloc principal

```text
Interview complete

76 / 100

Good interview
```

Éviter d'afficher une décision réelle du type :
- “You will definitely get hired.”

Préférer :
- readiness ;
- performance ;
- skills demonstrated pendant cette simulation.

---

## Critères

### Communication
Clarté, précision et fluidité.

### Relevance
Réponse directe à la question.

### Answer Structure
Organisation logique.

### Technical / Role Knowledge
Maîtrise du métier lorsqu'elle peut être évaluée.

### Confidence
Formulation, hésitations et assurance apparente dans les réponses.

---

# 21. Strengths

Exemple :

```text
Your strengths

✓ Clear explanations
✓ Good examples from previous experience
✓ Strong understanding of Flutter fundamentals
```

---

# 22. Improvements

```text
What to improve

→ Give more quantified examples
→ Structure behavioral answers with STAR
→ Be more precise when discussing testing
```

---

# 23. Question Review

Afficher les principales questions :

```text
Question 4

"Tell me about a technical problem you solved."

Your answer
[...]

Feedback
[...]

Better approach
[...]
```

Maximum 3 à 5 afin de ne pas rendre la page interminable.

---

# 24. CTA Results

Boutons :

- `Retry interview`
- `Change settings`
- `Start another interview`

Option future :
- `Share score`

---

# 25. Knowledge Test

**Statut : 🚧 IN DEVELOPMENT**

La carte existe.

La landing dédiée existe.

Aucune conversation Gemini n'est lancée.

## Future UX

Utilisateur indique :

```text
Topic
[ Artificial Intelligence ]

Level
[ Beginner | Intermediate | Expert ]

Difficulty
[ Normal | Hard ]
```

Gemini joue un examinateur.

Questions adaptées dynamiquement.

Résultat futur :

```text
Overall knowledge: 74/100

LLMs             82
Agents           61
RAG              72
Transformers     54
```

Puis :

`What you should learn next`

---

# 26. Language Test

**Statut : 🚧 IN DEVELOPMENT**

Objectif futur :

Conversation libre avec une IA native ou quasi native dans la langue ciblée.

Setup futur :

```text
Language
English

Native language
French

Goal
Conversation

Estimated level
I don't know
```

Évaluation future :

- fluency ;
- grammar ;
- vocabulary ;
- comprehension ;
- pronunciation lorsque techniquement suffisamment fiable ;
- recurring mistakes.

---

# 27. Negotiation

**Statut : 🚧 IN DEVELOPMENT**

Scénarios futurs :

- salary negotiation ;
- freelance price ;
- business deal ;
- rent negotiation ;
- purchase negotiation.

Exemple :

```text
You are asking for a raise.

Current salary
€40,000

Target
€48,000

AI personality
Tough manager
```

L'IA joue la partie adverse.

Résultats futurs :

- argument strength ;
- concessions ;
- leverage ;
- communication ;
- final outcome simulation.

---

# 28. Sales Challenge

**Statut : 🚧 IN DEVELOPMENT**

L'utilisateur décrit :

```text
Product
[ ...]

Price
[ ...]

Target customer
[ ...]

Customer personality
[ Skeptical ]
```

Personnalités futures :
- skeptical ;
- price sensitive ;
- impatient ;
- technical ;
- interested but undecided.

Objectif :
convaincre l'IA.

Évaluation :
- discovery ;
- listening ;
- value proposition ;
- objection handling ;
- closing.

---

# 29. Oral Exam

**Statut : 🚧 IN DEVELOPMENT**

Setup futur :

```text
Subject
[ Corporate Finance ]

Level
[ University ]

Difficulty
[ Hard ]

Duration
[ 10 minutes ]
```

Gemini agit comme un professeur.

Il peut :
- poser une question ;
- demander une justification ;
- approfondir ;
- changer de chapitre ;
- détecter les connaissances superficielles.

Résultat :
- score ;
- sujets maîtrisés ;
- sujets à revoir ;
- erreurs importantes.

---

# 30. Debate Me

**Statut : 🚧 IN DEVELOPMENT**

Setup futur :

```text
Topic
[ AI will replace most software developers ]

My position
[ Agree ]

AI position
[ Oppose automatically ]
```

L'IA doit :
- défendre sérieusement la position inverse ;
- répondre aux arguments du user ;
- demander des preuves ;
- identifier les contradictions.

Evaluation :
- logic ;
- evidence ;
- clarity ;
- rebuttal ;
- consistency.

---

# 31. Difficult Conversation

**Statut : 🚧 IN DEVELOPMENT**

Scénarios futurs :

- asking for a raise ;
- ending a collaboration ;
- confronting a coworker ;
- giving negative feedback ;
- resolving a disagreement ;
- saying no ;
- talking to a client about a problem.

L'utilisateur définit :
- contexte ;
- relation ;
- objectif ;
- personnalité de l'interlocuteur.

L'IA joue l'autre personne.

---

# 32. Moteur générique d'expériences

Chaque expérience doit implémenter une interface commune.

Pseudo-type :

```ts
interface VibeTestExperience {
  id: string;
  name: string;
  status: "available" | "development";
  description: string;

  setupSchema: unknown;
  buildSystemPrompt(config: unknown): string;
  buildEvaluationPrompt(session: unknown): string;
  evaluationSchema: unknown;
}
```

Job Interview est la première implémentation complète.

Les autres utilisent uniquement :
- metadata ;
- status ;
- placeholder page.

---

# 33. Structure de fichiers recommandée

```text
vibetest/
│
├── app/
│   ├── projects/
│   │   └── vibetest/
│   │       ├── page.tsx
│   │       │
│   │       ├── interview/
│   │       │   ├── page.tsx
│   │       │   ├── setup/
│   │       │   ├── live/
│   │       │   └── results/
│   │       │
│   │       ├── knowledge/
│   │       │   └── page.tsx
│   │       │
│   │       ├── language/
│   │       │   └── page.tsx
│   │       │
│   │       ├── negotiation/
│   │       │   └── page.tsx
│   │       │
│   │       ├── sales/
│   │       │   └── page.tsx
│   │       │
│   │       ├── oral-exam/
│   │       │   └── page.tsx
│   │       │
│   │       ├── debate/
│   │       │   └── page.tsx
│   │       │
│   │       └── difficult-conversation/
│   │           └── page.tsx
│
├── components/
│   ├── vibetest/
│   │   ├── ExperienceCard.tsx
│   │   ├── StatusBadge.tsx
│   │   ├── ApiKeyDialog.tsx
│   │   ├── AudioMeter.tsx
│   │   ├── VoiceOrb.tsx
│   │   ├── SessionControls.tsx
│   │   ├── Transcript.tsx
│   │   ├── ScoreCard.tsx
│   │   └── ComingSoon.tsx
│
├── core/
│   ├── gemini/
│   │   ├── provider.ts
│   │   ├── live-session.ts
│   │   ├── auth.ts
│   │   └── types.ts
│   │
│   ├── audio/
│   │   ├── microphone.ts
│   │   ├── playback.ts
│   │   └── levels.ts
│   │
│   ├── session/
│   │   ├── store.ts
│   │   ├── transcript.ts
│   │   └── state-machine.ts
│   │
│   └── evaluation/
│       ├── evaluator.ts
│       └── schemas.ts
│
├── experiences/
│   ├── registry.ts
│   │
│   ├── job-interview/
│   │   ├── config.ts
│   │   ├── prompts/
│   │   │   ├── system.ts
│   │   │   └── evaluation.ts
│   │   └── schema.ts
│   │
│   ├── knowledge-test/
│   ├── language-test/
│   ├── negotiation/
│   ├── sales-challenge/
│   ├── oral-exam/
│   ├── debate/
│   └── difficult-conversation/
│
└── lib/
    ├── validation/
    ├── analytics/
    └── privacy/
```

---

# 34. State machine d'une session

Éviter de gérer la session avec une série de booléens.

Utiliser des états explicites :

```text
idle
  ↓
configuring
  ↓
checking_api_key
  ↓
requesting_microphone
  ↓
audio_test
  ↓
connecting
  ↓
ready
  ↓
ai_speaking
  ↕
user_speaking
  ↓
ending
  ↓
evaluating
  ↓
results
```

États d'erreur :

```text
api_error
microphone_error
network_error
model_error
evaluation_error
```

---

# 35. Gestion des erreurs

Les erreurs doivent être compréhensibles.

## Clé invalide

> Gemini couldn't authenticate this API key.

CTA :
`Change API key`

## Quota

> Your Gemini quota appears to be exhausted or temporarily limited.

CTA :
`Try again later`

## Micro

> VibeTest needs microphone access to run a voice simulation.

CTA :
`Enable microphone`

## Réseau

> The live connection was interrupted.

CTA :
`Reconnect`

## Session perdue

Proposer :
`Restart interview`

---

# 36. Privacy by design

VibeTest peut manipuler :
- voix ;
- transcript ;
- CV ;
- offre d'emploi ;
- clé API.

Il faut donc appliquer :

1. aucune clé API dans Analytics ;
2. aucune clé API en base ;
3. aucune clé API dans les logs ;
4. transcript non persistant par défaut ;
5. CV non conservé par défaut ;
6. bouton explicite pour effacer une session locale ;
7. politique de confidentialité accessible ;
8. indiquer clairement que Gemini traite le contenu envoyé.

---

# 37. Authentification KayaXStudio

## V1

**Pas de compte obligatoire.**

Objectif :
réduire la friction au maximum.

Flow :

```text
Open
↓
Enter key
↓
Configure interview
↓
Talk
```

## V2 possible

Compte optionnel uniquement pour :
- historique ;
- scores ;
- sauvegarde ;
- progression ;
- préférences.

Ne pas bloquer l'expérience gratuite derrière un login au lancement.

---

# 38. Stockage

## V1

Pas besoin de base de données pour l'expérience principale.

Utiliser :
- état React ;
- mémoire navigateur ;
- sessionStorage pour paramètres non sensibles si nécessaire.

## V2

Une base pourra enregistrer :

```text
users
sessions
scores
experience_stats
saved_configs
```

Mais jamais la clé Gemini brute.

---

# 39. Analytics produit

Événements utiles :

```text
vibetest_viewed
experience_card_clicked
api_key_dialog_opened
api_key_connected
interview_setup_completed
microphone_permission_granted
interview_started
interview_completed
interview_abandoned
evaluation_completed
retry_clicked
```

Ne jamais envoyer :
- clé Gemini ;
- voix ;
- transcript ;
- CV ;
- contenu privé.

---

# 40. Métriques à suivre

Les métriques réellement importantes :

### Activation

% des visiteurs qui démarrent réellement un entretien.

### Completion

% des sessions démarrées qui arrivent aux résultats.

### Time to first interview

Temps entre l'ouverture de la page et la première question IA.

### Retry rate

Combien recommencent un entretien.

### Experience interest

Combien cliquent sur les expériences `In development`.

C'est très utile pour décider laquelle développer ensuite.

---

# 41. Capturer l'intérêt pour les expériences futures

Sur chaque app `In development` :

```text
Knowledge Test

In development

Want to try this when it's ready?

[ Notify me ]
```

Alternative sans email :
simple compteur analytics.

Si email utilisé :
demander explicitement l'adresse.

Cela permet de mesurer quelle expérience doit être développée après Job Interview.

---

# 42. Responsive design

VibeTest doit être pensé d'abord pour smartphone car les utilisateurs arriveront souvent depuis Instagram, TikTok, YouTube, X ou LinkedIn.

## Mobile

- cartes en colonne ;
- gros boutons ;
- formulaire pleine largeur ;
- microphone central ;
- aucune petite cible tactile ;
- résultat lisible sans zoom.

## Desktop

- grille 2 à 4 colonnes ;
- setup en carte centrale ;
- résultats plus larges ;
- transcript optionnel sur le côté.

---

# 43. Progressive Web App

Pas obligatoire V1.

Mais le projet doit rester compatible avec une future PWA.

Cela pourra permettre :

`Add VibeTest to Home Screen`

sans devoir publier une application Play Store/App Store.

---

# 44. SEO

Pages indexables :

```text
/projects/vibetest
/projects/vibetest/interview
```

Les autres pages peuvent aussi être indexées si elles contiennent une description utile.

Titre recommandé :

```text
VibeTest — Practice with Real-Time AI | KayaXStudio
```

Job Interview :

```text
AI Job Interview Simulator — VibeTest by KayaXStudio
```

Description :

> Practice realistic job interviews with a real-time AI recruiter directly in your browser.

---

# 45. Open Graph

Prévoir une image sociale pour :

- VibeTest ;
- Job Interview.

Quand le lien est partagé dans :
- LinkedIn ;
- WhatsApp ;
- Discord ;
- X ;
- Facebook ;

il doit afficher une preview propre.

---

# 46. Accessibilité

Minimum :

- labels sur les inputs ;
- navigation clavier ;
- focus visible ;
- contrastes suffisants ;
- sous-titres/transcript ;
- bouton mute clair ;
- états audio pas uniquement représentés par une couleur.

---

# 47. Sécurité frontend

À mettre en place :

- Content Security Policy ;
- pas d'injection HTML du transcript ;
- validation de tous les inputs ;
- longueur maximale des job descriptions ;
- validation des fichiers CV ;
- limitation taille upload ;
- aucune exécution du contenu utilisateur ;
- protection contre XSS ;
- dépendances à jour.

Le fait que la clé appartienne à l'utilisateur ne signifie pas que sa protection est facultative.

---

# 48. Validation des réponses structurées Gemini

Pour les évaluations, ne jamais supposer que le JSON est valide.

Créer un schéma.

Exemple conceptuel avec Zod :

```ts
const InterviewEvaluationSchema = z.object({
  overallScore: z.number().min(0).max(100),
  scores: z.object({
    communication: z.number().min(0).max(100),
    relevance: z.number().min(0).max(100),
    answerStructure: z.number().min(0).max(100),
    technicalKnowledge: z.number().min(0).max(100),
    confidence: z.number().min(0).max(100),
  }),
  strengths: z.array(z.string()),
  improvements: z.array(z.string()),
});
```

Si validation échoue :
- retry automatique limité ;
- sinon afficher une version simplifiée des résultats.

---

# 49. Performance

Objectif :

- landing instantanée ;
- code Gemini chargé uniquement lorsque nécessaire ;
- composants live lazy-loaded ;
- pas de gros assets vidéo ;
- animations CSS légères ;
- fonts optimisées ;
- upload CV différé.

---

# 50. Browser support

Priorité :

1. Chrome desktop.
2. Chrome Android.
3. Edge.
4. Safari iOS/macOS.
5. Firefox.

Tester spécialement :
- permissions micro ;
- autoplay audio ;
- interruption audio ;
- changement d'onglet ;
- verrouillage écran smartphone.

---

# 51. Technologie recommandée

Si KayaXStudio utilise déjà un framework web, conserver le même stack.

Sinon stack adaptée :

```text
Next.js
TypeScript
React
Tailwind CSS
Zod
Gemini API / Live API
```

Option :
- Framer Motion pour animations très légères.

Ne pas ajouter une grosse infrastructure backend si elle n'est pas nécessaire pour la V1.

---

# 52. Composants indispensables V1

À terminer avant publication :

```text
VibeTestLanding
ExperienceGrid
ExperienceCard
DevelopmentBadge
ApiKeyDialog
InterviewSetupForm
MicrophonePermission
AudioCheck
LiveInterview
VoiceOrb
SessionControls
TranscriptStore
InterviewEvaluator
ResultsPage
ErrorScreen
PrivacyModal
```

---

# 53. Features explicitement hors scope V1

Ne pas perdre de temps immédiatement sur :

- comptes utilisateurs ;
- abonnement ;
- paiement ;
- application desktop ;
- application mobile native ;
- leaderboard ;
- réseau social ;
- profils publics ;
- partage complexe ;
- historique cloud ;
- avatars 3D ;
- vidéo webcam ;
- analyse faciale ;
- plusieurs recruteurs simultanés.

La V1 doit prouver une seule chose :

> Les utilisateurs veulent-ils parler avec VibeTest pour s'entraîner ?

---

# 54. Ordre de développement V1

## Étape 1 — Shell VibeTest

Créer :
- route ;
- header ;
- footer ;
- hero ;
- grille ;
- cartes.

Toutes les apps sont visibles.

Status :
- Job Interview → Available.
- autres → In development.

---

## Étape 2 — Registry des expériences

Créer la configuration centrale :

```text
experienceRegistry
```

Ne pas hardcoder les cartes individuellement.

---

## Étape 3 — BYOK

Créer :
- API key dialog ;
- validation ;
- connexion Gemini ;
- clear key ;
- session-only persistence.

---

## Étape 4 — Microphone

Créer :
- permissions ;
- audio capture ;
- audio levels ;
- audio playback ;
- tests.

---

## Étape 5 — Gemini Live abstraction

Créer le provider générique.

Tester conversation minimale :

User parle.

Gemini répond.

---

## Étape 6 — Job Interview setup

Implémenter :
- job ;
- level ;
- language ;
- style ;
- job description ;
- duration.

---

## Étape 7 — Recruiter prompt

Construire le prompt dynamiquement.

Tester :
- plusieurs métiers ;
- junior ;
- senior ;
- français ;
- anglais ;
- friendly ;
- tough.

---

## Étape 8 — Live UI

Créer :
- listening ;
- speaking ;
- timer ;
- mute ;
- end.

---

## Étape 9 — Transcript

Capturer correctement :
- AI ;
- user ;
- timestamps.

---

## Étape 10 — Evaluation

Créer :
- prompt d'évaluation ;
- structured output ;
- validation ;
- fallback.

---

## Étape 11 — Results

Créer :
- score global ;
- dimensions ;
- strengths ;
- improvements ;
- review ;
- retry.

---

## Étape 12 — Coming Soon pages

Créer les 7 expériences restantes en `In development`.

Aucun moteur spécifique n'est encore développé.

---

## Étape 13 — Mobile QA

Tester sur smartphone réel.

---

## Étape 14 — Production

Déployer sous :

`kayaxstudio.com/projects/vibetest`

---

# 55. Checklist Job Interview

Avant de déclarer Job Interview disponible :

- [ ] Le poste libre fonctionne.
- [ ] Niveau utilisateur fonctionne.
- [ ] Langue fonctionne.
- [ ] Style fonctionne.
- [ ] Job description fonctionne.
- [ ] API key est correctement validée.
- [ ] La clé n'apparaît pas dans les logs.
- [ ] Permission microphone fonctionne.
- [ ] Audio user → Gemini fonctionne.
- [ ] Audio Gemini → user fonctionne.
- [ ] AI ne parle pas constamment par-dessus le user.
- [ ] End interview fonctionne.
- [ ] Transcript est utilisable.
- [ ] Evaluation retourne un format structuré.
- [ ] Scores sont compris entre 0 et 100.
- [ ] Results page est responsive.
- [ ] Retry fonctionne.
- [ ] Erreur quota est gérée.
- [ ] Erreur API est gérée.
- [ ] Reconnexion est gérée.
- [ ] Chrome desktop testé.
- [ ] Android Chrome testé.
- [ ] Safari testé au minimum.
- [ ] Privacy accessible.
- [ ] Les autres apps restent bloquées `In development`.

---

# 56. Tests métiers essentiels

Créer un jeu de scénarios manuels.

## Test A

```text
Job:
Junior Accountant

Level:
Junior

Language:
English
```

Attendu :
questions cohérentes avec comptabilité junior.

---

## Test B

```text
Job:
Senior Flutter Developer

Level:
Senior

Language:
English

Style:
Tough
```

Attendu :
questions plus techniques et relances.

---

## Test C

```text
Job:
Waiter

Level:
Junior

Language:
French
```

Attendu :
l'IA ne pose pas des questions absurdes de management ou de programmation.

---

## Test D

Annonce réelle collée.

Attendu :
l'IA fait référence aux compétences demandées dans l'annonce.

---

# 57. Mesure de qualité du recruteur

Pendant les tests internes, noter :

```text
Question relevance        /5
Natural conversation      /5
Follow-up quality         /5
Role consistency          /5
Difficulty adaptation     /5
Audio latency             /5
Evaluation usefulness     /5
```

Objectif :
identifier rapidement si le problème vient :
- du modèle ;
- du prompt ;
- du live audio ;
- de l'UX ;
- de l'évaluation.

---

# 58. Analytics pour choisir la prochaine app

Les cartes `In development` doivent être cliquables.

À chaque clic :

```text
future_experience_interest
```

avec :

```json
{
  "experience": "language-test"
}
```

Au bout d'un certain volume de visites, la prochaine app est choisie selon l'intérêt utilisateur réel.

Ne pas décider uniquement à l'intuition.

---

# 59. Roadmap après Job Interview

L'ordre n'est pas affiché publiquement.

Une proposition de développement interne :

```text
1. Job Interview              ✅
2. Knowledge Test             🚧
3. Language Test              🚧
4. Debate Me                  🚧
5. Oral Exam                  🚧
6. Sales Challenge            🚧
7. Negotiation                🚧
8. Difficult Conversation     🚧
```

Mais cet ordre doit pouvoir changer selon :
- clics ;
- feedbacks ;
- usage réel ;
- contenu réseaux sociaux qui performe.

---

# 60. Réutilisation maximale du moteur

Quand Knowledge Test sera développé, il ne faudra pas reconstruire :

- capture audio ;
- playback ;
- Gemini connection ;
- transcription ;
- session state ;
- loading ;
- erreurs ;
- results shell.

Il faudra principalement ajouter :

```text
knowledge/config
knowledge/setup
knowledge/system-prompt
knowledge/evaluation-prompt
knowledge/evaluation-schema
knowledge/results
```

Même logique pour toutes les autres expériences.

---

# 61. Futur dashboard commun

Plus tard :

```text
My VibeTest

12 sessions

Job Interview
Average: 76

English
Average: 68

Knowledge
Average: 82
```

Mais cette fonctionnalité n'appartient pas à la V1.

---

# 62. Possibilité future de CV

Lorsque CV Upload sera activé :

Pipeline :

```text
PDF
↓
Extract text
↓
Normalize
↓
Temporary session context
↓
Interview
↓
Discard
```

Le PDF original ne doit pas être conservé sans demande explicite.

---

# 63. Possibilité future de partage

Un score partageable peut être utile pour les réseaux :

```text
VibeTest

AI Job Interview
Senior Product Manager

Score
82 / 100
```

Ne jamais inclure :
- transcript ;
- CV ;
- détails sensibles.

---

# 64. Contenu marketing intégré au produit

En bas des Results :

```text
Think you can score higher?

Share VibeTest with a friend.
```

Lien partage :

`kayaxstudio.com/projects/vibetest/interview`

---

# 65. Première vidéo réseau recommandée

Le produit doit être conçu pour permettre cette démonstration :

```text
0s
"I built an AI that interviews you for any job."

2s
Enter:
Senior Flutter Developer

4s
Click Start

5s
AI:
"Hi Chris. Let's start with your experience..."

10s
User answers.

15s
AI asks a tough follow-up.

22s
Results:
76/100

25s
"Try it on VibeTest."
```

Cela signifie que l'interface doit être visuellement compréhensible même dans une vidéo verticale.

---

# 66. Definition of Done — V1

VibeTest V1 est considéré terminé lorsque :

1. `kayaxstudio.com/projects/vibetest` est accessible publiquement.
2. La page affiche les huit expériences.
3. Job Interview est la seule expérience marquée `Available`.
4. Les sept autres sont marquées `In development`.
5. L'utilisateur peut fournir une clé Gemini.
6. L'utilisateur peut tester son microphone.
7. Il peut configurer un entretien.
8. Il peut parler en temps réel à un recruteur IA.
9. Le recruteur adapte ses questions au poste.
10. L'entretien peut être terminé proprement.
11. Une évaluation structurée est produite.
12. Les résultats sont faciles à comprendre.
13. L'utilisateur peut recommencer immédiatement.
14. Aucune inscription n'est obligatoire.
15. La clé Gemini n'est pas stockée côté KayaXStudio.
16. L'expérience fonctionne sur mobile et desktop.
17. Les erreurs principales sont gérées proprement.
18. Les clics sur les futures expériences sont mesurés.

---

# 67. Résumé d'architecture

```text
                         KAYAXSTUDIO
                              │
                              ▼
             /projects/vibetest
                              │
             ┌────────────────┴───────────────┐
             │                                │
             ▼                                ▼
       Experience Grid                   BYOK Layer
             │                                │
     ┌───────┼────────┐                       ▼
     │       │        │                  Gemini API
     ▼       ▼        ▼                       │
 Interview  Future   Future                   │
 AVAILABLE   Apps     Apps                    │
     │         🚧       🚧                    │
     ▼                                         │
 Setup                                         │
     │                                         │
     └──────────────► Live Voice Engine ◄──────┘
                         │
                         ▼
                    Transcript
                         │
                         ▼
                    Evaluation
                         │
                         ▼
                      Results
```

---

# 68. Principe final à respecter

VibeTest ne doit pas devenir une grosse plateforme compliquée avant d'avoir des utilisateurs.

La priorité est :

> **Open → configure → speak → receive useful feedback.**

Le premier produit à réussir est **Job Interview**.

Les autres expériences sont visibles afin de construire l'identité de VibeTest et mesurer l'intérêt, mais restent officiellement :

> **In development**

jusqu'à ce qu'elles disposent d'une expérience complète au même niveau de qualité que Job Interview.
