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
