/**
 * What the week's screens keep on this phone (RR13), each in one
 * `localStorage` record read and written only through core-utils'
 * `openKept` and `writeKept` (KR1), so a value that can't be read whole is
 * moved aside, never written over (the draft and the weeks sent through
 * `@some-ui/voice-capture`'s `keptDrafts` and `keptRecords`):
 *
 * - **A draft per week** (`weekDrafts`): the bundle's draft of the week by
 *   its id, so a week left unsent stays as it was when the next one opens.
 *   It is written over freely: nothing in it has left the phone.
 * - **The weeks sent** (`weeksSent`), which only grow: a change that would
 *   drop or rewrite one already kept is refused.
 * - **The words home heard** in each take sent (`heardWords`), by take: a
 *   copy of home's, each kept once and never written over.
 * - **An error pasted** (`pasteStores`, `./paste`): the one being written in
 *   each week, kept as it is typed, and those kept, which only grow. Each
 *   one kept goes home (`lib/kept-home`, RR14), and stays here too.
 * - **The owner's picks at each fork** (`weekPicks`, RR29) and **each step
 *   marked done or skipped** (`weekMarks`, RR25), every week's in one list
 *   each, which only grow: a pick or a mark is appended, never written over
 *   (`lib/decisions`, `lib/flow`).
 * - **Each academy exercise ticked** as worked at the desk (`weekTicks`,
 *   RR25, C673), every week's in one list, which only grows (`lib/flow`'s
 *   `tick`).
 * - **Each ticket handed to a chat, and what it came back with**
 *   (`weekHandOffs`, RR35, C2581), every week's in one list, which only
 *   grows (`./hand-off`).
 * - **Each ask of the routine** (`roundAsks`, RR34/RR36, C2563): a focus
 *   folded in sooner than Monday (`lib/focus`) or a reflection to reply to
 *   (`lib/replies`), in one list, which only grows. Each goes home (`lib/kept-home`) and stays here too.
 */
import type { PickMade } from "@rust-rounds/lib/decisions"
import type { ExerciseTick, StepMark } from "@rust-rounds/lib/flow"
import { WEEK_SENT_KEY } from "@rust-rounds/lib/play/keys"
import type { KeyedStorage, RustAskBody } from "@some-ui/core-utils"
import {
  CAME_BACK_WITH,
  canonicalJson,
  openKept,
  quarantined,
  readJson,
  writeKept,
} from "@some-ui/core-utils"
import type {
  BundleDraft,
  BundleDrafts,
  BundleRecords,
} from "@some-ui/voice-capture"
import { keptDrafts, keptRecords } from "@some-ui/voice-capture"
import { z } from "zod"

import type { HandOffMade } from "./hand-off-record"
import { PARTNER } from "./hand-off-record"
import type { WeekSent } from "./spec"

const DRAFTS_KEY = "some-ui:rust-rounds.week-drafts"
const HEARD_KEY = "some-ui:rust-rounds.week-heard"
const PASTE_DRAFTS_KEY = "some-ui:rust-rounds.week-paste-drafts"
const PASTES_KEY = "some-ui:rust-rounds.week-pastes"
const ASKS_KEY = "some-ui:rust-rounds.asks"
const PICKS_KEY = "some-ui:rust-rounds.week-picks"
const MARKS_KEY = "some-ui:rust-rounds.week-marks"
const TICKS_KEY = "some-ui:rust-rounds.week-ticks"
const HAND_OFFS_KEY = "some-ui:rust-rounds.week-hand-offs"

/** The draft of week `week`, among every week's in `storage`. */
export const weekDrafts = (
  storage: KeyedStorage | null,
  week: string
): BundleDrafts<BundleDraft> => keptDrafts(storage, DRAFTS_KEY, week)

/** A fork's decision, as a send carries it and home's record says it. */
export const DecisionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("option"), option: z.string() }),
  z.object({ kind: z.literal("own") }),
  z.object({ kind: z.literal("recommended-by-default") }),
])

const SentSchema: z.ZodType<WeekSent> = z.object({
  week: z.string(),
  at: z.string(),
  answers: z.array(
    z.object({
      ticket: z.string(),
      point: z.number().int().positive().optional(),
      take: z.string(),
      recordedAt: z.string(),
    })
  ),
  passed: z.array(z.string()),
  verdicts: z
    .array(
      z.object({
        ref: z.string(),
        decision: DecisionSchema,
      })
    )
    .optional(),
  handOffs: z
    .array(
      z.object({
        ticket: z.string(),
        purpose: z.literal(PARTNER),
        at: z.string(),
        cameBack: z
          .object({ with: z.enum(CAME_BACK_WITH), at: z.string() })
          .optional(),
      })
    )
    .optional(),
  opening: z
    .array(
      z.object({
        n: z.number().int().positive(),
        take: z.string(),
        recordedAt: z.string(),
        version: z.number().int().positive(),
        ms: z.number().int().nonnegative().optional(),
      })
    )
    .optional(),
})

