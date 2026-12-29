/**
 * What next week comes back to (RR18, paulgsc/some-ui#2693): chosen by code,
 * so two runs over the same mailbox choose the same.
 *
 * In order:
 *
 * 0. **What you asked for.** Each focus said in a week that ended and not
 *    yet folded into a week (RR34, C2567) gets a ticket of its own, at most
 *    `FOCUS_MOST`, before anything else.
 * 1. **Your own errors.** Each error pasted in a week that ended seeds a
 *    ticket (the owner's answer on #2685); foci and seeds together at most
 *    `SEEDS_MOST`.
 * 2. **What the decay record marks due** (RR19, #2695,
 *    `@some-ui/video-render/decay`): concepts that decayed, may have faded, or are
 *    met and not yet known, each past its Leitner recheck, in its order.
 * 3. **The references' areas** (`AREAS`): the area no week touched longest
 *    ago first, one never touched before any, ties in the table's order.
 *
 * In a week that holds TypeScript (`./home-takes`) one topic is TypeScript's and, where
 * there is room for two, the other is what comes first above (RR41, C3037):
 * the last place is kept for a TypeScript one, due before new, unless one is
 * in already.
 *
 * A topic is a concept id: next week's tickets must name each one in their
 * `concepts`, so the decay record later counts it under the same row.
 */
import type { Reference, Week } from "@rust-rounds/lib/formats/week"
import { languageOf, ReferenceSchema } from "@rust-rounds/lib/formats/week"
import type { Language } from "@some-ui/program-proof"
import type { DueConcept } from "@some-ui/video-render/decay"

/** An area of a reference a ticket can press on: a concept, by its stable id. */
export type Area = {
  readonly id: string
  readonly name: string
  readonly reference: Reference
  /** What a ticket on it is written in. */
  readonly language: Language
}

/**
 * The Rust areas of the named references. Every program uses only `std`, so
 * the Async Book's areas are ones a small hand-written executor or a `Send`
 * bound can show.
 */
const RUST_AREAS: ReadonlyArray<Omit<Area, "language">> = [
  {
    id: "borrows-into-a-reused-buffer",
    name: "Borrows into a reused buffer",
    reference: "ownership-inventory",
  },
  {
    id: "moves-out-of-collections",
    name: "Moves out of collections",
    reference: "ownership-inventory",
  },
  {
    id: "aliasing-and-mutation",
    name: "Aliasing and mutation",
    reference: "ownership-inventory",
  },
  {
    id: "lifetime-elision",
    name: "Lifetime elision",
    reference: "rust-reference",
  },
  {
    id: "closures-and-captures",
    name: "Closures and what they capture",
    reference: "rust-reference",
  },
  {
    id: "trait-objects-and-dispatch",
    name: "Trait objects and dynamic dispatch",
    reference: "rust-reference",
  },
  {
    id: "drop-order",
    name: "Drop order and destructors",
    reference: "rust-reference",
  },
  {
    id: "integer-overflow",
    name: "Integer overflow and arithmetic",
    reference: "rust-reference",
  },
  {
    id: "static-and-threads",
    name: "'static and threads",
    reference: "rustonomicon",
  },
  { id: "send-and-sync", name: "Send and Sync", reference: "rustonomicon" },
  {
    id: "interior-mutability",
    name: "Interior mutability",
    reference: "rustonomicon",
  },
  {
    id: "allocation-on-the-hot-path",
    name: "Allocation on the hot path",
    reference: "rustonomicon",
  },
  {
    id: "futures-held-across-await",
    name: "What a future holds across an await",
    reference: "async-book",
  },
  {
    id: "cancellation-safety",
    name: "Cancellation safety",
    reference: "async-book",
  },
]

/**
 * The TypeScript areas (RR41, #4475): what some-ui's own code leans on, so
 * each has real code to read. A program imports nothing, so each is one the
 * language alone can show.
 */
