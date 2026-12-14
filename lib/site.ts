export const locales = ["fr", "en"] as const;

export type Locale = (typeof locales)[number];

export const isLocale = (value: string): value is Locale =>
  locales.includes(value as Locale);

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://kayaxstudio.com";

export const projects = [
  {
    name: "NiceToMeetYou",
    category: { fr: "Web / Communauté", en: "Web / Community" },
    image: "https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=1400&q=85",
    href: "https://www.nice-to-meet-u.com/",
    tags: ["React", "WebRTC", "Community"],
    fr: "Aide les apprenants à pratiquer une langue avec d’autres personnes grâce à des conversations en direct.",
    en: "Helps language learners practise with other people through live conversations.",
  },
  {
    name: "RideShare",
    category: { fr: "Mobile / Voyage", en: "Mobile / Travel" },
    image: "/rideshare-project.png",
    href: "https://www.my-rideshare.com/",
    tags: ["Flutter", "Mobile", "Travel"],
    fr: "Met en relation des voyageurs qui souhaitent partager leurs trajets en Asie, depuis une expérience mobile dédiée.",
    en: "Connects travelers who want to share journeys across Asia through a dedicated mobile experience.",
  },
  {
    name: "VibeMobileStudio",
    category: { fr: "IA / Prototypage", en: "AI / Prototyping" },
    image: "https://images.unsplash.com/photo-1551650975-87deedd944c3?auto=format&fit=crop&w=1400&q=85",
    href: "/labs",
    tags: ["AI", "No-code", "Mobile"],
    fr: "Transforme un brief produit en prototype mobile pour tester une idée plus tôt.",
    en: "Turns a product brief into a mobile prototype, so an idea can be tested sooner.",
  },
  {
    name: "Recruitment-Agent",
    category: { fr: "IA / Automatisation", en: "AI / Automation" },
    image: "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=1400&q=85",
    href: "/labs",
    tags: ["AI", "Recruitment", "Automation"],
    fr: "Automatise les tâches répétitives du recrutement afin de laisser plus de place à l’évaluation et à la décision.",
    en: "Automates repetitive recruitment tasks so teams can spend more time evaluating and deciding.",
  },
] as const;

