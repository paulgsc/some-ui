/**
 * The readings, in one list: those the owner asked for in Quickfire (#4697),
 * which home keeps (`./asked`) and its page opens here, then those on their
 * machine (RR46, #4684), each with the command that opens it: `reading`,
 * paulgsc/dotfiles `docs/reading.md`.
 *
 * A kind holds how its command is made, so a new kind doesn't compile until it
 * says one, or what it waits for (`openingOf`). Each command does one thing: the
 * page can't see the owner's computer, so a step is done when they say it is.
 */
import { assertNever } from "@some-ui/core-utils"

import type { DeskSeen } from "@/lib/auth/desk/runtime"

import type { Asked } from "./asked"
import type { MarksSeen } from "./marks"

/**
 * Where a page is brought from when the machine doesn't have it: a file of one
 * of the owner's public repositories, at a commit named in full.
 */
type Source = {
  readonly repo: "dotfiles" | "some-ui" | "server"
  readonly commit: string
  readonly path: string
}

export type Reading = {
  readonly title: string
  /** One line: what it covers. */
  readonly covers: string
} & (
  | {
      /** A page of its own, on the machine as `~/readings/<name>`. */
      readonly kind: "page"
      readonly name: string
      /** Null for one already there. */
      readonly from: Source | null
    }
  /**
   * The newest week of Rust Rounds, which the machine brings from home. It has
   * no mark: another takes its place each week, and home names the weeks only
   * to a paired phone.
   */
  | { readonly kind: "rust-week" }
  /** One asked for in Quickfire, `name` its voice note's. */
  | { readonly kind: "asked"; readonly name: string }
)

/** A reading a mark can name: any but the week. */
export type Named = Reading & { readonly name: string }

/** Those on the owner's machine, in the order to read them. */
export const READINGS: ReadonlyArray<Reading> = [
  {
    kind: "page",
    name: "quickfire",
    from: null,
    title: "Quickfire's wait, derived from the code",
    covers:
      "Why Quickfire's cards took so long to reach your phone, and the fixes, each with links to the code.",
  },
  {
    kind: "page",
    name: "desk",
    from: {
      repo: "dotfiles",
      commit: "8645f1d8a5d8631eaf66cb75650fcaa3ca361f1e",
      path: "readings/desk.typ",
    },
    title: "Your desk and home: what would run",
    covers:
      "What the desk program reads, writes and sends, what someone holding its key could do, how to undo it, and what is left for you to decide.",
  },
  {
    kind: "rust-week",
    title: "This week's Rust Rounds",
    covers: "The newest week's tickets, with the exercises to work.",
  },
]

export const READINGS_WORDS = {
  title: "Readings",
  intro:
    "What there is to read. One you asked for in Quickfire opens here. For the others, copy the line and paste it in your computer's shell, inside tmux.",
  leftOut:
    "Earlier weeks of Rust Rounds aren't listed here. They open on your computer, once your desk is paired with home. A reading asked for while saying why you picked an answer shows here once it's answered.",
  read: "Read it",
  back: "All readings",
  program: "The program",
  from: (version: string): string => `From the official page, ${version}`,
  outcomes: {
    prints: "It prints:",
    "compile-error": "It doesn't compile:",
    panics: "It panics:",
    throws: "It throws:",
  },
  asked: "Said in Quickfire",
  saidOn: (when: string): string => `Said ${when}`,
  waits: "Not answered yet. What you say there is answered overnight.",
  unknown: "This page is too old to show what came of it. Reload it.",
  askedStale: "Home didn't answer just now. This is what it last said.",
  notMade: (about: string, why: string): string =>
    `${about}: no reading was made. ${why}`,
  noneAsked: "Said with no reading asked for",
  noneAskedHint: "If you did ask for one, say it again after a set of cards.",
  askingAsked: "Asking home what you asked for.",
  askedUnread: "Home didn't say what you asked for, so none of it is here.",
  gone: "Home has no reading by that name.",
  away: "Home didn't answer, so this reading isn't here.",
  unreadable: "This page is too old to show this reading. Reload it.",
  silent: "It prints nothing.",
  copy: (label: string, title: string): string =>
    `the command for “${title}”: ${label}`,
  copied: "Copied. Paste it in your shell.",
  asking: "Asking home whether your desk is paired.",
  unread:
    "Home didn't say whether your desk is paired, so this can't say how it opens.",
  step: (at: number, of: number): string => `Step ${at} of ${of}`,
  isSaved: "It's saved",
  notYet:
    "Not yet: save the page first. Once you press “It's saved” in step 1, the command to open it is here.",
  notSaved: "Show how to save it again",
  markRead: "Mark as read",
  markUnread: "Mark as unread",
  /** Which of several buttons of one name a screen reader is on. */
  marks: (label: string, title: string): string => `${label}: ${title}`,
  alreadyRead: "Already read",
  marking: "Telling home.",
  marksUnread:
    "Home didn't say which of these you've read, so all of them are here.",
  said: {
    read: "Marked as read. It's under Already read now.",
    unread: "Marked as unread. It's back in the list.",
    saved: "Kept. Only the command that opens it is left, on all your devices.",
    unsaved: "The step that saves it is back, on all your devices.",
    notMarked: "Home didn't take that. Try again.",
    unsure: "Home didn't say whether it took that. Ask it again.",
  },
  noDesk: "This one waits until your desk is paired with home.",
} as const

