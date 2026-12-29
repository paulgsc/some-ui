/**
 * Every word the phone says about being signed in to home (SIGNIN1, #3087):
 * the sign-in mark on every screen, its sheet, the notice when home stops
 * knowing the phone, and Settings › Home's first line. Pure, and the one
 * place those words live, so they say what is kept where and since when,
 * never the machinery (`__tests__/sign-in-words.test.ts`).
 *
 * On the phone "signed in" means paired with home and known there: the
 * phone's own record needs no sign-in, and pairing is how it signs in to
 * home (docs/calls/C470.json).
 */
import { assertNever } from "@some-ui/core-utils"

import type { HomeBlockedReason } from "@/lib/device-backend/native-http/no-answer"
import { dayAndTime } from "@/lib/format"

import { hostOf } from "./address"
import type { Seen } from "./first-run"
import type { HomeLinkState, PairFailure, UnpairedNote } from "./model"
import { BLOCKED_LINE } from "./words"

/** Which of the mark's looks the phone is in. */
export type SignedIn =
  /** The phone's record is being read. */
  | "reading"
  /** Paired, and home hasn't said otherwise. */
  | "in"
  /** Paired, and home isn't answering just now. */
  | "away"
  /** Not paired. */
  | "out"
  /** Paired, and home stopped knowing the phone. */
  | "lost"

export type SignInView = {
  readonly signedIn: SignedIn
  /** The mark's spoken name, with how it stands. */
  readonly label: string
  /** The sheet's first line, and Settings › Home's. */
  readonly line: string
  /** What the sheet says under it, a sentence each. */
  readonly notes: ReadonlyArray<string>
  /** The sheet's one way on, to Settings › Home. */
  readonly action: string
}

/** A day the phone paired: its date. */
const pairedOn = (t: number): string =>
  new Date(t).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })

/**
 * A build with no way to keep a pairing, on load or on pairing (#3972): no
 * retry changes it, so it says what to do instead.
 */
const CANT_PAIR =
  "This copy of the app can't keep a pairing, so it can't pair with home. To pair, install the app's latest build."

/**
 * What an unpaired phone's lists don't show: Korean lessons home has (C2939),
 * and study sessions that left for it (#4363).
 */
const LESSONS_WAIT =
  "Any Korean lesson missing from your shelf shows again once this phone is paired, unless you removed it. So does any older study session, once it is paired with the same home."

/** Why the phone is not paired, said once (Settings › Home and the sheet). */
export const UNPAIRED_NOTES: Readonly<Record<UnpairedNote, string>> = {
  unpaired: "Signed out of home.",
  "unpaired-offline":
    "Signed out on this phone. Home didn't answer, so it may still hold this phone's key until it expires: sign out everywhere on your computer to end it now.",
  lost: `This phone's pairing didn't survive a restore. Pair again; to end the old one, sign out everywhere on your computer. ${LESSONS_WAIT}`,
  unreadable: `This phone couldn't read its pairing just now. Restart the app to try again. Pairing again replaces it; to end the old one, sign out everywhere on your computer. ${LESSONS_WAIT}`,
  "cant-pair": CANT_PAIR,
}

/**
 * What an unpaired phone that remembers a pairing (`seen`) says of its
 * lessons beside `note`; null where the note says it, or there was none. A
 * restore leaves no note of its own (`./first-run`'s `restored`).
 */
export function lessonsLine(
  note: UnpairedNote | null,
  seen: Seen
): string | null {
  const wasPaired =
    seen === "paired" || seen === "restored" || seen === "unpaired"
  return wasPaired && note !== "lost" && note !== "unreadable"
    ? LESSONS_WAIT
    : null
}

export const SIGN_IN = {
  /** The sheet's title, the same in every look. */
  title: "This phone and home",
  /** What being signed in is, said in every look's sheet. */
  what: "Home is your own computer at home. While this phone is signed in there, what you keep here goes there too, whenever the app is open on your home network.",
  pair: "Pair with home",
  pairAgain: "Pair again",
  settings: "Home settings",
  /** The notice when home doesn't know the phone. */
  lostNotice:
    "Home doesn't know this phone any more. What you do stays here until you pair again.",
} as const