/** `value` as a week sent, as home answers with one; null when it isn't one. */
export function readSentWeek(value: unknown): WeekSent | null {
  const parsed = SentSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** The weeks sent from this phone, in `storage`, which only grow. */
export const weeksSent = (
  storage: KeyedStorage | null
): BundleRecords<WeekSent> =>
  keptRecords(storage, WEEK_SENT_KEY, (value) => {
    const parsed = z.array(SentSchema).safeParse(value)
    return parsed.success ? parsed.data : null
  })

const readHeard = readJson((value) => {
  const parsed = z.record(z.string(), z.string()).safeParse(value)
  return parsed.success ? parsed.data : null
})

export type HeardWords = {
  /** The words kept, by take. */
  readonly read: () => Readonly<Partial<Record<string, string>>>
  /** Keeps `text` as `take`'s words, unless it has some; false when nothing changed. */
  readonly add: (take: string, text: string) => boolean
}

/** The words home heard in the takes sent, in `storage`. */
export function heardWords(storage: KeyedStorage | null): HeardWords {
  const open = (): {
    value: Readonly<Partial<Record<string, string>>>
    writable: boolean
  } => openKept(storage, HEARD_KEY, readHeard, {})
  return {
    read: () => open().value,
    add: (take, text): boolean => {
      const opened = open()
      if (!opened.writable || opened.value[take] !== undefined) return false
      return writeKept(
        storage,
        HEARD_KEY,
        { ...opened.value, [take]: text },
        readHeard
      )
    },
  }
}

/** A paste being written: the week it is in, when it was begun, its text. */
export type PasteDraft = {
  readonly week: string
  readonly at: string
  readonly text: string
}

/** A paste kept: its text, and the take of its note, if it has one. */
export type KeptPaste = PasteDraft & { readonly note: string | null }

const PasteDraftSchema: z.ZodType<PasteDraft> = z.object({
  week: z.string(),
  at: z.string(),
  text: z.string(),
})

const KeptPasteSchema: z.ZodType<KeptPaste> = z.object({
  week: z.string(),
  at: z.string(),
  text: z.string(),
  note: z.string().nullable(),
})

const readPasteDrafts = readJson((value) => {
  const parsed = z.record(z.string(), PasteDraftSchema).safeParse(value)
  return parsed.success ? parsed.data : null
})

const parsePastes = (value: unknown): ReadonlyArray<KeptPaste> | null => {
  const parsed = z.array(KeptPasteSchema).safeParse(value)
  return parsed.success ? parsed.data : null
}

/** A list kept under one key that only grows, each record known by its own id. */
type KeptOnce<R> = {
  /** Each kept, or none when they can't be read (`readable` tells which). */
  readonly list: () => ReadonlyArray<R>
  readonly readable: () => boolean
  /**
   * Adds `record` once: true when it is kept, already whole; false when not,
   * or when another record under the same id is kept already.
   */
  readonly add: (record: R) => boolean
}

/**
 * The records kept under `key` (`keptRecords`, which only grow), each added
 * once by `idOf`: the pastes kept and the asks of the routine.
 */
function keptOnce<R>(
  storage: KeyedStorage | null,
  key: string,
  parse: (value: unknown) => ReadonlyArray<R> | null,
  idOf: (record: R) => string
): KeptOnce<R> {
  const records = keptRecords(storage, key, parse)
  return {
    list: () => records.list() ?? [],
    readable: () => records.list() !== null,
    add(record): boolean {
      // One kept already under its id answers without writing anything.
      const same = records.list()?.find((each) => idOf(each) === idOf(record))
      if (same !== undefined) {
        return canonicalJson(same) === canonicalJson(record)
      }
      return (
        records.keep((list) =>
          list.some((each) => idOf(each) === idOf(record))
            ? list
            : [...list, record]
        ) !== null
      )
    },
  }
}

export type PasteStores = {
  /** The paste being written in each week, by the week's id. */
  readonly draft: {
    /** Week `week`'s, or null for none (or one that can't be read). */
    readonly read: (week: string) => PasteDraft | null
    /** Whether the drafts could be read, or what couldn't was kept aside. */
    readonly readable: () => boolean
    /** Sets week `week`'s, leaving every other week's as it is. */
    readonly write: (week: string, draft: PasteDraft | null) => boolean
  }
  /** The pastes kept, each once by when it was begun. */
  readonly pastes: KeptOnce<KeptPaste>
}

/** The pastes kept in `storage`. */
export function pasteStores(storage: KeyedStorage | null): PasteStores {
  const openDrafts = (): {
    value: Readonly<Partial<Record<string, PasteDraft>>>
    writable: boolean
  } => openKept(storage, PASTE_DRAFTS_KEY, readPasteDrafts, {})
  return {
    draft: {
      read(week): PasteDraft | null {
        const draft = openDrafts().value[week]
        return draft?.week === week ? draft : null
      },
      readable: () => openDrafts().writable,
      write(week, draft): boolean {
        const opened = openDrafts()
        if (!opened.writable) return false
        const { [week]: _gone, ...others } = opened.value
        const next = draft === null ? others : { ...others, [week]: draft }
        return writeKept(storage, PASTE_DRAFTS_KEY, next, readPasteDrafts)
      },
    },
    pastes: keptOnce(storage, PASTES_KEY, parsePastes, (paste) => paste.at),
  }
}

/**
 * Whether a copy of the weeks sent, the drafts or the pastes that a build
 * moved aside, since it couldn't read it whole (`openKept`), names `text` (a
 * take's id, or when a paste was begun): what owns it may be there.
 */
export function unreadNames(
  storage: KeyedStorage | null,
  text: string
): boolean {
  return [WEEK_SENT_KEY, DRAFTS_KEY, PASTE_DRAFTS_KEY, PASTES_KEY].some((key) =>
    quarantined(storage, `${key}:unreadable:`).some((copy) =>
      copy.includes(JSON.stringify(text))
    )
  )
}

const RoundsAskSchema: z.ZodType<RustAskBody> = z.object({
  stamp: z.string(),
  ask: z.enum(["try", "focus", "reading"]),
  due: z.string(),
  ref: z.string(),
})

const parseAsks = (value: unknown): ReadonlyArray<RustAskBody> | null => {
  const parsed = z.array(RoundsAskSchema).safeParse(value)
  return parsed.success ? parsed.data : null
}

/** The asks of the routine kept in `storage`, each once by its stamp (C2563). */
export const roundAsks = (
  storage: KeyedStorage | null
): KeptOnce<RustAskBody> =>
  keptOnce(storage, ASKS_KEY, parseAsks, (ask) => ask.stamp)

/** A kept record of week `week`'s. */
export type OfWeek<R> = R & { readonly week: string }

/**
 * Week `week`'s records among every week's kept: what `lib/decisions` and
 * `lib/flow` read, since a ticket's id names it within its week only.
 */
export const ofWeek = <R>(
  records: ReadonlyArray<OfWeek<R>>,
  week: string
): ReadonlyArray<OfWeek<R>> => records.filter((each) => each.week === week)

const PickSchema: z.ZodType<OfWeek<PickMade>> = z.object({
  week: z.string(),
  ticket: z.string(),
  fork: z.number().int().positive(),
  pick: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("option"), option: z.string() }),
    z.object({ kind: z.literal("own") }),
  ]),
  at: z.string(),
})

