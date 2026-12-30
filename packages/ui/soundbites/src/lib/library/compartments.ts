/**
 * Takes in compartments (TAKES2 #3068, TAKES3 #3069; epic #3029): what each
 * take was said for, and which takes a compartment holds. Pure; the words
 * are `./words`', the chips and orders over them are `./kind`'s, the screen
 * is `components/take-library`.
 *
 * - **Every take has one kind.** What the build knows of it
 *   (`LibraryAbout`, from the stores the phone keeps) says it first; else
 *   its ref does (`aboutOfRef`). A note's spoken take goes home as a plain
 *   take (`take:<id>`), so only the note store can say it is a note's.
 */

import type { PlaceName } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"
import {
  parseAskId,
  sceneOfLine,
  spokenPartOfLine,
} from "@some-ui/video-render"
import { STUDIO_WORDS } from "@soundbites/lib/studio/words"

import type { PortAbout, PortKind, TakeOf, TakeTopic } from "./kinds"
import { KIND_OF, TAKE_OFS } from "./kinds"
import { LIBRARY_WORDS } from "./words"

/** Studio's own kinds of take, split by what each was said for. */
export const STUDIO_KINDS = [
  "note",
  "scene",
  "idea",
  "ask",
  "spoken",
  "here",
] as const

/**
 * What a take was said for, in the order Takes shows the kinds: Studio's
 * own, then every other kind home keeps (`./kinds`), then one this
 * phone doesn't know yet, whose tile shows only while it holds any.
 */
export const TAKE_KINDS = [
  ...STUDIO_KINDS,
  "bite",
  "round",
  "interview",
  "reflection",
  "jobs",
  "drama",
  "soundbite",
  "lens",
  "leetype",
  "hunch",
  "quickfire",
  "day",
  "answer",
  "other",
] as const satisfies ReadonlyArray<(typeof STUDIO_KINDS)[number] | PortKind>

export type TakeKind = (typeof TAKE_KINDS)[number]

/** A compartment of Takes: one kind, or all of them. */
export type Compartment = TakeKind | "all"

export const COMPARTMENTS: ReadonlyArray<Compartment> = [...TAKE_KINDS, "all"]

export const isCompartment = (value: unknown): value is Compartment =>
  COMPARTMENTS.some((compartment) => compartment === value)

/**
 * What a take was said for, as far as the phone knows it. Each name is
 * already in the person's words (a feed's name, a pick's words); null where
 * the phone holds nothing to name it by.
 */
export type TakeAbout =
  | {
      readonly kind: "note"
      /** The feed's name and the episode's, as Studio says them. */
      readonly feed: string
      readonly episode: string
      /** The moment the note was left at, from the episode's start. */
      readonly atMs: number
      readonly picks: ReadonlyArray<string>
    }
  | {
      readonly kind: "scene"
      /** The video's title. */
      readonly video: string | null
      /** The scene's place in the video, from 1. */
      readonly scene: number | null
    }
  | {
      readonly kind: "idea"
      /** The idea's title. */
      readonly idea: string | null
      /** The question the take answers. */
      readonly question: string | null
    }
  | {
      readonly kind: "ask"
      /** The ask's question, or its title. */
      readonly ask: string | null
      /** Its issue's number. */
      readonly number: number | null
    }
  | {
      readonly kind: "spoken"
      /** The spoken card, by its id, and its title where the phone keeps it. */
      readonly card: string
      readonly title: string | null
      /** The part it is a take of, from 0. */
      readonly part: number
    }
  | { readonly kind: "here" }
  /** Every other kind, through its port (`./kinds`). */
  | PortAbout

/**
 * What a take is about that others of its kind may share: a
 * note's episode, a scene's video, an idea, an ask, a bite's game, a week;
 * null for one about nothing more than its kind.
 */
export function topicOf(about: TakeAbout): TakeTopic | null {
  if ("parts" in about) return about.topic
  switch (about.kind) {
    case "note": {
      const label = `${about.feed} · ${about.episode}`
      return { key: label, label }
    }
    case "scene": {
      return about.video === null
        ? null
        : { key: about.video, label: about.video }
    }
    case "idea": {
      return about.idea === null ? null : { key: about.idea, label: about.idea }
    }
    case "ask": {
      return about.ask === null ? null : { key: about.ask, label: about.ask }
    }
    case "spoken": {
      return {
        key: `spoken:${about.card}`,
        label: about.title ?? LIBRARY_WORDS.aSpokenCard,
      }
    }
    case "here": {
      return null
    }
    default: {
      return assertNever(about)
    }
  }
}

/**
 * What a take's ref alone says it was for: an idea's answer
 * (`idea:<idea>:<question>`), an ask's (`ask:<repo>-<number>`), a spoken
 * card's part (`spoken:<card>.<part>`, #3339), a video's scene
 * (`<video>:<scene>:<take>`), else a take recorded on Takes.
 */