export const copy = {
  fr: {
    metadata: {
      title: "kayaXstudio — Design produit et développement logiciel",
      description: "Studio produit indépendant pour SaaS, applications web, mobiles et desktop, et agents IA — du cadrage à la mise en production.",
    },
    nav: { studio: "Studio", expertise: "Expertises", work: "Produits", labs: "Labs", contact: "Démarrer un projet", menu: "Ouvrir le menu", close: "Fermer le menu" },
    chooser: { eyebrow: "kayaXstudio", title: "Choisissez votre expérience.", description: "Un studio produit qui transforme les idées ambitieuses en logiciels utiles.", fr: "Français", en: "English" },
    hero: {
      eyebrow: "Studio produit indépendant · France / international",
      title: "Des idées complexes, transformées en logiciels utiles.",
      description: "Du cadrage à la mise en production, kayaXstudio conçoit et développe des SaaS, applications web, mobiles et desktop, ainsi que des agents IA.",
      primary: "Discuter de votre produit",
      secondary: "Voir les réalisations",
      audienceLabel: "Pour qui",
      audience: "Pour les entrepreneurs et les équipes qui lancent un produit, remplacent un processus manuel ou intègrent l’IA à un service existant.",
      demo: { label: "Prototype produit", status: "En direct", aria: "Animation d’une interface produit créée automatiquement par un curseur", canvas: "Du brief à l’interface" },
      note: "Stratégie produit · UX/UI · Engineering · IA",
    },
    services: {
      eyebrow: "Expertises",
      title: "Une équipe produit, du cadrage à la mise en production.",
      description: "Stratégie, UX/UI et engineering restent connectés pour accélérer les décisions et préserver la cohérence du produit.",
      items: [
        ["SaaS", "Des plateformes métiers aux parcours clairs, avec des fondations fiables et conçues pour évoluer."],
        ["Web apps", "Des applications responsives qui rendent les tâches complexes plus rapides et plus lisibles."],
        ["Apps mobiles", "Des produits iOS et Android pensés autour des contextes d’usage réels."],
        ["Desktop apps", "Des outils ciblés pour les équipes dont le travail dépasse les tableurs et les logiciels déconnectés."],
        ["Agents IA", "Des agents et automatisations orientés tâche, connectés aux outils déjà utilisés par vos équipes."],
      ],
    },
    process: {
      eyebrow: "Notre méthode",
      title: "Un chemin clair, du problème métier au produit livré.",
      description: "Un même fil de travail aligne les décisions produit, le design et l’engineering dès le premier jour.",
      steps: [
        ["Cadrer", "Définir les utilisateurs, les contraintes, les priorités et les critères de réussite."],
        ["Concevoir", "Cartographier les parcours critiques et prototyper les décisions clés avant le code."],
        ["Construire", "Livrer par incréments ciblés, avec qualité, maintenabilité et retours intégrés."],
        ["Lancer", "Déployer, observer l’usage réel et décider de la suite à partir de faits."],
      ],
    },
    projects: { eyebrow: "Produits", title: "Des produits sélectionnés, chacun conçu pour résoudre un problème précis.", description: "Deux produits à découvrir et deux autres en développement.", visit: "Voir le produit", preview: "Aperçu du produit", development: "En développement", all: "2 produits disponibles · 2 en développement" },
    labs: {
      eyebrow: "Le laboratoire du studio", title: "kayaXlabs", description: "Des idées qui prennent vie : entraînez-vous à un entretien, une langue ou un oral avec TestMe, découvrez nos outils vocaux et voyez ce qui se prépare. Essayez les bêtas ouvertes et dites-nous ce que vous en pensez.", cta: "Explorer Labs",
    },
    contact: {
      eyebrow: "Démarrer une conversation", title: "Que cherchez-vous à lancer ou à simplifier ?", description: "Partagez le contexte, les utilisateurs et la contrainte principale. Nous vous répondrons avec une manière concrète de commencer.",
      name: "Votre nom", email: "Votre email", company: "Entreprise (facultatif)", service: "Type de projet", message: "Parlez-nous de votre projet", servicePlaceholder: "Sélectionnez une expertise", messagePlaceholder: "Contexte, objectif, utilisateurs, calendrier…", submit: "Envoyer la demande", sending: "Envoi en cours…", success: "Merci — votre message est bien parti. Nous revenons vers vous rapidement.", error: "L’envoi n’a pas abouti. Réessayez dans un instant.", rateLimit: "Trop de demandes ont été envoyées. Veuillez réessayer plus tard.", privacy: "Vos informations servent uniquement à répondre à votre demande.",
    },
    formServices: ["SaaS", "Web app", "Application mobile", "Application desktop", "Agent IA", "Autre"],
    footer: { rights: "Tous droits réservés.", built: "Conçu par kayaXstudio." },
    founderPage: {
      eyebrow: "Founder de kayaXstudio", title: "Une approche produit ancrée dans le business et construite sur le terrain.", intro: "Chris-Loic Kaya-Kaya réunit finance d’entreprise, design produit et développement logiciel pour traduire les besoins métier en produits clairs et utilisables.",
      approachLabel: "Approche", capabilitiesLabel: "Compétences", closingTitle: "Un problème produit mérite une réponse concrète.",
      storyTitle: "Commencer par le problème métier.", story: "Après un Master en Finance d’Entreprise et une première expérience en comptabilité et analyse, Chris-Loic s’est tourné vers le design produit et le développement logiciel. Le fil conducteur reste la qualité de la décision : comprendre la réalité opérationnelle, identifier le problème à plus forte valeur, puis concevoir et construire le produit le plus crédible pour le faire avancer.",
      skillsTitle: "De la décision produit à la mise en production.", skills: ["Cadrage produit & roadmap", "SaaS & applications web", "Produits mobiles & desktop", "Agents IA & automatisation", "UX/UI & prototypage", "Déploiement & itération"],
      contact: "Discuter avec kayaXstudio", social: "Suivre le parcours",
    },
  },
  en: {
    metadata: {
      title: "kayaXstudio — Product design and software delivery",
      description: "Independent product studio for SaaS, web, mobile and desktop apps, and AI agents — from product framing to production.",
    },
    nav: { studio: "Studio", expertise: "Expertise", work: "Products", labs: "Labs", contact: "Start a project", menu: "Open menu", close: "Close menu" },
    chooser: { eyebrow: "kayaXstudio", title: "Choose your experience.", description: "A product studio turning ambitious ideas into useful software.", fr: "Français", en: "English" },
    hero: {
      eyebrow: "Independent product studio · France / worldwide",
      title: "Complex ideas, built into useful software.",
      description: "From product framing to production, kayaXstudio designs and builds SaaS, web, mobile and desktop apps, and AI agents.",
      primary: "Discuss your product",
      secondary: "See selected work",
      audienceLabel: "Built for",
      audience: "For entrepreneurs and teams launching a product, replacing a manual workflow or adding AI to an existing service.",
      demo: { label: "Product prototype", status: "Live", aria: "Animation of a product interface being automatically created by a cursor", canvas: "From brief to interface" },
      note: "Product strategy · UX/UI · Engineering · AI",
    },
    services: {
      eyebrow: "Capabilities",
      title: "One product team, from framing to production.",
      description: "Strategy, UX/UI and engineering stay connected, so decisions move quickly and the product remains coherent.",
      items: [
        ["SaaS", "Business platforms with clear workflows, reliable foundations and room to scale."],
        ["Web apps", "Responsive applications that make complex tasks faster and easier to understand."],
        ["Mobile apps", "iOS and Android products designed around real contexts of use."],
        ["Desktop apps", "Focused tools for teams whose work has outgrown spreadsheets and disconnected software."],
        ["AI agents", "Task-oriented agents and automations connected to the tools your team already uses."],
      ],
    },
    process: {
      eyebrow: "Our process",
      title: "A clear route from business problem to shipped product.",
      description: "One accountable workflow keeps product decisions, design and engineering aligned from day one.",
      steps: [
        ["Frame", "Define the users, constraints, priorities and what success must look like."],
        ["Design", "Map critical flows and prototype key decisions before committing to code."],
        ["Build", "Ship in focused increments with quality, maintainability and feedback built in."],
        ["Launch", "Deploy, monitor real use and decide the next iteration from evidence."],
      ],
    },
    projects: { eyebrow: "Products", title: "Selected products, each built to solve a specific problem.", description: "Two products to explore and two more in development.", visit: "Visit product", preview: "Product preview", development: "In development", all: "2 products available · 2 in development" },
    labs: {
      eyebrow: "The studio's lab", title: "kayaXlabs", description: "Ideas you can put to the test: practise an interview, a language or an oral exam with TestMe, discover our voice tools and see what is coming next. Try the open betas and tell us what you think.", cta: "Explore Labs",
    },
    contact: {
      eyebrow: "Start a conversation", title: "What are you trying to launch or simplify?", description: "Share the context, the users and the main constraint. We’ll reply with a practical way to start.",
      name: "Your name", email: "Your email", company: "Company (optional)", service: "Project type", message: "Tell us about your project", servicePlaceholder: "Choose an expertise", messagePlaceholder: "Context, objective, users, timeline…", submit: "Send enquiry", sending: "Sending…", success: "Thank you — your message is on its way. We’ll get back to you shortly.", error: "Your message could not be sent. Please try again shortly.", rateLimit: "Too many enquiries have been sent. Please try again later.", privacy: "Your details are only used to respond to your enquiry.",
    },
    formServices: ["SaaS", "Web app", "Mobile app", "Desktop app", "AI agent", "Other"],
    footer: { rights: "All rights reserved.", built: "Designed by kayaXstudio." },
    founderPage: {
      eyebrow: "Founder of kayaXstudio", title: "A business-led product approach, built hands-on.", intro: "Chris-Loic Kaya-Kaya brings together corporate finance, product design and software development to turn business needs into clear, usable products.",
      approachLabel: "Approach", capabilitiesLabel: "Capabilities", closingTitle: "A product problem deserves a concrete response.",
      storyTitle: "Start with the business problem.", story: "After a Master’s degree in Corporate Finance and early experience in accounting and analysis, Chris-Loic moved into product design and software development. The common thread is decision quality: understand the operating reality, identify the highest-value problem, then design and build the smallest credible product that can move it forward.",
      skillsTitle: "From product decisions to production delivery.", skills: ["Product framing & roadmap", "SaaS & web applications", "Mobile & desktop products", "AI agents & workflow automation", "UX/UI & prototyping", "Deployment & iteration"],
      contact: "Talk to kayaXstudio", social: "Follow the journey",
    },
  },
} as const;
