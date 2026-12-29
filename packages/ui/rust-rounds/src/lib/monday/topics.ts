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
 * A topic is a concept id: next week's tickets must name each one in their
 * `concepts`, so the decay record later counts it under the same row.
 */
import type { Reference, Week } from "@rust-rounds/lib/formats/week"
import type { DueConcept } from "@some-ui/video-render/decay"

/** An area of a reference a ticket can press on: a concept, by its stable id. */
export type Area = {
  readonly id: string
  readonly name: string
  readonly reference: Reference
}

/**
 * The areas of the named references a week can be about. Every program uses
 * only `std`, so the Async Book's areas are ones a small hand-written
 * executor or a `Send` bound can show.
 */
export const AREAS: ReadonlyArray<Area> = [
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

/** The week id each area was last touched in, by the weeks' tickets' concepts. */
function lastTouched(weeks: ReadonlyArray<Week>): Map<string, string> {
  const last = new Map<string, string>()
  for (const week of weeks) {
    for (const ticket of week.tickets) {
      for (const concept of ticket.concepts) {
        const held = last.get(concept.id)
        if (held === undefined || week.id > held) last.set(concept.id, week.id)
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
  weeks,
  focus,
  seeds,
  due,
}: {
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
  const topics: Array<Topic> = []
  const chosen = new Set<string>()
  for (const concept of due) {
    if (topics.length >= room || chosen.has(concept.id)) continue
    const area = AREAS.find((a) => a.id === concept.id)
    topics.push({
      id: concept.id,
      name: concept.name,
      reference: area?.reference ?? null,
      why: "due",
    })
    chosen.add(concept.id)
  }
  const last = lastTouched(weeks)
  const byAge = AREAS.map((area, order) => ({ area, order }))
    .filter(({ area }) => !chosen.has(area.id))
    .sort((a, b) => {
      const at = last.get(a.area.id) ?? ""
      const bt = last.get(b.area.id) ?? ""
      return at === bt ? a.order - b.order : at < bt ? -1 : 1
    })
  for (const { area } of byAge) {
    if (topics.length >= room) break
    topics.push({ ...area, why: "area" })
  }
  return {
    focus: folded,
    notFolded: foci.slice(FOCUS_MOST),
    seeds: taken,
    notSeeded: ordered.slice(taken.length),
    topics,
  }
}
