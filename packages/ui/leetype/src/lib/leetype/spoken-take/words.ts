/**
 * What the record screen says while the phone keeps no new answer: of any
 * answer, and of a spoken one alone (its audio needs room of its own).
 */
import type { NoRoom } from "@some-ui/voice-capture"

export const NO_ROOM_WORDS: Readonly<
  Record<"anyAnswer" | "spokenAnswer", Readonly<Record<NoRoom, string>>>
> = {
  anyAnswer: {
    untilHome:
      "This phone has kept as many answers as it can until a home it's paired with has the ones on it.",
    checking:
      "This phone has kept as many answers as it can. Checking which of them home has, to make room for another.",
  },
  spokenAnswer: {
    untilHome:
      "This phone has kept as many recorded answers as it can until a home it's paired with has the ones on it. You can still type one.",
    checking:
      "This phone has kept as many recorded answers as it can. Checking which of them home has, to make room for another. You can still type one.",
  },
}
