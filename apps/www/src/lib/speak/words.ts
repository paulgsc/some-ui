/**
 * What the menu's Speak tab, its notices and the notes at the end of a page
 * say (#4724), in the person's terms. One pure table; how a take ended is the take pattern's words, but
 * for the two this says its own way.
 */
import { dayOf, dayWords } from "@some-ui/core-utils"
import type { TakeWords } from "@some-ui/voice-capture"
import { TAKE_WORDS } from "@some-ui/voice-capture"

export const SPEAK_WORDS = {
  tab: "Speak",
  /** Stopped, and on its way to the phone's storage. */
  keeping: "Keeping",
  /** For a screen reader: the tab shows the time while it records. */
  start: "Speak a note",
  stop: "Stop, and keep the note",
  /** For a screen reader, while it is stored. */
  keepingLabel: "Keeping the note",
  /** The last of its three minutes: what is left, in the time's place. */
  left: (seconds: number): string => `${seconds}s left`,
  again: "Say it again",
  full: "40 notes wait on this phone for home, so there's no room for another. They go once this phone reaches home.",
  /** What a pull reads again of these. */
  pullWhat: "what you said here",
} as const

/** When a note was said: "today 10:14 AM". */
const saidAt = (iso: string, now: Date): string =>
  `${dayWords(iso, dayOf(now))} ${new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })}`

/** The notes said on a page, at its end. */
export const NOTES_HERE_WORDS = {
  /** The one line, closed: how many, and when the newest was said. */
  line: (count: number, newest: string, now: Date): string =>
    count === 1
      ? `1 note, ${saidAt(newest, now)}`
      : `${count} notes, last ${saidAt(newest, now)}`,
  saidAt,
  said: (words: string): string => `“${words}”`,
  silent: "Home heard no words in this one.",
  notHeard: "Home hasn't heard this one yet.",
  /** Home has it, and its last answer here didn't list it. */
  unknown: "Home has this one. Look in Takes for its words.",
  play: "Play",
  stop: "Stop",
  letGo: "Let it go",
  /** For a screen reader, which note a button is of. */
  of: (action: string, at: string, now: Date): string =>
    `${action} the note said ${saidAt(at, now)}`,
  fetching: "Getting it from home…",
  unplayable:
    "That one didn't play. If it's only on home, it plays once this phone reaches home.",
  older: "Older ones may be in Takes",
} as const

/** A note that ran to the end of its time, before how it was kept. */
export const TIME_UP = "That's three minutes, the longest a note can be."

export const SPEAK_TAKE_WORDS: TakeWords = {
  ...TAKE_WORDS,
  ended: {
    ...TAKE_WORDS.ended,
    kept: "Kept, at the end of its page.",
    unheard: "I didn't hear anything. It's kept all the same.",
  },
}
