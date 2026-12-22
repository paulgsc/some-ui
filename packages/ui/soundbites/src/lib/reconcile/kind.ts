/**
 * The takes needing attention as a collection (EDGES, #3981; C2652): one
 * kind, declared once for `@some-ui/shared`'s `Collection`. It orders by
 * when each take was said, filters by each problem code a take carries
 * (owner, #3070: one code each, never one bucket; a take with two shows
 * under both; a code no take carries shows no chip), and
 * relates each take across to the page it can be said again from (#3339,
 * `./source`'s `SourcePage`, which the build links).
 *
 * Keep is many-ready (C2654): it clears the flag and keeps the take, so a
 * selection can be kept at once. Delete is never one of them: it goes one
 * take at a time through the build's delete path (My data's, LA19), as
 * before. Pure; every word is `./words`'.
 */
import type { CollectionKind, Filter } from "@some-ui/shared"
import { declareKind } from "@some-ui/shared"
import { aboutOfRef } from "@soundbites/lib/library/compartments"
import { LIBRARY_WORDS } from "@soundbites/lib/library/words"

import type { ProblemCode } from "./codes"
import { codesOf } from "./codes"
import type { AttentionTake } from "./model"
import type { SourcePage } from "./source"
import { sourceOf, sourcePage } from "./source"
import { RECONCILE_WORDS } from "./words"

const WORDS = RECONCILE_WORDS

/** Every code `take` carries, in `CODES`' order. */
export const codesOfTake = (take: AttentionTake): ReadonlyArray<ProblemCode> =>
  codesOf(take.verdict)

/** What kind of take it is: a Studio take by what it was for. */
export const kindOfTake = (take: AttentionTake): string =>
  take.of === "studio"
    ? LIBRARY_WORDS.kinds[aboutOfRef(take.ref).kind].one
    : WORDS.of(take.of)

/** A take named, for a screen reader: its kind and when it was said. */
export const takeName = (take: AttentionTake): string =>
  WORDS.takeName(kindOfTake(take), take.recordedAt)

const carrying = (code: ProblemCode): Filter<AttentionTake> => ({
  label: WORDS.codes[code].name,
  keeps: (take) => codesOfTake(take).includes(code),
})

export type AttentionKind = CollectionKind<
  AttentionTake,
  SourcePage,
  "newest" | "oldest",
  ProblemCode,
  "keep"
>

export const ATTENTION_KIND: AttentionKind = declareKind<AttentionTake>()({
  id: (take) => take.id,
  name: takeName,
  orders: {
    newest: {
      label: WORDS.orders.newest,
      by: (take) => Date.parse(take.recordedAt),
      desc: true,
    },
    oldest: {
      label: WORDS.orders.oldest,
      by: (take) => Date.parse(take.recordedAt),
      desc: false,
    },
  },
  order: "newest",
  // In `CODES`' order, so the chips are.
  filters: {
    low_confidence: carrying("low_confidence"),
    repetitive: carrying("repetitive"),
    no_speech: carrying("no_speech"),
    off_language: carrying("off_language"),
    sparse: carrying("sparse"),
    garbled: carrying("garbled"),
    nothing_said: carrying("nothing_said"),
    unreadable: carrying("unreadable"),
    too_long: carrying("too_long"),
    deadline: carrying("deadline"),
    engine: carrying("engine"),
    failed: carrying("failed"),
  },
  edges: {
    across: (take) => {
      const source = sourceOf(take)
      return source === null
        ? []
        : [{ label: WORDS.source[source.kind], page: sourcePage(source) }]
    },
  },
  acts: {
    keep: {
      does: "keep",
      label: WORDS.many.keep,
      applies: () => true,
      doing: WORDS.many.keeping,
      done: WORDS.many.kept,
    },
  },
})
