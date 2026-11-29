export type InterviewLocale = "fr" | "en";

export type TranscriptTurn = { speaker: "candidate" | "recruiter"; text: string };

export type FeedbackPoint = {
  title: string;
  evidence: string;
  advice: string;
};

export type InterviewFeedback = {
  summary: string;
  strengths: FeedbackPoint[];
  improvements: FeedbackPoint[];
  nextSteps: string[];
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
