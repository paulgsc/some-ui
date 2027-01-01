/**
 * What only the daily run uses (`ROUTINE.md` §3, §5), by its scripts. An
 * entry of its own, so the phone's build carries none of it.
 */
export { oddsOfFile } from "./odds"
export type { Get } from "./read-postings"
export { readPostings } from "./read-postings"
export type { GetPage } from "./posting-page"
export type { Found, Suggested } from "./suggested"
export { findSuggested, parseSuggested } from "./suggested"
export type { Work } from "./suggestions"
export { parseSuggestionsIndex, suggestionsFor } from "./suggestions"
export type { Fetched, Spoken, SpokenNote, SpokenReader } from "./spoken"
export {
  parseSpokenListing,
  SPOKEN_READERS,
  spokenOf,
  standingAfter,
} from "./spoken"
export type { Draft, JobNames } from "./draft"
export { draftFindings, jobNamesIn, parseDraft } from "./draft"
