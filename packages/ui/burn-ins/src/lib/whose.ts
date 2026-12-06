/**
 * Whose a part of a conversation essay is, and the colour it is said in
 * (PDIP2, #3668): the owner's (their intuition, in their own voice) or the
 * agent's (the analysis, and the voice it wrote). The disclosure's lines
 * (`./disclosure`) and a caption's speaker chip (`./captions`) say it in
 * the same two colours, so a viewer reads one key.
 */

export const WHOSE = ["owner", "agent"] as const
export type Whose = (typeof WHOSE)[number]

export const WHOSE_TONES: Readonly<Record<Whose, string>> = {
  owner: "#d9b25a",
  agent: "#9fb7c8",
}
