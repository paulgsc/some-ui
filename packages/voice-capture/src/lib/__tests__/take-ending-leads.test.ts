/**
 * TWL1: the lint rule that keeps a take's ending said once knows every ending.
 *
 * - Claim: each sentence this package says as a take ends opens with one of
 *   the leads `one-owner/no-local-take-words` looks for (`takeEndingLeads`,
 *   packages/eslint), and each lead opens a sentence said here.
 * - Family: every ending (`TAKE_ENDING_WORDS`) and every reason the
 *   microphone refuses (`RECORDING_FAILURE_COPY`), whichever side changes.
 * - Proof: this file, over both tables, read whole. It lives
 *   here, with the kit as a dev dependency, so a change to either package
 *   runs it: CI tests only what changed and what depends on it (#4262 added a
 *   reason while this was the kit's test, and it didn't run).
 * - Tolerance: "Kept." has no lead, since one word would match every screen's
 *   own "Kept 5 s." line.
 */
import { takeEndingLeads } from "@some-ui/eslint-kit"
import { RECORDING_FAILURE_COPY } from "@voice-capture/lib/recorder"
import { TAKE_ENDING_WORDS } from "@voice-capture/lib/take-kit"
import { expect, it } from "vitest"

// `blocked` says the microphone's own reasons, below. Only it is taken out by
// name, so another ending that isn't a plain sentence doesn't compile here.
const { blocked: _blocked, ...endings } = TAKE_ENDING_WORDS

const SENTENCES = [
  ...Object.values(endings),
  ...Object.values(RECORDING_FAILURE_COPY),
].filter((sentence) => sentence !== "Kept.")

it("has a lead for every ending, and an ending for every lead (TWL1)", () => {
  expect(
    SENTENCES.filter(
      (sentence) => !takeEndingLeads.some((lead) => sentence.startsWith(lead))
    )
  ).toEqual([])
  expect(
    takeEndingLeads.filter(
      (lead) => !SENTENCES.some((sentence) => sentence.startsWith(lead))
    )
  ).toEqual([])
})
