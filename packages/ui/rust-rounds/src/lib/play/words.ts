/**
 * Every word Rust Rounds puts on the screen, in one pure table, so a test can
 * hold them to the owner's rules (#2231, #2235): no score, verdict, "you
 * said", level or streak, nothing that counts the time or says "done", and
 * no status code or internal name. rustc's own output is shown as printed, beside these words,
 * never in them; the pick is never set against it.
 *
 * A voice note's own words are the take pattern's (`@some-ui/voice-capture`'s
 * `TAKE_WORDS`), said by its parts: the take button, its line and
 * the note's row. They include the one time on screen, a take's elapsed time
 * against its cap and its length (the owner, 2026-10-31, epic #2368); none of
 * these words counts time.
 */
import type { BLOOM_STEPS } from "@rust-rounds/lib/formats"
import { assertNever } from "@some-ui/core-utils"
import type { ProgramRun, RustcRun } from "@some-ui/program-proof"

import type { LeftOut } from "@rust-rounds/lib/tutor-copy"
import type { Missing } from "./played"
import type { Title } from "./store"

type Aim = (typeof BLOOM_STEPS)[number]

export const WORDS = {
  title: "Rust Rounds",
  /** The Practice Home card's line, before any card has been played. */
  entryFresh: "Small Rust programs, and what rustc really did with them",
  continueAt: (concept: string, number: number): string =>
    `Continue: ${concept}, card ${number}`,
  start: "Start",
  menuHeading: "Pick a concept",
  mixed: "Mixed",
  newFromTutor: (concept: string, cards: number): string =>
    `New from the tutor: ${concept}, ${cards === 1 ? "1 card" : `${cards} cards`}`,
  refinesWaiting: (count: number): string =>
    count === 1 ? "1 note to say again" : `${count} notes to say again`,
  tutor: "Tutor",
  menu: "Menu",
  next: "Next",
  pin: "Pin",
  pinned: "Pinned",
  cardTitle: (concept: string, number: number): string =>
    `${concept} · card ${number}`,
  program: "The program",
  oneLineChanged: (line: number): string => `Line ${line} changed`,
  /** The card came up again, in a later turn. */
  playedBefore: "You've had this card before.",
  /** Whether it did isn't known here (C2923): home hasn't said, or this phone has no room for its answer. */
  playedNotKnown:
    "This phone doesn't know whether you've had this card before.",
  /** On the menu, in place of what is new, while this phone can't say. */
  newNotKnown: {
    unheard:
      "This phone hasn't read from home which cards you've played, so it can't say which are new.",
    "no-room":
      "This phone has room for the cards you played last. What you played before them is on home, so it can't say which cards are new.",
    elsewhere:
      "Some of what you played is at a home this phone isn't paired with now, so it can't say which cards are new.",
  } satisfies Readonly<Record<Exclude<Missing, "reading">, string>>,
  /** Next found no other card in this concept. */
  onlyCard: "The only card in this concept, again.",
  /** What the card on screen says of its voice note. */
  voiceNote: "Your note",
  /** A take an earlier opening left here, of which the phone holds no note. */
  noteMissing: "The note you started here wasn't kept. Tap to say it again.",
  /** The phone's room for voice notes is used up; on the menu and a card. */
  // It stays until a note is kept, and home may hold notes this phone hasn't
  // read of yet, so it says nothing of whether home has them (PO1).
  noRoom:
    "This phone has no room for another voice note. Sending notes home makes room. Every card still plays.",
  earlierNote: "Your earlier note",
  playEarlier: "Play your earlier note",
  stopEarlier: "Stop",
  /** Its audio is being read: from this phone, or from home once it left. */
  earlierNoteReading: "Getting your earlier note…",
  /** Neither this phone nor home gave its audio back. */
  earlierNoteUnplayable:
    "Your earlier note can't play right now: it isn't on this phone, and home didn't give it back. Say it again anyway.",
  fromTutor: "From the tutor",
  aim: {
    remember: "Recall it",
    understand: "Explain it",
    apply: "Use it",
    analyze: "Take it apart",
    evaluate: "Weigh it",
    create: "Make your own",
  } satisfies Readonly<Record<Aim, string>>,
  compilerPrinted: (compiler: string): string => `What ${compiler} printed`,
  compilerSaid: (compiler: string): string => `What ${compiler} said`,
  rustcSuggested: "rustc's suggested change",
  noRun:
    "No run of this program is on this phone yet. It shows here once home has run it and this phone has been near home.",
  /** A card whose program home could not run, or ran into a run this phone can't show. */
  noRunWillCome:
    "Home couldn't run this program, or ran it in a way this phone can't show, so no run of it will come. The card plays without one.",
  /** A card of a round home didn't take. */
  noRunRefused:
    "Home didn't take this round, so no run of it will come. The card plays without one.",
  /** A card of a round this phone couldn't read as home holds it. */
  noRunUnread:
    "This phone couldn't read what home holds of this round, so no run of it will show here. The card plays without one.",
  /** A card with no run in a build with no home: the viewer's sample. */
  noRunHere:
    "No run of this program comes with this sample. The card plays without one.",
  compiling: "rustc printed while compiling",
  printed: "It printed",
  printedNothing: "It printed nothing.",
  errorOutput: "It printed to its error output",
  notKept: "This phone couldn't save what you did last. It's still on screen.",
  copyForTutor: "Copy for a tutor",
  /** Under it, when home holds sittings this phone doesn't, or may (C2925, C2926). */
  copyLeavesOut: {
    some: "Some of what you played is at home and not on this phone, so it isn't in the copy.",
    unknown:
      "This phone can't tell just now whether home has more of what you played. If it does, that isn't in the copy.",
  } satisfies Readonly<Record<Exclude<LeftOut, "none">, string>>,
  copying: "Copying…",
  copied: "Copied. Paste it into any chat, then paste the reply below.",
  copyFailed: "Couldn't copy. Select the text below instead.",
  replyLabel: "The tutor's reply",
  takeReply: "Take it",
  replyEmpty: "Paste the tutor's whole reply first.",
  replyTaken: (concept: string, cards: number): string =>
    `Taken: ${cards === 1 ? "1 new card" : `${cards} new cards`} in ${concept}.`,
  replyAlreadyHere: "That round is already on this phone.",
  replyRefused: "That reply couldn't be taken. Send the tutor what to fix.",
  copyFix: "Copy what to fix",
  fixCopied: "Copied. Paste it back to the tutor.",
  showText: "Show the text",
  /** On every card: the way to the desk step (RR4c). */
  pasteError: "Paste an error",
  deskHeading: "An error from your own code",
  deskLabel: "Paste it as rustc printed it",
  deskSay: "Say what you make of it, if you like.",
  /** Back from the desk step; what was pasted goes to the tutor. */
  deskBack: "Back to the card",
  /** Beside a concept on the menu whose round was built from a pasted error. */
  yourError: "your error",
  backToCards: "Back to the cards",
  noMicrophone:
    "On my phone I'd tap here and say it out loud, and the note would be kept for the tutor. This sample has no microphone, so nothing is recorded: carry on.",
} as const