export function aboutOfRef(ref: string): TakeAbout {
  const spoken = spokenPartOfLine(ref)
  if (spoken !== null) {
    return { kind: "spoken", card: spoken.card, title: null, part: spoken.part }
  }
  if (ref.startsWith("idea:")) {
    const question = ref.split(":")[2] ?? ""
    const questions: Readonly<Record<string, { readonly ask: string }>> =
      STUDIO_WORDS.idea.questions
    return {
      kind: "idea",
      idea: null,
      question: questions[question]?.ask ?? null,
    }
  }
  if (ref.startsWith("ask:")) {
    return {
      kind: "ask",
      ask: null,
      number: parseAskId(ref.slice("ask:".length))?.number ?? null,
    }
  }
  if (sceneOfLine(ref) !== null) {
    return { kind: "scene", video: null, scene: null }
  }
  return { kind: "here" }
}

/**
 * What a take was said for: what the build knows (`known`) over what its
 * ref says (`base`), field by field, where both say the same kind.
 */
export function aboutBoth(base: TakeAbout, known: TakeAbout | null): TakeAbout {
  if (known === null) return base
  if (known.kind === "scene" && base.kind === "scene") {
    return {
      kind: "scene",
      video: known.video ?? base.video,
      scene: known.scene ?? base.scene,
    }
  }
  if (known.kind === "idea" && base.kind === "idea") {
    return {
      kind: "idea",
      idea: known.idea ?? base.idea,
      question: known.question ?? base.question,
    }
  }
  if (known.kind === "spoken" && base.kind === "spoken") {
    return { ...base, title: known.title ?? base.title }
  }
  if (known.kind === "ask" && base.kind === "ask") {
    return {
      kind: "ask",
      ask: known.ask ?? base.ask,
      number: known.number ?? base.number,
    }
  }
  return known
}

/** The order Takes' chips say where a take is: what only this phone has first. */
export const TAKE_PLACES: ReadonlyArray<PlaceName> = [
  "phone",
  "both",
  "home",
  "sent",
  "gone",
  "checking",
]

/**
 * How a take stands: home heard words in it, it waits to be heard
 * (on this phone, or on home not heard yet), home heard no words in it, it
 * was set aside, its recording was let go (the record stays), or it was
 * deleted for good, with a receipt.
 */
export const TAKE_STATUSES = [
  "heard",
  "waiting",
  "silent",
  "aside",
  "let-go",
  "deleted",
] as const

export type TakeStatus = (typeof TAKE_STATUSES)[number]

/** One take as the compartments sort it. */
export type Sorted = {
  readonly kind: TakeKind
  readonly place: PlaceName | null
  /** Its station's name on the conveyor; null on none. */
  readonly station: string | null
  /** What it is about that others of its kind share; null for nothing. */
  readonly topic?: TakeTopic | null | undefined
  /** How it stands; absent while the phone can't tell (home holds it, unread). */
  readonly status?: TakeStatus | undefined
}

/** Whether `take` is in `compartment`. */
export const inCompartment = (
  take: Pick<Sorted, "kind">,
  compartment: Compartment
): boolean => compartment === "all" || take.kind === compartment

/** How many takes each compartment holds. */
export function compartmentCounts(
  takes: ReadonlyArray<Pick<Sorted, "kind">>
): Readonly<Record<Compartment, number>> {
  const counts: Record<Compartment, number> = {
    note: 0,
    scene: 0,
    idea: 0,
    ask: 0,
    spoken: 0,
    here: 0,
    bite: 0,
    round: 0,
    interview: 0,
    reflection: 0,
    jobs: 0,
    drama: 0,
    soundbite: 0,
    lens: 0,
    hunch: 0,
    quickfire: 0,
    day: 0,
    answer: 0,
    leetype: 0,
    other: 0,
    all: takes.length,
  }
  for (const take of takes) counts[take.kind] += 1
  return counts
}

/**
 * The kinds home is asked for, for a compartment and the kind picked in
 * All: Studio's six are all home's `studio`; each other is its
 * own; All, and a kind this phone doesn't know, ask for every kind.
 */
export function kindsAsked(
  compartment: Compartment,
  picked: TakeKind | null
): ReadonlyArray<TakeOf> | null {
  const kind = compartment === "all" ? picked : compartment
  if (kind === null || kind === "other") return null
  if (STUDIO_KINDS.some((studio) => studio === kind)) return ["studio"]
  const of = TAKE_OFS.find(
    (each) => each !== "studio" && KIND_OF[each] === kind
  )
  return of === undefined ? null : [of]
}

/**
 * Whether a take's words hold every word of `q`, in lowercase: what home
 * heard and what it is about. Blank `q` holds for every take.
 */
export function holdsWords(words: ReadonlyArray<string>, q: string): boolean {
  const terms = q
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term !== "")
  const text = words.join(" ").toLowerCase()
  return terms.every((term) => text.includes(term))
}
