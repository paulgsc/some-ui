/**
 * Starting the file, a video or audio: `HTMLMediaElement.play()` is a wait
 * on the WebView's media player, which we do not own, so it goes through
 * `callForeign` (F1). A play a pause cut short is the person's own act, not
 * a failure.
 */
import type { ForeignPort } from "@some-ui/intent-kit"
import { callForeign, reportFailure } from "@some-ui/intent-kit"

/** Starting a local file: the player answers at once or not at all. */
const PLAY_DEADLINE_MS = 10_000

const PORT: ForeignPort = {
  name: "media player (play)",
  classify: (error) => ({
    kind:
      error instanceof DOMException && error.name === "NotSupportedError"
        ? "unavailable"
        : "unknown",
    retryable: true,
    summary: "play() rejected",
  }),
  report: (failure) => {
    const { cause } = failure.error
    if (cause instanceof DOMException && cause.name === "AbortError") return
    reportFailure(failure)
  },
}

/**
 * Plays `media`; `failed` hears when it didn't start, other than by a pause
 * the person made, so the screen can say so.
 */
export function playMedia(media: HTMLMediaElement, failed: () => void): void {
  void callForeign({
    port: PORT,
    deadlineMs: PLAY_DEADLINE_MS,
    start: () => media.play(),
  }).outcome.then((outcome) => {
    if (outcome.status !== "failed") return
    const { cause } = outcome.error
    if (cause instanceof DOMException && cause.name === "AbortError") return
    failed()
  })
}