const TYPESCRIPT_AREAS: ReadonlyArray<Omit<Area, "language">> = [
  {
    id: "ts-discriminated-unions",
    name: "Narrowing a discriminated union",
    reference: "typescript-handbook",
  },
  {
    id: "ts-stale-async-results",
    name: "A late result over a newer one",
    reference: "ecmascript",
  },
  {
    id: "ts-exhaustive-switches",
    name: "Exhaustive switches and never",
    reference: "typescript-handbook",
  },
  {
    id: "ts-closures-over-state",
    name: "Closures over state that moves on",
    reference: "ecmascript",
  },
  {
    id: "ts-unknown-at-the-edge",
    name: "Reading unknown data at the edge",
    reference: "typescript-handbook",
  },
  {
    id: "ts-promise-order",
    name: "The order promises settle in",
    reference: "ecmascript",
  },
  {
    id: "ts-structural-types",
    name: "Structural types and excess properties",
    reference: "typescript-handbook",
  },
  {
    id: "ts-lost-async-errors",
    name: "Errors lost in async code",
    reference: "ecmascript",
  },
  {
    id: "ts-generic-inference",
    name: "What a generic infers",
    reference: "typescript-handbook",
  },
  {
    id: "ts-readonly-and-mutation",
    name: "Readonly types over shared mutable data",
    reference: "typescript-handbook",
  },
  {
    id: "ts-missing-and-undefined",
    name: "Missing, optional and undefined",
    reference: "typescript-handbook",
  },
  {
    id: "ts-total-tables",
    name: "Total tables: Record, satisfies and as const",
    reference: "typescript-handbook",
  },
]

/** The areas a week can be about, by the language it is written in. */
export const AREAS: ReadonlyArray<Area> = [
  ...RUST_AREAS.map((area) => ({ ...area, language: "rust" as const })),
  ...TYPESCRIPT_AREAS.map((area) => ({
    ...area,
    language: "typescript" as const,
  })),
]

/** What a language's tickets are judged by when no area of theirs names a reference. */
const REFERENCE_OF: Readonly<Record<Language, Reference>> = {
  rust: "rust-reference",
  typescript: "typescript-handbook",
}

/**
 * The references of a week that names `named`, in the table's order: each
 * language its tickets are written in is judged by one of its own.
 */
export function referencesOf(
  named: Iterable<Reference>,
  tickets: ReadonlyArray<{ readonly language?: Language | undefined }>
): Array<Reference> {
  const references = new Set(named)
  for (const language of new Set(tickets.map(languageOf)))
    if (
      !AREAS.some((a) => a.language === language && references.has(a.reference))
    )
      references.add(REFERENCE_OF[language])
  return ReferenceSchema.options.filter((r) => references.has(r))
}

/**
 * The most tickets one week gives to what the owner asked for and pasted,
 * together: Monday's week has at most 4 tickets, one left for a topic.
 */
export const SEEDS_MOST = 3

/** The most foci one Monday folds in (C2567); the rest wait for the next. */
export const FOCUS_MOST = 2

/** A focus said in a week that ended and folded into no week yet (RR34). */
export type Focus = {
  /** The week it was said in. */
  readonly week: string
  /** When it was said: names it. */
  readonly at: string
  /** Its take's line, `<week>:FOCUS:<at>`: the folded ticket's `focus`. */
  readonly line: string
  /** What home heard in it. */
  readonly said: string
}

/** One error pasted in a week that ended, and what the owner said about it. */
export type Seed = {
  /** The week it was pasted in. */
  readonly week: string
  /** When it was pasted: names it. */
  readonly at: string
  readonly text: string
  /** What home heard in the note said on it, or null. */
  readonly said: string | null
}

export type Topic = {
  readonly id: string
  readonly name: string
  /** The reference it is judged against; null for a decay-record concept outside `AREAS`. */
  readonly reference: Reference | null
  /** What its ticket is written in; null for a concept no week and no area says. */
  readonly language: Language | null
  readonly why: "due" | "area"
}

export type TopicChoice = {
  readonly focus: ReadonlyArray<Focus>
  /** Foci past `FOCUS_MOST`, oldest first, for the run's summary. */
  readonly notFolded: ReadonlyArray<Focus>
  readonly seeds: ReadonlyArray<Seed>
  /** Pasted errors past `SEEDS_MOST`, oldest last, for the run's summary. */
  readonly notSeeded: ReadonlyArray<Seed>
  readonly topics: ReadonlyArray<Topic>
}