/** What a step's command writes on the owner's computer. */
type Writes =
  | "page"
  /** `reading NAME` starts a blank page where there is none. */
  | "blank-if-none"

/** What running it again does, by what it writes. */
export const AGAIN: Readonly<Record<Writes, string>> = {
  page: "Safe to run again: it never changes a page that's already there.",
  "blank-if-none":
    "Save the page first: with none there, this starts a blank one. Safe to run again: it closes the reading you had open, and changes no page.",
}

/** One plain command, which joins no other (C3144). */
export type Step = {
  readonly label: string
  /** One line: what it does. */
  readonly does: string
  readonly writes: Writes
  readonly command: `reading ${string}`
}

/** What a card offers: the commands to paste, in order, or what it waits for. */
export type Opening =
  | {
      readonly kind: "steps"
      readonly steps: readonly [Step, ...ReadonlyArray<Step>]
    }
  | { readonly kind: "waits"; readonly says: string }
  /** On this page, by its name. */
  | { readonly kind: "here"; readonly name: string }

/**
 * How `reading` opens now: by what home says of the owner's desk, and by
 * whether the owner has said this page is saved on their computer.
 */
export function openingOf(
  reading: Reading,
  desk: DeskSeen,
  marks: MarksSeen
): Opening {
  switch (reading.kind) {
    case "page": {
      const { name, from } = reading
      const opens = open(`reading ${name}`)
      return {
        kind: "steps",
        steps:
          from === null || isSaved(name, marks)
            ? [opens]
            : [save(name, from), opens],
      }
    }
    case "rust-week": {
      return weekOpening(desk)
    }
    case "asked": {
      return { kind: "here", name: reading.name }
    }
    default: {
      return assertNever(reading)
    }
  }
}

/** One marked read, while it is, was on the computer to be read. */
const isSaved = (name: string, marks: MarksSeen): boolean =>
  marks.kind === "known" &&
  (marks.read.has(name) || marks.saved?.has(name) === true)

/** `reading get`: it makes the page only where there is none, and says which. */
const save = (name: string, { repo, commit, path }: Source): Step => ({
  label: "Save the page on your computer",
  does: `If no page is in ~/readings/${name}, fetches that version of ${repo} and puts its page there.`,
  writes: "page",
  command: `reading get ${name} ${repo}@${commit}:${path}`,
})

const open = (command: Step["command"]): Step => ({
  label: "Open it",
  does: "Starts the page and prints its address, to open in your browser.",
  writes: "blank-if-none",
  command,
})

/** The machine brings a week from home, which only a paired desk can ask. */
function weekOpening(desk: DeskSeen): Opening {
  switch (desk.kind) {
    case "paired": {
      return { kind: "steps", steps: [open("reading week")] }
    }
    case "unpaired":
    case "none-here": {
      return { kind: "waits", says: READINGS_WORDS.noDesk }
    }
    case "reading": {
      return { kind: "waits", says: READINGS_WORDS.asking }
    }
    case "unread": {
      return { kind: "waits", says: READINGS_WORDS.unread }
    }
    default: {
      return assertNever(desk)
    }
  }
}

/** Every reading there is: those written for the owner, the newest first, then those on their machine. */
export const listOf = (asked: ReadonlyArray<Asked>): ReadonlyArray<Reading> => [
  ...asked.flatMap(({ note, answer }) =>
    answer?.outcome === "written"
      ? [{ kind: "asked" as const, name: note, ...answer.page }]
      : []
  ),
  ...READINGS,
]

/** `readings` in two: those marked read, and the rest, which stay in the list. */
export function byMark(
  readings: ReadonlyArray<Reading>,
  marks: MarksSeen
): {
  readonly listed: ReadonlyArray<Reading>
  readonly read: ReadonlyArray<Named>
} {
  const isRead = (reading: Reading): reading is Named =>
    "name" in reading && marks.kind === "known" && marks.read.has(reading.name)
  return {
    listed: readings.filter((reading) => !isRead(reading)),
    read: readings.filter(isRead),
  }
}