/** What compiled the program, and what ran it when that is a tool of its own. */
export const toolsOf = (run: ProgramRun): string =>
  "language" in run
    ? `tsc ${run.toolchain}${run.outcome === "compile-error" ? "" : ` · node ${run.node}`}`
    : `rustc ${run.toolchain}`

/** What the program came to, said plainly; its compiler's output follows as printed. */
export function runHeading(run: ProgramRun): string {
  if ("language" in run) {
    switch (run.outcome) {
      case "compile-error": {
        return "tsc found errors in it"
      }
      case "prints": {
        return "tsc took it, and it ran"
      }
      case "throws": {
        return "tsc took it, and it threw an error as it ran"
      }
      case "stopped": {
        return "It didn't run to its end"
      }
      default: {
        return assertNever(run)
      }
    }
  }
  switch (run.outcome) {
    case "compile-error": {
      return "rustc didn't compile it"
    }
    case "prints": {
      return "It compiled and ran"
    }
    case "panics": {
      return "It compiled, ran and panicked"
    }
    case "stopped": {
      return STOPPED[run.why]
    }
    default: {
      return assertNever(run)
    }
  }
}

const STOPPED: Readonly<
  Record<Extract<RustcRun, { outcome: "stopped" }>["why"], string>
> = {
  time: "It compiled, ran on and on, and the sandbox ended it",
  memory: "It compiled, used too much memory, and the sandbox ended it",
  output: "It compiled, printed too much, and the sandbox ended it",
  exit: "It compiled, ran and exited with a failure",
}

/** What the Practice Home card says: where to come back to, or what this is. */
export function entryLine(title: Title | null): string {
  return title === null
    ? WORDS.entryFresh
    : WORDS.continueAt(title.concept, title.number)
}
