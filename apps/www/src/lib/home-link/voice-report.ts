/**
 * Reports a voice-lane failure to the native log (`reportFailure`), under
 * the port the copy for home has always named.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

/** The port every failure of the copy for home is told under. */
const PORT = "voice notes (copy for home)"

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