/**
 * Signing out of home and pairing again, in Settings › Home (SIGNIN3,
 * #3089): what each place keeps, never what is deleted, since neither
 * deletes anything.
 */
export const SIGN_OUT = {
  button: "Sign out of home",
  ask: (host: string): string => `Sign out of home at ${host}?`,
  keeps: [
    "This phone keeps what you made on it. Korean lessons home already has, and older study sessions, leave this phone's lists, and come back once it pairs with this home again.",
    "Home keeps everything already sent to it.",
    "From now on, what you do stays on this phone until it pairs again.",
  ],
  yes: "Yes, sign out",
  signingOut: "Signing out...",
  /** The way out while home is told (C2456): the phone forgets its key anyway. */
  dontWait: "Don't wait for home",
  stay: "Stay signed in",
  notForgotten:
    "This phone couldn't forget its key, so it is still signed in. Try Sign out of home again.",
  pairAgain: SIGN_IN.pairAgain,
  pairAgainLead:
    "Pairing again signs this phone in anew, in place of the sign-in home forgot. What home already holds stays as it is, and what it doesn't hold yet goes there.",
} as const

/**
 * Why the phone can't reach home though home may be right there (NA1,
 * #3099), and what that means for what the person does. Never "away": the
 * phone may well be at home.
 */
const BLOCKED: Readonly<Record<HomeBlockedReason, string>> = {
  name: `${BLOCKED_LINE.name} What you do waits on this phone.`,
  trust: `${BLOCKED_LINE.trust} What you do waits on this phone.`,
  door: `${BLOCKED_LINE.door} What you do waits on this phone.`,
  held: `${BLOCKED_LINE.held} What you do waits on this phone.`,
}

/** The day the phone paired, as a clause, or nothing for a pairing kept before it was kept. */
const since = (at: number | null, day: (t: number) => string): string =>
  at === null ? "" : `, since ${day(at)}`

/** What the phone says of being signed in to home, from the link's state. */
export function signInView(
  state: HomeLinkState,
  when: { day: (t: number) => string; moment: (t: number) => string } = {
    day: pairedOn,
    moment: dayAndTime,
  },
  /** What this phone remembers of its pairing: one it had says what waits for the next. */
  seen: Seen = ""
): SignInView {
  const { link } = state
  switch (link.kind) {
    case "reading": {
      return {
        signedIn: "reading",
        label: "Home: looking",
        line: "Looking for this phone's pairing.",
        notes: [],
        action: SIGN_IN.settings,
      }
    }
    case "unpaired": {
      return {
        signedIn: "out",
        label: "Home: not signed in",
        line: "Not signed in to home.",
        notes: [
          ...(link.note === null ? [] : [UNPAIRED_NOTES[link.note]]),
          ...(lessonsLine(link.note, seen) === null ? [] : [LESSONS_WAIT]),
          "What you do stays on this phone.",
          SIGN_IN.what,
        ],
        // A build that can't keep a pairing offers none (#3972).
        action: link.note === "cant-pair" ? SIGN_IN.settings : SIGN_IN.pair,
      }
    }
    case "paired": {
      const host = hostOf(link.base)
      // The name the owner gave this phone as it paired (SIGNIN7, C478):
      // said as the name it paired with, which a rename on the lan web since
      // doesn't reach, so it stays true.
      const as = link.name === null ? "" : `, paired as ${link.name}`
      const signedIn = `Signed in to home at ${host}${as}${since(link.since, when.day)}.`
      const { standing } = link
      if (standing.kind === "forgotten") {
        return {
          signedIn: "lost",
          label: "Home: no longer signed in",
          line: `Home didn't know this phone when the phone last asked, on ${when.moment(standing.at)}.`,
          notes: [
            "What you do stays on this phone until you pair it again. Nothing on the phone or on home was deleted.",
            "Home forgets a phone when you sign out everywhere, or when it hasn't heard from the phone for a long while. If home's sign-in was only off for a while, this clears the next time this phone sends something home.",
          ],
          action: SIGN_IN.pairAgain,
        }
      }
      if (state.blocked !== null) {
        return {
          signedIn: "away",
          label: "Home: signed in, can't reach it",
          line: signedIn,
          notes: [BLOCKED[state.blocked.reason], SIGN_IN.what],
          action: SIGN_IN.settings,
        }
      }
      if (state.away !== null) {
        return {
          signedIn: "away",
          label: "Home: signed in, not answering",
          line: signedIn,
          notes: [
            "Home isn't answering right now, so what you do waits on this phone and goes once home answers.",
            SIGN_IN.what,
          ],
          action: SIGN_IN.settings,
        }
      }
      return {
        signedIn: "in",
        label: "Home: signed in",
        line: signedIn,
        notes: [SIGN_IN.what],
        action: SIGN_IN.settings,
      }
    }
    default: {
      return assertNever(link)
    }
  }
}

