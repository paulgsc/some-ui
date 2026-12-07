/**
 * Where a read-aloud set is, as ENGAGE's places name it (CLK14;
 * `@some-ui/engagement`'s `READ_ALOUD_PLACES`, pipeline `topik`): the set
 * machine's phase (`../set-machine`), in the owner's words. Pure: the
 * runner (`adapter/hooks/use-read-aloud`) tells ENGAGE's places runtime
 * the place after each step.
 *
 * - **A rep's steps** are its places: the glyphs are its letters, the turn
 *   is the owner's turn, the audio is listening, the echo is saying it back,
 *   the gloss is its meaning.
 * - **An introduction is heard.** Its audio, and the hold after it while the
 *   word stays on screen, are both listening: the hold follows hearing it,
 *   and asks nothing of its letters, so leaving it reads as leaving the
 *   audio does.
 * - **A pause is not a stop.** It keeps the place it paused in; the app put
 *   away hides the places before the rep pauses, and shows them after it
 *   starts again (`use-read-aloud`'s runner).
 * - **A sitting that ran its time** is the set's own end, `time-up`.
 * - **No set yet** (`idle`, the start screen) is no place.
 */
import { assertNever } from "@some-ui/core-utils"
import type { SetPhase } from "@topik/lib/topik/read-aloud/set-machine"

/** A read-aloud set's places, as the engagement registry lists them. */
export type ReadAloudPlace =
  | "letters"
  | "your-turn"
  | "listening"
  | "echo"
  | "meaning"
  | "summary"
  | "time-up"

/** The place of `phase`; `before` is the place before it, which a pause keeps. */
export function placeOfPhase(
  phase: SetPhase,
  before: ReadAloudPlace | null
): ReadAloudPlace | null {
  switch (phase.name) {
    case "idle": {
      return null
    }
    case "glyphs": {
      return "letters"
    }
    case "turn": {
      return "your-turn"
    }
    case "audio":
    case "intro-audio":
    case "intro-hold": {
      return "listening"
    }
    case "echo": {
      return "echo"
    }
    case "gloss": {
      return "meaning"
    }
    case "summary": {
      return "summary"
    }
    case "paused": {
      return before
    }
    case "sitting-over": {
      return "time-up"
    }
    default: {
      return assertNever(phase)
    }
  }
}
