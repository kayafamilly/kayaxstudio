export type InterviewLocale = "fr" | "en";

export type TranscriptTurn = { speaker: "candidate" | "recruiter"; text: string };

export type FeedbackClaim = {
  title: string;
  evidence: string;
};

export type FeedbackPoint = FeedbackClaim & {
  advice: string;
};

export type InterviewFeedback = {
  summary: string;
  strengths: FeedbackPoint[];
  improvements: FeedbackPoint[];
  nextSteps: string[];
  pitch?: {
    verdict: "convinced" | "not_convinced";
    rationale: string;
    completed: FeedbackClaim[];
    planned: FeedbackClaim[];
  };
  language?: {
    observedLevel: "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
    confidence: "low" | "medium" | "high";
    corrections: Array<{ said: string; better: string; explanation: string }>;
    vocabulary: Array<{ term: string; translation: string }>;
  };
  subject?: {
    mastered: Array<{ notion: string; evidence: string }>;
    toReview: Array<{ notion: string; evidence: string; missing: string; reread: string }>;
    questions: Array<{ question: string; assessment: "solid" | "partial" | "incorrect" | "unanswered"; evidence: string }>;
  };
};

export type RomeMatch = {
  code: string;
  title: string;
  definition: string;
  skills: string[];
  source: string;
  sourceUrl: string;
  updated: string;
};