/** The mark's tone in each look: muted, settled, or asking to be looked at. */
export const TONE_OF: Readonly<Record<SignedIn, "quiet" | "ok" | "warn">> = {
  reading: "quiet",
  out: "quiet",
  in: "ok",
  away: "warn",
  lost: "warn",
}

/** What a pairing that didn't take says, with the host it was tried at. */
export function pairFailureLine(failure: PairFailure, host: string): string {
  switch (failure) {
    case "unreachable": {
      return `Couldn't reach ${host}. Are you on the home network?`
    }
    case "untrusted": {
      return `This phone doesn't trust ${host}'s certificate. Nothing was sent.`
    }
    case "no-name": {
      return `This phone couldn't look up ${host} on this network. Check the address, or try again in a while. Nothing was sent.`
    }
    case "bad-code": {
      return "That code didn't work. Codes work once, for 10 minutes. Get a new one on your computer."
    }
    case "too-many": {
      return "Home has had too many pairing tries. Try again later."
    }
    case "busy": {
      return `${host} is busy. Try again in a moment.`
    }
    case "not-set-up": {
      return `${host} can't pair phones: passkey sign-in isn't set up there.`
    }
    case "not-home": {
      return `${host} doesn't answer as home. Check the address your computer shows.`
    }
    case "not-kept": {
      return "This phone couldn't keep the pairing. Get a new code and try again."
    }
    case "cant-keep": {
      return CANT_PAIR
    }
    case "stopped": {
      return `You stopped pairing, and this phone isn't paired with ${host}. If the code doesn't work again, get a new one on your computer.`
    }
    case "other": {
      return "Pairing failed. Get a new code and try again."
    }
    default: {
      return assertNever(failure)
    }
  }
}

/** The pairing form's words, in Settings › Home and in the welcome. */
export const PAIR_FORM = {
  /** Settings › Home's button that opens the form, unpaired. */
  open: "Pair...",
  address: "Home's address",
  addressHint: "The address your computer shows beside the code.",
  homeAt: (host: string): string => `Home at ${host}`,
  notHttps:
    "Pairing needs a secure address: type the one your computer shows, as it shows it.",
  code: "Code from your computer",
  name: "Name this phone (optional)",
  nameHint: "Only you see it, in home's list of phones.",
  nameRefused:
    "A name can be up to 40 characters, with no hidden or line-breaking characters.",
  pair: "Pair",
  pairWith: (host: string): string => `Pair with ${host}`,
  pairing: "Pairing...",
  /** The way out while pairing (C2456). */
  stop: "Stop pairing",
  /** Let go while the phone was keeping the pairing: what it holds is read. */
  checking: "Checking whether this phone kept the pairing...",
  cancel: "Cancel",
  sends: "Sends only this code.",
  sendsWithName: "Sends only this code and the name you typed.",
} as const

/**
 * The first run's welcome on a phone not paired with home (SIGNIN2, #3088):
 * what home is, where the code comes from, and that saying no keeps
 * everything here.
 */
export const WELCOME = {
  title: "Pair this phone with home",
  lead: "Home is your own computer at home. Paired, this phone keeps a copy of what you do there, whenever the app is open on your home network.",
  restored: `A pairing stays with the phone it was made on, and doesn't come back from a backup, so this phone needs pairing again. ${LESSONS_WAIT}`,
  steps: [
    "On your computer, open Settings, then Account, then Phones, and choose Pair a phone.",
    "Type the address and the code it shows here.",
  ],
  notNow: "Not now",
  notNowNote:
    "Everything stays on this phone. You can pair any time from the mark at the top of the screen, or Settings, Home.",
} as const
