import { INTERVIEW_STAGE_WORDS as FIT } from "@some-ui/video-render"

/**
 * Every word the interview essay's stage shows besides the essay's own data
 * and the format's scene names, in one table; the words both essays say are
 * `./essay-words`'. The ones the fit model measures are its own (EF2).
 */
export const INTERVIEW_ESSAY_WORDS = {
  title: "Interview week",
  invented: FIT.invented,
  role: "The role",
  guidelines: "A good answer covers",
  youRead: "You read",
  /** The essay's opening, in the owner's own voice (IW10). */
  yourOpening: "In your own voice",
  noRead: "Not read",
  counted: "Counted",
  judged: "Judged against the guidelines",
  noFaults: FIT.noFaults,
  model: FIT.model,
  guideline: "Guideline",
  situation: "Where it's given",
  script: "The script",
  change: "What to change",
  answers: "Answers",
  reads: "Reads",
  noTake: "–",
  noScore: "Counts as they were, week by week. No score.",
  comesBackTo: "Comes back to",
} as const
