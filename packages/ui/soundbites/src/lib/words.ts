/**
 * The Soundbites page's own words about the six it keeps: what the next
 * one replaces at the cap, and why. One pure table, in the person's terms
 * (CLAUDE.md, "State in the person's terms"); a take's own words are the
 * take pattern's (`TAKE_WORDS`).
 */
import type { NoRoom } from "@some-ui/voice-capture"

import type { Soundbite } from "./types"

/**
 * Why the next one replaces the one it does, as `./policy` orders them: the
 * owner deleted it, it stands aside, or it is the oldest still listed that may
 * leave: on home, its sound gone from home too, or sent home and not known to
 * be on the one this phone is paired with now.
 */
export type ReplacedBy =
  | "deleted"
  | NonNullable<Soundbite["standing"]>
  | "home"
  | "lost"
  | "away"

export const SOUNDBITE_WORDS = {
  /** Before the time of the one the next replaces unless another is picked. */
  fullReplaces: "Full. Unless you pick another below, your next one replaces",
  /** After that time: why that one, in the order room is made (`./policy`). */
  whichGoes: {
    deleted: ", one you deleted for good",
    "set-aside": ", one you set aside",
    earlier: ", an earlier take",
    home: ", the oldest home has",
    lost: ", one whose sound is gone, from home too",
    away: ", one sent home, not on this phone",
  } satisfies Readonly<Record<ReplacedBy, string>>,
  /** Full, and none of these may leave for the next one. */
  fullNoneLeaves: {
    untilHome:
      "Full. These stay on this phone until a home it's paired with has them, and then your next one replaces one home has: one you set aside first, then an earlier take, then the oldest.",
    checking:
      "Full. Checking which of these home has, so your next one can replace one of those.",
  } satisfies Readonly<Record<NoRoom, string>>,
  unreadable:
    "Couldn't read what's on this phone. If it is full, your next one replaces one that can go, or isn't kept while none can.",
} as const

/**
 * Why the next one replaces `replaced`: `held` says whether home holds it,
 * and `lacks` whether home answered it has no sound for it (OHS1).
 */
export function replacedBy(
  replaced: Soundbite,
  held: (id: string) => boolean,
  lacks: (id: string) => boolean
): ReplacedBy {
  if (replaced.deletedAt !== undefined) return "deleted"
  if (replaced.standing !== undefined) return replaced.standing
  if (lacks(replaced.id)) return "lost"
  return held(replaced.id) ? "home" : "away"
}
