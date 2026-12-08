/**
 * A day said aloud, as Clock offers it back (CLK9, #3712): each row home
 * read from the note (`lib/home-link/day-heard`) as a draft the owner can
 * tick, and a ticked draft as what Clock keeps. Pure.
 *
 * - **Nothing is guessed.** A row missing a piece (a span said with one
 *   end, practice said by its minutes alone, a practice Clock doesn't plan)
 *   stays a draft with that piece missing, and is ready only once the owner
 *   gives it (`readyOf`). Home's rows are already its precise reading
 *   (`clock_repo::heard`): what it couldn't read it left unread.
 * - **Kept as anything else said.** A span keeps as a span said afterwards
 *   would (Fill in's, `keepAnswer` with `span-only`), the shift as the day's
 *   corrected shift (`keepShift`), and a check-in as one said now; each says
 *   it came by voice, with the words it was read from as its note.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Answer } from "@/lib/clock/correct"
import type { Saying } from "@/lib/clock/day"
import { minuteOf } from "@/lib/clock/time"
import type { Day, Minute, PracticeId, Span } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"
import type { DayRow, HeardKind } from "@/lib/home-link/day-heard"

/** A kind said over a span or now, but practice, which also names which. */
type Plain = Exclude<HeardKind, "practice">

/** What the owner may give a draft: Clock's practice, or nothing more. */
export type Draft =
  | {
      readonly k: "span"
      readonly kind: Plain
      readonly from: Minute | null
      readonly until: Minute | null
    }
  | {
      readonly k: "practice"
      readonly practice: PracticeId | null
      readonly from: Minute | null
      readonly until: Minute | null
      /** Said by its length alone: its end is its start and this many minutes. */
      readonly minutes: number | null
    }
  | { readonly k: "shift"; readonly day: Day; readonly span: Span }
  | {
      readonly k: "now"
      readonly kind: HeardKind
      readonly practice: PracticeId | null
      readonly from: Minute
    }

/** A row as offered: home's id for it, the words it was read from, its draft. */
export type Offer = {
  readonly id: string
  readonly words: string
  readonly draft: Draft
}

/** What a ticked draft keeps. */
export type Ready =
  | { readonly k: "span"; readonly answer: Answer }
  | { readonly k: "shift"; readonly day: Day; readonly span: Span }
  | { readonly k: "now"; readonly saying: Saying }

/** The words that name each of Clock's practice, whole words only. */
const PRACTICE_WORDS: ReadonlyArray<
  readonly [PracticeId, ReadonlyArray<string>]
> = [
  ["topik", ["topik", "korean"]],
  ["rust-rounds", ["rust"]],
  ["interview", ["interview", "interviews", "interviewing"]],
]

/**
 * Clock's practice that an activity home heard names: the one practice whose
 * word it holds, as a whole word. Null when none does, or when more than one
 * does ("interview prep for rust"), so the owner picks rather than Clock.
 */
export function practiceOf(activity: string): PracticeId | null {
  const words = new Set(activity.toLowerCase().split(/[^a-z]+/))
  const named = PRACTICE_WORDS.filter(([, said]) =>
    said.some((word) => words.has(word))
  )
  const [only] = named
  return named.length === 1 ? only[0] : null
}

/** Each row of a day said about `day` as an offer, in the order said. */
export function offersOf(
  rows: ReadonlyArray<DayRow>,
  day: Day
): ReadonlyArray<Offer> {
  const at = (clock: number | undefined): Minute | null =>
    clock === undefined ? null : day * DAY + clock
  return rows.map((row): Offer => {
    const said = { id: row.id, words: row.words }
    switch (row.row) {
      case "span": {
        return {
          ...said,
          draft:
            row.kind === "practice"
              ? {
                  k: "practice",
                  practice: null,
                  from: at(row.from),
                  until: at(row.until),
                  minutes: null,
                }
              : {
                  k: "span",
                  kind: row.kind,
                  from: at(row.from),
                  until: at(row.until),
                },
        }
      }
      case "shift": {
        return {
          ...said,
          draft: {
            k: "shift",
            day,
            span: { from: day * DAY + row.from, until: day * DAY + row.until },
          },
        }
      }
      case "practice": {
        return {
          ...said,
          draft: {
            k: "practice",
            practice: practiceOf(row.activity),
            from: null,
            until: null,
            minutes: row.minutes,
          },
        }
      }
      case "check-in": {
        return {
          ...said,
          draft: {
            k: "now",
            kind: row.kind,
            practice: null,
            from: day * DAY + row.from,
          },
        }
      }
      default: {
        return assertNever(row)
      }
    }
  })
}

/**
 * Why `offer` isn't ready to keep: a piece is missing (a start, an end,
 * which practice), or its times are all given but end at or before they
 * start; null when it is ready.
 */
export function notReady(offer: Offer): "missing" | "order" | null {
  if (readyOf(offer) !== null) return null
  const { draft } = offer
  switch (draft.k) {
    case "span": {
      return draft.from === null || draft.until === null ? "missing" : "order"
    }
    case "practice": {
      if (draft.practice === null || draft.from === null) return "missing"
      return draft.minutes === null && draft.until === null
        ? "missing"
        : "order"
    }
    case "shift": {
      return "order"
    }
    case "now": {
      return "missing"
    }
    default: {
      return assertNever(draft)
    }
  }
}

/**
 * The minute of `day` a take recorded at `recordedAt` was said, which home
 * needs to place a check-in; null for a day said on another day, which can
 * hold no check-in.
 */
export function saidAt(recordedAt: string, day: Day): number | null {
  const m = minuteOf(new Date(recordedAt))
  return Number.isNaN(m) || dayOf(m) !== day ? null : m - day * DAY
}

const VIA = "voice" as const

/** What `offer` keeps once every piece is given; null while one is missing. */
export function readyOf(offer: Offer): Ready | null {
  const { draft, words } = offer
  const note = words
  switch (draft.k) {
    case "span": {
      if (draft.from === null || draft.until === null) return null
      if (draft.until <= draft.from) return null
      return {
        k: "span",
        answer: {
          kind: draft.kind,
          since: draft.from,
          until: draft.until,
          note,
          via: VIA,
        },
      }
    }
    case "practice": {
      if (draft.practice === null || draft.from === null) return null
      const until =
        draft.minutes === null ? draft.until : draft.from + draft.minutes
      if (until === null || until <= draft.from) return null
      return {
        k: "span",
        answer: {
          kind: "practice",
          practice: draft.practice,
          since: draft.from,
          until,
          note,
          via: VIA,
        },
      }
    }
    case "shift": {
      return draft.span.until > draft.span.from
        ? { k: "shift", day: draft.day, span: draft.span }
        : null
    }
    case "now": {
      if (draft.kind === "practice") {
        return draft.practice === null
          ? null
          : {
              k: "now",
              saying: {
                kind: "practice",
                practice: draft.practice,
                since: draft.from,
                note,
                via: VIA,
              },
            }
      }
      return {
        k: "now",
        saying: { kind: draft.kind, since: draft.from, note, via: VIA },
      }
    }
    default: {
      return assertNever(draft)
    }
  }
}