/** Every pick made at a fork on this phone, each week's, which only grow. */
export const weekPicks = (
  storage: KeyedStorage | null
): BundleRecords<OfWeek<PickMade>> =>
  keptRecords(storage, PICKS_KEY, (value) => {
    const parsed = z.array(PickSchema).safeParse(value)
    return parsed.success ? parsed.data : null
  })

const MarkSchema: z.ZodType<OfWeek<StepMark>> = z.object({
  week: z.string(),
  ticket: z.string(),
  step: z.enum(["read", "academy", "voice", "opening"]),
  mark: z.enum(["done", "skipped"]),
  at: z.string(),
})

/** Every step marked done or skipped on this phone, each week's, which only grow. */
export const weekMarks = (
  storage: KeyedStorage | null
): BundleRecords<OfWeek<StepMark>> =>
  keptRecords(storage, MARKS_KEY, (value) => {
    const parsed = z.array(MarkSchema).safeParse(value)
    return parsed.success ? parsed.data : null
  })

const TickSchema: z.ZodType<OfWeek<ExerciseTick>> = z.object({
  week: z.string(),
  ticket: z.string(),
  exercise: z.number().int().positive(),
  at: z.string(),
})

/** Every academy exercise ticked on this phone, each week's, which only grow. */
export const weekTicks = (
  storage: KeyedStorage | null
): BundleRecords<OfWeek<ExerciseTick>> =>
  keptRecords(storage, TICKS_KEY, (value) => {
    const parsed = z.array(TickSchema).safeParse(value)
    return parsed.success ? parsed.data : null
  })

const HandOffMadeSchema: z.ZodType<OfWeek<HandOffMade>> = z.discriminatedUnion(
  "kind",
  [
    z.object({
      kind: z.literal("handedOff"),
      week: z.string(),
      ticket: z.string(),
      at: z.string(),
    }),
    z.object({
      kind: z.literal("cameBack"),
      week: z.string(),
      ticket: z.string(),
      handedOffAt: z.string(),
      with: z.enum(CAME_BACK_WITH),
      at: z.string(),
    }),
  ]
)

/** Every hand-off to a chat and every return said on this phone, each week's, which only grow. */
export const weekHandOffs = (
  storage: KeyedStorage | null
): BundleRecords<OfWeek<HandOffMade>> =>
  keptRecords(storage, HAND_OFFS_KEY, (value) => {
    const parsed = z.array(HandOffMadeSchema).safeParse(value)
    return parsed.success ? parsed.data : null
  })
