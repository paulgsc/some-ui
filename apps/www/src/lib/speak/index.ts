/**
 * Notes said from the phone's menu, on any screen (#4724): a desk of takes on
 * the take pattern (`lib/takes-desk`'s `patternDesk`), many beside each
 * other, each take's line what it is about (`./subjects`). Each goes home as
 * a soundbite whose ref is that line, as soon as it is said, and home has it
 * in Takes. It answers, closes and declines nothing.
 *
 * It is the shell's and no screen's, so one begun on a page goes on over the
 * next, about what it was begun on; leaving the app ends and keeps it (VC4).
 * At most three minutes, as Takes' own; Let go sets one aside, kept.
 *
 * Phone-only (`build.paths.ts`).
 */
import { createListeners } from "@some-ui/core-utils"
import { engage } from "@some-ui/engagement"
import { phoneMicrophone, stopPlaying } from "@some-ui/voice-capture"

import { patternDesk, patternPort } from "@/lib/takes-desk"
import type { DeskShape } from "@/lib/takes-desk/pattern"

import { staysHome, talkedOver } from "./subjects"

export type { Take as SpokenNote } from "@/lib/takes-desk"

/** Three minutes at the soundbites' bitrate: under the 1 MiB home takes one note at. */
const MAX_MS = 180_000
/** A tap this soon after a note reached its three minutes was meant to end it. */
const LATE_STOP_MS = 2_000
/** And one this soon after the tap that ended it was the same tap, twice. */
const TWICE_MS = 700
/** As long as a reload waits for a note to be stored. */
const FINISH_MS = 5_000
/** How far short of its time the page's clock may read as a note ends at it. */
const SHORT_OF_IT_MS = 300
/** As Takes keeps: forty full ones are about 29 MB, and each leaves once home holds it. */
export const SPOKEN_MAX = 40

const LIMITS = { max: SPOKEN_MAX, maxMs: MAX_MS }

/** What the screen that shows now is about; null where nothing is said. */
let showing: string | null = null
/** The last screen showing while the note under way was said whose words stay home. */
let over: string | null = null

/** A screen about `subject` shows, whatever is being said. */
export function showsScreen(subject: string | null): void {
  showing = subject
  if (subject !== null && staysHome(subject)) over = subject
}

export const SPEAK_SHAPE: DeskShape = {
  takes: { per: "many", max: SPOKEN_MAX, full: "make-room" },
  play: "each",
  lineOf: (about) => (over === null ? about : talkedOver(about, over)),
}

/** The desk, for the copy home (`lib/home-link`). */
export const speakDesk = patternDesk({
  key: "some-ui:spoken-notes",
  screen: "speak",
  from: "speak",
  dbName: "some-ui.spoken-notes",
  limits: LIMITS,
  shape: SPEAK_SHAPE,
})

export const sweepSpoken = speakDesk.sweep

type SpeakPort = ReturnType<typeof patternPort> & {
  /**
   * The menu's tap: starts a note about `subject`, over whatever played, or
   * ends the one under way, whatever it is about. `instead` is a note said
   * again: that one leaves the list once this is kept.
   */
  readonly tap: (subject: string, instead?: string) => void
  /** Closes what was said of a note: said once, wherever it was. */
  readonly close: (saying: object) => void
  readonly isClosed: (saying: object) => boolean
  /** Whether the last note ended by itself, its time up. */
  readonly isTimeUp: () => boolean
  /** Whether a tap now would be one meant to end it, which starts nothing. */
  readonly isLateStop: () => boolean
  /**
   * Whether a note was asked for while there is no room: nothing is recorded
   * then, and it is said only once asked. One object while it is so.
   */
  readonly refused: () => object | null
  /** Whether a note is under way: the menu then stays in reach. */
  readonly isUnderWay: () => boolean
  /**
   * Ends a note under way and settles once it is kept: before the page
   * reloads, which would lose it. At once while none is; a phone that takes
   * too long to store it holds nothing up for good.
   */
  readonly finish: () => Promise<void>
}

/** Videos on the page stop too: the kit plays none of those. */
function quiet(): void {
  stopPlaying()
  for (const media of document.querySelectorAll("audio, video"))
    if (media instanceof HTMLMediaElement) media.pause()
}

/** A desk's notes, as the menu takes them: the phone's, or a test's. */
export function speakPort(desk: Parameters<typeof patternPort>[0]): SpeakPort {
  const port = patternPort(desk)
  const { pattern } = port
  const closed = new WeakSet()
  let asked: object | null = null
  const listeners = createListeners()
  // One the microphone refused was never begun, so it isn't counted.
  let isNew = false
  // When the note under way reaches its time, and when the last one did, if
  // nothing ended it first: by the page's own clock, which no setting moves.
  let upAt: number | null = null
  let stoppedAt: number | null = null
  let timeUpAt: number | null = null
  pattern.subscribe(() => {
    const { take } = pattern.getSnapshot()
    if (take.kind === "opening") timeUpAt = null
    if (take.kind === "recording")
      upAt = performance.now() + take.capMs - take.elapsedMs
    else if (upAt !== null) {
      const now = performance.now()
      if (now >= upAt - SHORT_OF_IT_MS) timeUpAt = now
      upAt = null
    }
    if (!isNew || take.kind !== "recording") return
    isNew = false
    engage({
      pipeline: "bites",
      affordance: "note",
      surface: "apk",
      at: new Date().toISOString(),
      kind: "taken",
    })
  })
  const isUnderWay = (): boolean => pattern.getSnapshot().take.kind !== "idle"
  const isLateStop = (): boolean => {
    const now = performance.now()
    return (
      (timeUpAt !== null && now - timeUpAt < LATE_STOP_MS) ||
      (stoppedAt !== null && now - stoppedAt < TWICE_MS)
    )
  }
  return {
    ...port,
    isTimeUp: () => timeUpAt !== null,
    isLateStop,
    close: (saying): void => {
      closed.add(saying)
    },
    isClosed: (saying) => closed.has(saying),
    tap: (subject, instead): void => {
      const { take, answers } = pattern.getSnapshot()
      if (take.kind === "recording") {
        upAt = null
        stoppedAt = performance.now()
      } else if (instead === undefined && isLateStop()) return
      const isFull = take.kind === "idle" && port.getSnapshot().noRoom !== null
      asked = isFull ? {} : null
      listeners.notify()
      if (isFull) return
      isNew = take.kind === "idle"
      // Another screen recording keeps the microphone, and this is refused.
      if (take.kind === "idle")
        over = showing !== null && staysHome(showing) ? showing : null
      if (take.kind === "idle" && phoneMicrophone.holder() === null) quiet()
      pattern.tap(answers ?? subject, instead ?? null)
    },
    subscribe(listener): () => void {
      const stops = [port.subscribe(listener), listeners.add(listener)]
      return (): void => {
        for (const stop of stops) stop()
      }
    },
    refused: () => (port.getSnapshot().noRoom === null ? null : asked),
    isUnderWay,
    finish: () =>
      new Promise((resolve) => {
        pattern.leave()
        const check = (): void => {
          if (isUnderWay()) return
          clearTimeout(enough)
          stop()
          resolve()
        }
        const stop = pattern.subscribe(check)
        const enough = setTimeout(() => {
          stop()
          resolve()
        }, FINISH_MS)
        check()
      }),
  }
}

let phone: SpeakPort | null = null

/** The phone's own. */
export function phoneSpeak(): SpeakPort {
  phone ??= speakPort(speakDesk)
  return phone
}
