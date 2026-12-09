/**
 * The cuts a conversation is rendered in, each by the name of the frame it
 * is drawn in (burn-ins' `PORTRAIT` and `LANDSCAPE`). A closed union: home's
 * feed names each file of an episode by one (PDG2 d2, #3599). On its own,
 * with nothing it imports, so the phone's episode list reads it alone.
 */
export const CUTS = ["portrait", "landscape"] as const
export type Cut = (typeof CUTS)[number]
