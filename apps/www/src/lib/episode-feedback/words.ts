/**
 * What feedback on an episode says (SFEED6, #2745): every word in one pure
 * table, in the person's terms, held by its test to no machinery. The
 * categories are decision 7's fixed set (#2670), as the owner wrote them.
 */
import { counted, dayWords, formatTimecode, listed } from "@some-ui/core-utils"
import type { NoRoom } from "@some-ui/voice-capture"

import type { Category, Destination } from "./model"

export const CATEGORY_WORDS = {
  shallow: "Too shallow",
  technical: "Too technical",
  missedIntuition: "Missed my intuition",
  unsupported: "Wrong or unsupported",
  tooLong: "Too long",
  tooShort: "Too short",
  textClipped: "Text clipped",
  slideShakes: "A slide shakes",
  overlap: "Things overlap",
  hardToRead: "Hard to read",
  pacing: "Pacing",
  voice: "The voice",
  musicLoud: "Music too loud",
  subtitlesOff: "Subtitles off",
} as const satisfies Record<Category, string>

export const DESTINATION_WORDS = {
  nextFill: "Guides what the feed's next episode says",
  template: "Changes how the feed's episodes look and sound",
  defect: "A slide to fix",
} as const satisfies Record<Destination, string>

/** A feed's name as it reads mid-sentence. */
const inSentence = (name: string): string => name.replace(/^The /, "the ")

export const FEEDBACK_WORDS = {
  /** On an episode's page, under its video. */
  leave: "Leave a note here",
  at: (ms: number): string => `At ${formatTimecode(ms)}`,
  /** Why the video stays put while a note is open (NM1), and how to move it. */
  held: "The video stays here until you keep the note or tap Not now.",
  said: "What it said",
  shown: "How it looked or sounded",
  pick: "Pick what the note is about. Each goes where it belongs.",
  keep: "Keep the note",
  say: "Say it, if you like",
  sayLine:
    "What you say is kept with your takes and goes home like them, even if you don't keep the note. The newest take goes with the note.",
  sayNoRoom: {
    untilHome:
      "The phone already keeps forty takes that haven't reached home, so it can't keep another until some do.",
    checking:
      "The phone already keeps forty takes, so it can't keep another just now. Checking which of them home has, to make room.",
  } satisfies Readonly<Record<NoRoom, string>>,
  /** On the Feedback page. */
  spoken: "With what you said",
  cancel: "Not now",
  refused: {
    unwritable:
      "The phone couldn't keep this note. Your picks are still here; try again.",
    full: "The phone already keeps a thousand notes, so it can't keep another. Your picks are still here.",
    /** Why nothing makes room (KEY1): the record is append-only (SFEED6). */
    fullWhy: "Every note is kept for good, so none goes to make room.",
  },
  keptHere: "Note kept on this phone.",
  /**
   * The episode page's count of its notes: `n` shown, and `more` home gave
   * that this phone can't show. All there are only once home `isHeard`.
   */
  onThis: (n: number, more: number, isHeard: boolean): string => {
    const all = `${counted(n + more, "note")} on this episode${
      more === 0 ? "" : ` (${String(more)} not shown on this phone)`
    }`
    if (isHeard) return all
    return n + more === 0
      ? "Your notes on this episode aren't known yet"
      : `At least ${all}`
  },
  /** Where every note is kept, on the Feedback page. */
  kept: "The notes you left, on this phone or another on the same home. One left here goes home on its own while this phone is paired.",
  /** Notes home gave that this phone can't show: no room, or words it lacks. */
  more: (n: number): string =>
    `Home keeps ${counted(n, "more note")} that this phone can't show.`,
  /** Before home has been heard, with none kept here. */
  reading: "Looking for your notes on home…",
  /** What a drag down reads, as "Couldn't check … just now" says it. */
  pull: "your notes",
  /** The day home stored a note, as its place says since when. */
  day: dayWords,
  /** Under "Only on home", of a note left on another phone. */
  homeSince: (day: string): string => `Since ${day}.`,
  /** Why the page says nothing of home. */
  home: {
    unpaired: "This phone isn't paired with home, so the notes are only here.",
    older:
      "Home doesn't keep notes on episodes yet, so they wait on this phone.",
    /**
     * Home keeps some feeds' notes and not yet these (`names`, each a feed's
     * name, which may start "The").
     */
    notYet: (names: ReadonlyArray<string>): string =>
      `Home doesn't keep notes on ${listed(names.map(inSentence))} yet, so those wait on this phone until home runs a newer version.`,
    away: "Home didn't answer, so this is what the phone last knew of it.",
    busy: "This phone was busy with home just then, so this is what the phone last knew of it. Drag down to try again.",
  },
  /** The same, where there is no note to show. */
  noneHere: {
    unpaired:
      "This phone isn't paired with home, so notes you left on another phone don't show here.",
    away: "Home didn't answer, and this phone has no copy of your notes to show.",
    busy: "This phone was busy with home just then, and has no copy of your notes to show. Drag down to try again.",
  },
  goes: "Where it goes",
} as const
