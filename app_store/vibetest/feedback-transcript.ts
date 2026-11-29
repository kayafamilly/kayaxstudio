import type { TranscriptTurn } from "./types";

export const MAX_FEEDBACK_TURNS = 120;
export const MAX_FEEDBACK_TURN_LENGTH = 2000;

export function prepareFeedbackTranscript(turns: TranscriptTurn[]): TranscriptTurn[] {
  return turns.filter((turn) => turn.text.trim()).slice(-MAX_FEEDBACK_TURNS)
    .map((turn) => ({ speaker: turn.speaker, text: turn.text.trim().slice(0, MAX_FEEDBACK_TURN_LENGTH) }));
}
