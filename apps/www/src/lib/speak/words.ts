/**
 * What the menu's Speak tab and its notices say (#4724), in the person's
 * terms. One pure table; how a take ended is the take pattern's words, but
 * for the two this says its own way.
 */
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
} as const

/** A note that ran to the end of its time, before how it was kept. */
export const TIME_UP = "That's three minutes, the longest a note can be."

export const SPEAK_TAKE_WORDS: TakeWords = {
  ...TAKE_WORDS,
  ended: {
    ...TAKE_WORDS.ended,
    kept: "Kept.",
    unheard: "I didn't hear anything. It's kept all the same.",
  },
}
