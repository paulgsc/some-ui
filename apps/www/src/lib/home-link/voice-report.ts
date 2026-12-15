/**
 * Reports a voice-lane failure to the native log (`reportFailure`), under
 * the port the copy for home has always named.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

/** The port every failure of the copy for home is told under. */
const PORT = "voice notes (copy for home)"

/**
 * Copies whose record storage would not keep (#3975), to the native log
 * when their count changes: each stays on this phone, tried again every
 * pass, and only the log says which step it is stuck at.
 */
export function reportedUnkept(count: number): void {
  reportFailure({
    port: PORT,
    error: {
      ...toIntentError(new Error("storage would not keep the copies' record")),
      summary: `${count} recording${count === 1 ? "" : "s"} couldn't be noted as going home: this phone's storage refused the note.`,
    },
  })
}

/** One note this phone failed to copy, to the native log (once per pass). */
export function reported(error: unknown): void {
  reportFailure({
    port: PORT,
    error: {
      ...toIntentError(error),
      summary: "A voice note couldn't be copied for home.",
    },
  })
}