/** The newest week that touched each concept, and what its ticket was written in. */
function lastTouched(
  weeks: ReadonlyArray<Week>
): Map<string, { readonly week: string; readonly language: Language }> {
  const last = new Map<string, { week: string; language: Language }>()
  for (const { id: week, tickets } of weeks) {
    for (const ticket of tickets) {
      for (const concept of ticket.concepts) {
        const held = last.get(concept.id)
        if (held === undefined || week > held.week)
          last.set(concept.id, { week, language: languageOf(ticket) })
      }
    }
  }
  return last
}

/** `items` oldest first, by when each was said or pasted. */
const oldestFirst = <T extends { readonly at: string }>(
  items: ReadonlyArray<T>
): Array<T> =>
  [...items].sort((a, b) =>
    a.at === b.at ? 0 : Date.parse(a.at) < Date.parse(b.at) ? -1 : 1
  )

/**
 * Next week's foci, seeds and topics. Foci come first, seeds fill the rest
 * of `SEEDS_MOST`; with three taken there is room for one topic, otherwise
 * two, so a week stays within four tickets.
 */
export function chooseTopics({
  typescript,
  weeks,
  focus,
  seeds,
  due,
}: {
  /** Whether the week the topics are for holds TypeScript (`holdsTypeScript`). */
  readonly typescript: boolean
  /** Every week the mailbox holds, ended or not. */
  readonly weeks: ReadonlyArray<Week>
  readonly focus: ReadonlyArray<Focus>
  readonly seeds: ReadonlyArray<Seed>
  /** The decay record's concepts due, in its order (RR19). */
  readonly due: ReadonlyArray<DueConcept>
}): TopicChoice {
  const foci = oldestFirst(focus)
  const folded = foci.slice(0, FOCUS_MOST)
  const ordered = oldestFirst(seeds)
  const taken = ordered.slice(0, SEEDS_MOST - folded.length)
  const room = folded.length + taken.length >= SEEDS_MOST ? 1 : 2
  const last = lastTouched(weeks)
  // Every concept a topic may be, first first: the due ones, then the areas
  // by how long ago a week touched them.
  const inTurn: Array<Topic> = due.map((concept) => {
    const area = AREAS.find((a) => a.id === concept.id)
    return {
      id: concept.id,
      name: concept.name,
      reference: area?.reference ?? null,
      language: area?.language ?? last.get(concept.id)?.language ?? null,
      why: "due",
    }
  })
  const touched = (area: Area): string => last.get(area.id)?.week ?? ""
  inTurn.push(
    ...AREAS.map((area, order) => ({ area, order }))
      .sort((a, b) => {
        const at = touched(a.area)
        const bt = touched(b.area)
        return at === bt ? a.order - b.order : at < bt ? -1 : 1
      })
      .map(({ area }): Topic => ({ ...area, why: "area" }))
  )
  const topics: Array<Topic> = []
  const takeFirst = (takes: (topic: Topic) => boolean): void => {
    const topic = inTurn.find(
      (each) => takes(each) && !topics.some(({ id }) => id === each.id)
    )
    if (topic !== undefined) topics.push(topic)
  }
  const isTypeScript = ({ language }: Topic): boolean =>
    language === "typescript"
  while (topics.length < room) {
    const held = topics.length
    const owed = typescript && !topics.some(isTypeScript)
    // The last place is TypeScript's while the week has none. Any other is
    // Rust's, but for a due TypeScript one that comes first in such a week.
    if (owed && topics.length === room - 1) takeFirst(isTypeScript)
    else
      takeFirst(
        (topic) => !isTypeScript(topic) || (owed && topic.why === "due")
      )
    if (topics.length === held) break
  }
  return {
    focus: folded,
    notFolded: foci.slice(FOCUS_MOST),
    seeds: taken,
    notSeeded: ordered.slice(taken.length),
    topics,
  }
}
