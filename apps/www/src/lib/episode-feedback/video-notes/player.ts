/**
 * Starting the video: `HTMLMediaElement.play()` is a wait on the WebView's
 * media player, which we do not own, so it goes through `callForeign` (F1).
 * A play a pause cut short is the person's own act, not a failure.
 */
import type { ForeignPort } from "@some-ui/intent-kit"
import { callForeign, reportFailure } from "@some-ui/intent-kit"

/** Starting a local file: the player answers at once or not at all. */
const PLAY_DEADLINE_MS = 10_000

const PORT: ForeignPort = {
  name: "video player (play)",
  classify: (error) =>
    error instanceof DOMException && error.name === "NotSupportedError"
      ? {
          kind: "unavailable",
          retryable: false,
          summary: "The phone can't play this video.",
        }
      : {
          kind: "unknown",
          retryable: true,
          summary: "The video didn't start. Try again.",
        },
  report: (failure) => {
    // A pause before the play began: the person's own act.
    if (failure.error.cause instanceof DOMException) {
      if (failure.error.cause.name === "AbortError") return
    }
    reportFailure(failure)
  },
}

/** Plays `video`; what came of it is reported, never thrown. */
export function playVideo(video: HTMLMediaElement): void {
  callForeign({
    port: PORT,
    deadlineMs: PLAY_DEADLINE_MS,
    start: () => video.play(),
  })
}
