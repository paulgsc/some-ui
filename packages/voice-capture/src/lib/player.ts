/**
 * Plays a recording's audio, one `Audio` element a playback. VC4
 * (`./take-pattern`): a playback ends when the page is hidden.
 */
import { onPageVisibility } from "./page"

/** One playback of a recording's audio. */
export type Playback = {
  /** Settles when the playback ends, fails or is stopped. */
  ended: Promise<void>
  /** Stops it and releases what it holds. Safe to call twice. */
  stop: () => void
}

export type Player = { play: (audio: Blob) => Playback }

/**
 * Whether the page is hidden, now and on each change; returns the
 * unsubscribe.
 */
export type WatchPage = (listener: (hidden: boolean) => void) => () => void

/** What plays now, on any screen. */
const playing = new Set<Playback>()

/**
 * Stops every playback under way, whichever screen's it is: a note said from
 * the phone's menu starts over a screen that may be playing one (#4724).
 */
export function stopPlaying(): void {
  for (const { stop } of [...playing]) stop()
}

/**
 * Plays through an `Audio` element. `ended` settles once, whichever comes
 * first: the audio ending, `play()` or the media failing, `stop()`, or the
 * page being hidden (VC4). The object URL is released then too, and the
 * page is no longer watched.
 */
export function elementPlayer(watchPage: WatchPage = onPageVisibility): Player {
  return {
    play(audio): Playback {
      const url = URL.createObjectURL(audio)
      const element = new Audio(url)
      let settle: () => void = () => undefined
      const ended = new Promise<void>((resolve) => {
        settle = resolve
      })
      let done = false
      // Read through a call: the watch below may set `done` before it returns.
      const stopped = (): boolean => done
      let unwatch: (() => void) | null = null
      const stop = (): void => {
        if (done) return
        done = true
        playing.delete(playback)
        unwatch?.()
        unwatch = null
        element.pause()
        URL.revokeObjectURL(url)
        settle()
      }
      const playback: Playback = { ended, stop }
      element.onended = stop
      element.onerror = stop
      // Answers at once: a page already hidden plays nothing.
      const watching = watchPage((hidden) => {
        if (hidden) stop()
      })
      if (stopped()) {
        watching()
        return playback
      }
      unwatch = watching
      playing.add(playback)
      element.play().catch(stop)
      return playback
    },
  }
}

/** The phone's player: the page's own visibility. */
export const audioPlayer: Player = elementPlayer()
