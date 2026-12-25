/**
 * Where a record is kept (#4348, C2980): two facts, whether home has it and
 * whether this phone does, as one union, and the one table that says it. The
 * owner (2026-12-24): "it's kind of now difficult to tell when data is on
 * home […] and so the phone doesn't keep it […] and when data is on home,
 * but it's also on the phone because the phone hasn't let it go yet. And
 * when data is only on the phone."
 *
 * Every kind of record reads this, a recording or not. What else is true of
 * one (set aside, deleted for good, its sound let go as its week closed) is
 * said beside its place, and is none.
 *
 * - `HomeWord`: what home has told this phone of a record.
 * - `placeOf`: that, and whether this phone has it, as a `RecordPlace`.
 * - `placeSaid` and `placeWhy`: its words, and the line under them.
 *
 * Pure.
 */
import { assertNever } from "./assert-never"

/** What home has told this phone of a record, under the pairing it has now. */
export type HomeWord =
  /** Home has it, and since when, as an ISO time; null where this phone didn't note it. */
  | { readonly says: "has"; readonly since: string | null }
  /** Home answered that it has no sound for it any more (OHS1). */
  | { readonly says: "lost" }
  /** Not yet: it goes on its own while this phone is paired. */
  | { readonly says: "going" }
  /** Not yet, and nothing takes it there until something changes; null when this phone doesn't know of anything. */
  | { readonly says: "not-yet"; readonly until: Until | null }
  /** Home didn't take it, and why, as a clause ("it's longer than home keeps."); null when home gave no reason. */
  | { readonly says: "refused"; readonly because: string | null }
  /** This phone is still reading what home said. */
  | { readonly says: "unread" }

/** What a record that isn't going home waits for. */
export type Until =
  /** This phone being paired with home. */
  | "paired"
  /** Its Send. */
  | "sent"
  /** Its page being left, which sends it on its own (IW20). */
  | "left"
  /** Home running a version that keeps this kind. */
  | "newer-home"

/**
 * The rule that keeps a copy here of what home has. A copy no rule keeps
 * should have left, so it is `null`: a defect, said and counted as one.
 */
export type Keeps =
  /** None: it leaves on its own, soon (LG1). */
  | "leaving"
  /** Until home has what was noted with it too: a soundbite's (SBP1). */
  | "noted"
  /** The owner's choice in Studio: until Drive has it too (HF11). */
  | "drive"
  /** That choice, where this phone can't read it: none leaves (#4304). */
  | "unsure"
  /** This phone keeps every record of its kind for now (`HOME_KINDS`' `all`). */
  | "every"

/** Where a record is. */
export type RecordPlace =
  | { readonly at: "home"; readonly since: string | null }
  | {
      readonly at: "both"
      readonly since: string | null
      readonly keeps: Keeps | null
    }
  | {
      readonly at: "phone"
      readonly why: Extract<
        HomeWord,
        { readonly says: "lost" | "going" | "not-yet" | "refused" }
      >
    }
  /** It left for home, and this phone has no word now that home has it: paired with another since, or with none, or home lost its sound before the app started. */
  | { readonly at: "sent" }
  /** On neither: home has no sound for it, and this phone's own left. */
  | { readonly at: "gone" }
  /** Not known yet. */
  | { readonly at: "checking" }

/** The name of a place, for a list or a count split by it. */
export type PlaceName = RecordPlace["at"]

/** Every place, furthest from home first: the order parts of a count are listed in. */
export const PLACES = [
  "checking",
  "gone",
  "phone",
  "sent",
  "both",
  "home",
] as const satisfies ReadonlyArray<PlaceName>

/**
 * Where a record is, by home's word and whether this phone has it (`here`;
 * null while the store that would say isn't open yet). `keeps` is the rule
 * that keeps a copy here once home has it, asked only then.
 */
export function placeOf(
  word: HomeWord,
  here: boolean | null,
  keeps: () => Keeps | null
): RecordPlace {
  if (here === null || word.says === "unread") return { at: "checking" }
  switch (word.says) {
    case "has": {
      return here
        ? { at: "both", since: word.since, keeps: keeps() }
        : { at: "home", since: word.since }
    }
    case "lost": {
      return here ? { at: "phone", why: word } : { at: "gone" }
    }
    // A record leaves only on home's word (LG1), so one not here did go.
    case "going":
    case "not-yet":
    case "refused": {
      return here ? { at: "phone", why: word } : { at: "sent" }
    }
    default: {
      return assertNever(word)
    }
  }
}

/** Each place, as a row and a count say it. */
export const PLACE_WORDS: Readonly<Record<PlaceName, string>> = {
  home: "Only on home",
  both: "On home and this phone",
  phone: "Only on this phone",
  sent: "Sent home, not on this phone",
  gone: "Its sound is gone",
  checking: "Checking",
}

const KEEPS_WORDS: Readonly<Record<Keeps, string>> = {
  leaving: "It leaves this phone soon.",
  noted: "It stays until home has what's noted with it too.",
  drive: "It stays until Drive has it too, as you chose.",
  unsure: "It stays: your choice in Studio can't be read.",
  every: "This phone keeps all of these for now.",
}

const UNTIL_WORDS: Readonly<Record<Until, string>> = {
  paired: "It goes home once this phone is paired with home.",
  sent: "It goes home once you send it.",
  left: "It goes home once you leave its page.",
  "newer-home": "It goes home once home runs a newer version.",
}

/** Where a record is, in a few words, for its row. */
export const placeSaid = ({ at }: RecordPlace): string => PLACE_WORDS[at]

/**
 * The line under it: why it is there, or what that means, then, where `when`
 * says a time in the screen's words, since when home has it. The reason is
 * first, so a row short of room cuts the time. Null when there is no more to
 * say.
 */
export function placeWhy(
  place: RecordPlace,
  when?: (iso: string) => string
): string | null {
  const since =
    (place.at === "home" || place.at === "both") && place.since !== null
      ? (when?.(place.since) ?? null)
      : null
  const then = since === null ? "" : ` On home since ${since}.`
  switch (place.at) {
    case "home": {
      return `Plays only on home's network.${then}`
    }
    case "both": {
      const why =
        place.keeps === null
          ? "It should have left this phone by now."
          : KEEPS_WORDS[place.keeps]
      return why + then
    }
    case "phone": {
      return phoneWhy(place.why)
    }
    case "sent": {
      return "This phone can't tell if home still has it."
    }
    case "gone": {
      return "Home has no sound for it, and neither does this phone."
    }
    case "checking": {
      return null
    }
    default: {
      return assertNever(place)
    }
  }
}

function phoneWhy(
  why: Extract<RecordPlace, { readonly at: "phone" }>["why"]
): string | null {
  switch (why.says) {
    case "going": {
      return "It goes home on its own."
    }
    case "not-yet": {
      return why.until === null ? null : UNTIL_WORDS[why.until]
    }
    case "refused": {
      return why.because === null
        ? "Home didn't take it."
        : `Home didn't take it, because ${why.because}`
    }
    case "lost": {
      return "Home lost its sound, so it goes there again."
    }
    default: {
      return assertNever(why)
    }
  }
}

/** Whether a copy is still here with no rule to keep it: a defect, to be counted. */
export const overstays = (place: RecordPlace): boolean =>
  place.at === "both" && place.keeps === null
