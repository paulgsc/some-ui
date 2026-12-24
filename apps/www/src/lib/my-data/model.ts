/**
 * My data's policy (MY-DATA MD2, #2476): what the page shows, from home's
 * answer and this phone's recordings, as plain values. Pure: `./runtime`
 * reads both, and `./words` says it.
 *
 * - **Home's side** is home's own count (paulgsc/server
 *   `GET /voice-notes/kept`, `voice_repo::kept`): each kind's recordings,
 *   their room, how many were set aside and since when, what reached home
 *   each week, and a kind's newest. Nothing is counted twice: a recording
 *   home holds is home's, wherever else a copy still sits.
 * - **This phone's side** is each recording still here, with what home has
 *   said of it (`lib/home-link/voice-held`'s `homeWord`) and the rule that
 *   keeps it here. Where a recording is comes from the two sides together
 *   (`@some-ui/core-utils`' `placeOf`, #4348), and one of a store not opened
 *   yet is still being checked, since it may have a copy here.
 * - **The record kept for good** is home's count of it too
 *   (`GET /subjects/me/kept`, `./record`), read beside the recordings' on
 *   the overview.
 * - **Read only.** Nothing here sends, keeps or lets go of anything.
 */
import type {
  HomeAnswer,
  HomeWord,
  Keeps,
  PlaceName,
  RecordPlace,
} from "@some-ui/core-utils"
import { overstays, placeOf, readAs } from "@some-ui/core-utils"
import type { LibraryTake } from "@some-ui/soundbites"
import { z } from "zod"

import type { AboutSources, SaidFor } from "@/lib/take-about/model"
import { NO_SOURCES, saidFor } from "@/lib/take-about/model"
import { UsedBySchema } from "@/lib/take-uses/model"
import type { VoiceOut } from "@/lib/voice-home/model"
import { VOICE_OFS } from "@/lib/voice-home/model"

import type { RecordReading } from "./record"
import { readRecord } from "./record"

/** What a recording was said for, as home names it. */
export type Of = VoiceOut["of"]

/** Every kind of recording home keeps, in home's order. */
export const KINDS = VOICE_OFS

export function isKind(name: string): name is Of {
  return KINDS.some((kind) => kind === name)
}

const Kept = z.object({
  kinds: z.array(
    z.object({
      of: z.enum(KINDS),
      notes: z.number().int().nonnegative(),
      bytes: z.number().int().nonnegative(),
      setAside: z.number().int().nonnegative(),
      since: z.string(),
    })
  ),
  weeks: z.array(
    z.object({
      week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.number().int().nonnegative(),
      bytes: z.number().int().nonnegative(),
      /** What the owner deleted that week (MD3); an older home says none. */
      leftNotes: z.number().int().nonnegative().default(0),
      leftBytes: z.number().int().nonnegative().default(0),
    })
  ),
  notes: z
    .array(
      z.object({
        id: z.string(),
        recordedAt: z.string(),
        storedAt: z.string(),
        size: z.number().int().nonnegative(),
        setAsideAt: z.string().nullable(),
        /**
         * Home marks a note My data may offer to delete (MD3, #2477): its
         * kind is switched on and it is not the work, or home couldn't hear
         * it (HEARD5, paulgsc/server#919). An older home says nothing,
         * which is no.
         */
        deletable: z.boolean().default(false),
        /**
         * How long it is, from home's hearing of it; null until home heard
         * it (MD8). An older home says nothing, which is not known.
         */
        durationMs: z.number().int().nonnegative().nullable().default(null),
        /**
         * The first words home heard in it, or null (MD8). Absent from an
         * older home, which says nothing of what it heard.
         */
        heard: z.string().nullable().optional(),
        /** Home cut `heard` short of all it heard (MD8). */
        heardCut: z.boolean().default(false),
        /**
         * Home gives its audio back to this phone (MD8), so it plays from
         * home. An older home says nothing, which is no.
         */
        playsBack: z.boolean().default(false),
        /**
         * When home let its recording go, a week of mock interview's middle
         * take (IW8, paulgsc/server#972); null while home holds it. An older
         * home says nothing, which is held.
         */
        recordingLetGoAt: z.string().nullable().default(null),
        /**
         * The videos home holds that play it (INUSE, `lib/take-uses`). An
         * older home says nothing, which is not known.
         */
        usedBy: UsedBySchema,
      })
    )
    .nullable(),
})

/** Home's answer, as the phone reads it. */
export type HomeKept = z.infer<typeof Kept>

/** What home said, or why it said nothing. */
export type HomeReading =
  | { readonly kind: "reading" }
  /** Not paired: nothing was asked. */
  | { readonly kind: "unpaired" }
  /** No answer, or an answer the phone can't read. */
  | { readonly kind: "unreachable" }
  /** This phone stayed busy with home, so nothing was asked (#3155). */
  | { readonly kind: "busy" }
  /** Home answered, without this read: it runs an older version. */
  | { readonly kind: "older" }
  | {
      readonly kind: "read"
      readonly kept: HomeKept
      /**
       * What home keeps for good of the record (`./record`, MD2b), when
       * the overview asked; absent on a kind's page.
       */
      readonly record?: RecordReading
    }

/**
 * What home's answers to its read of what it keeps say
 * (`lib/home-link/kept-read`): the recordings', and the record's when it
 * was asked.
 */
export function readKept(
  answer: HomeAnswer,
  record: HomeAnswer | "unanswered" | null = null
): HomeReading {
  if (answer.status === 404) return { kind: "older" }
  if (answer.status !== 200) return { kind: "unreachable" }
  const kept = readAs(Kept, answer.body)
  if (kept === null) return { kind: "unreachable" }
  return record === null
    ? { kind: "read", kept }
    : { kind: "read", kept, record: readRecord(record) }
}

/** One recording on this phone, as the page needs it. */
export type PhoneNote = {
  readonly id: string
  readonly of: Of
  /** When it was recorded, ISO 8601. */
  readonly at: string
  readonly bytes: number
  /** This phone couldn't read its audio, so whether it is here isn't known. */
  readonly unreadable?: true
  /** What home has said of it; `unread` while the pairing record is read (#3152). */
  readonly word: HomeWord
  /** The rule that keeps its copy here once home has it; null for none. */
  readonly keeps: Keeps | null
  /** Why home didn't take it, for one it refused (#3975). */
  readonly refused?: Refused
}

/**
 * Why home didn't take a recording, in the person's terms, as Settings'
 * list says it (GWB23, `lib/home-link/words`' `REFUSED`); and whether Try
 * again could change it (one longer than home keeps would be refused again).
 */
export type Refused = {
  readonly why: string | null
  readonly retry: boolean
}

/** The stores a page hands in as it opens (Studio's and the soundbites'). */
export type HandedIn = "studio" | "soundbite"

/**
 * This phone's recordings as read, and the stores not handed in yet in this
 * run of the app, whose recordings are not among them; `all` when this phone
 * couldn't read them, so none of them is.
 */
export type PhoneRead = {
  readonly notes: ReadonlyArray<PhoneNote>
  readonly unread: ReadonlyArray<HandedIn | "all">
}

/** Where a recording on this phone is, by home's word of it. */
export const placeHere = ({
  unreadable,
  word,
  keeps,
}: Pick<PhoneNote, "unreadable" | "word" | "keeps">): RecordPlace =>
  placeOf(word, unreadable === true ? null : true, () => keeps)

/**
 * Whether home lists it. One home lost the sound of it lists no more, since
 * it keeps a recording and its sound together (HLS1): the copy here is only
 * here, and one not here has left the list (#4328).
 */
const homeLists = ({ word }: PhoneNote): boolean => word.says === "has"

/**
 * This phone's notes with home's word on each as home's list says it, which
 * is newer than what this phone last heard: `ids`, those it names, `whole`
 * when that is all it keeps of kind `of` (null: of every kind). One this
 * phone was told home has and that whole list doesn't name (home put back
 * from an older backup, say) is only here, for all home says.
 */
const asListed = (
  notes: ReadonlyArray<PhoneNote>,
  of: Of | null,
  { ids, whole }: { readonly ids: ReadonlySet<string>; readonly whole: boolean }
): ReadonlyArray<PhoneNote> =>
  notes.map((note) => {
    if (ids.has(note.id))
      return homeLists(note)
        ? note
        : { ...note, word: { says: "has", since: null } }
    return whole && homeLists(note) && (of === null || note.of === of)
      ? { ...note, word: { says: "not-yet", until: null } }
      : note
  })

/** Whether a copy of one of home's `of` is on this phone; null while that isn't known. */
const hereOf = (
  phone: PhoneRead | null,
  of: Of,
  copy: PhoneNote | undefined
): boolean | null =>
  phone === null ||
  phone.unread.some((store) => store === of || store === "all")
    ? null
    : copy === undefined
      ? false
      : copy.unreadable === true
        ? null
        : true

/** Whether home has it: on its list, or said so to this phone. */
export const isOnHome = ({
  arrivedAt,
  place,
}: Pick<KindItem, "arrivedAt" | "place">): boolean =>
  arrivedAt !== null || place.at === "both"

/** One kind's line: how many, how much room, since when. */
type KindLine = {
  readonly of: Of
  readonly notes: number
  readonly bytes: number
  /** The earliest recording's time, ISO 8601. */
  readonly since: string
  /** None of them is on home (as far as this page knows). */
  readonly phoneOnly: boolean
}

/** One week on the growth chart: what home kept by its end. */
export type GrowthWeek = {
  /** The week's Monday, `YYYY-MM-DD`. */
  readonly week: string
  /** Bytes home kept by the end of that week. */
  readonly bytes: number
}

export type Overview = {
  readonly home: HomeReading["kind"]
  /** Bytes of recordings home keeps; null until home answered. */
  readonly homeBytes: number | null
  /** How many recordings home keeps; 0 until home answered. */
  readonly homeCount: number
  /** Bytes of recordings on this phone home doesn't hold yet. */
  readonly phoneBytes: number
  /** How many recordings, on home and on this phone, counted once. */
  readonly recordings: number
  /** Kinds with any recording, the most room first. */
  readonly kinds: ReadonlyArray<KindLine>
  /** Home's room week by week, oldest first; empty until home answered. */
  readonly growth: ReadonlyArray<GrowthWeek>
  /** How many are in each place; together, `recordings`. */
  readonly places: Readonly<Record<PlaceName, number>>
  /** How many of home's were set aside, whatever place each is in. */
  readonly aside: number
  /** How many copies are still here with no rule to keep them (#4348). */
  readonly overstay: number
}

/** The most weeks the growth chart shows: a quarter. */
export const GROWTH_WEEKS = 13

const DAY_MS = 86_400_000

/** The Monday (UTC) of the week `at` falls in, `YYYY-MM-DD`: home's week, which its counts and the growth chart keep. */
export function mondayOf(at: Date): string {
  const day = (at.getUTCDay() + 6) % 7
  const monday = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) -
      day * DAY_MS
  )
  return monday.toISOString().slice(0, 10)
}

/** The Monday of the week `at` falls in where this phone is, as its rows say the day it was recorded. */
export function mondayHereOf(at: Date): string {
  return mondayOf(
    new Date(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()))
  )
}

const weekAfter = (week: string): string =>
  new Date(Date.parse(`${week}T00:00:00Z`) + 7 * DAY_MS)
    .toISOString()
    .slice(0, 10)

/**
 * Home's room at the end of each week, from what reached it each week less
 * what was deleted from it that week, up to the week of `now`: at most
 * `GROWTH_WEEKS`, the room before them carried in, and a week nothing
 * arrived or left drawn level. A delete lowers the week it happened in and
 * never an earlier one (the owner ruled that a delete never rewrites a past
 * week, #2473; C2780).
 */
export function growthOf(
  weeks: HomeKept["weeks"],
  now: Date
): ReadonlyArray<GrowthWeek> {
  const first = weeks.at(0)
  if (first === undefined) return []
  const arrived = new Map(weeks.map((w) => [w.week, w.bytes - w.leftBytes]))
  const last = mondayOf(now)
  const all: Array<GrowthWeek> = []
  let total = 0
  for (let week = first.week; week <= last; week = weekAfter(week)) {
    total += arrived.get(week) ?? 0
    all.push({ week, bytes: total })
  }
  return all.slice(-GROWTH_WEEKS)
}

const earlier = (a: string, b: string): string =>
  Date.parse(a) <= Date.parse(b) ? a : b

/**
 * What the page shows, from home's reading and this phone's recordings.
 * `every` is home's whole list, where the page read it.
 */
export function overviewOf(
  home: HomeReading,
  phone: PhoneRead | null,
  now: Date,
  every: EveryNote | null = null
): Overview {
  const kept = home.kind === "read" ? home.kept : null
  const mine =
    kept === null
      ? (phone?.notes ?? [])
      : asListed(
          phone?.notes ?? [],
          null,
          idsOf(homeNotesOf(null, kept, every))
        )
  const lacked = mine.filter((note) => !homeLists(note))
  // Home's count has those it holds; with none, the copies here are counted.
  const waiting = kept === null ? mine : lacked
  const lines = new Map<Of, KindLine>()
  for (const kind of kept?.kinds ?? [])
    lines.set(kind.of, {
      of: kind.of,
      notes: kind.notes,
      bytes: kind.bytes,
      since: kind.since,
      phoneOnly: false,
    })
  for (const note of waiting) {
    const line = lines.get(note.of)
    lines.set(
      note.of,
      line === undefined
        ? {
            of: note.of,
            notes: 1,
            bytes: note.bytes,
            since: note.at,
            phoneOnly: !homeLists(note),
          }
        : {
            ...line,
            phoneOnly: line.phoneOnly && !homeLists(note),
            notes: line.notes + 1,
            bytes: line.bytes + note.bytes,
            since: earlier(line.since, note.at),
          }
    )
  }
  const onHome = (kept?.kinds ?? []).reduce((n, k) => n + k.notes, 0)
  const aside = (kept?.kinds ?? []).reduce((n, k) => n + k.setAside, 0)
  const places: Record<PlaceName, number> = {
    checking: 0,
    gone: 0,
    phone: 0,
    sent: 0,
    both: 0,
    home: 0,
  }
  for (const note of waiting) places[placeHere(note).at] += 1
  for (const { of, notes } of kept?.kinds ?? []) {
    if (hereOf(phone, of, undefined) === null) {
      places.checking += notes
      continue
    }
    // Home's own count says how many there are, whatever this phone last heard.
    const copies = mine
      .filter((note) => note.of === of && homeLists(note))
      .slice(0, notes)
    for (const note of copies) places[placeHere(note).at] += 1
    places.home += notes - copies.length
  }
  return {
    home: home.kind,
    homeBytes:
      kept === null ? null : kept.kinds.reduce((n, k) => n + k.bytes, 0),
    phoneBytes: lacked.reduce((n, note) => n + note.bytes, 0),
    homeCount: onHome,
    recordings: onHome + waiting.length,
    kinds: [...lines.values()].sort(
      (a, b) => b.bytes - a.bytes || KINDS.indexOf(a.of) - KINDS.indexOf(b.of)
    ),
    growth: kept === null ? [] : growthOf(kept.weeks, now),
    places,
    aside,
    overstay: mine.filter((note) => overstays(placeHere(note))).length,
  }
}

/**
 * Where a row's audio plays from (MD8): this phone's copy, home's (asked for
 * on each Play), or nowhere, when home holds it and gives none back.
 */
type PlaysFrom = "here" | "home" | "none"

/**
 * What home heard in a recording (MD8): its words, that it heard none,
 * nothing yet, or `unsaid` when home (an older one) didn't say.
 */
type Heard =
  | {
      readonly kind: "words"
      readonly text: string
      /** Home heard more than these first words. */
      readonly cut: boolean
    }
  | { readonly kind: "silent" }
  | { readonly kind: "notYet" }
  | { readonly kind: "unsaid" }

/** One recording in My data's list. */
export type KindItem = {
  readonly id: string
  readonly of: Of
  /** When it was recorded, ISO 8601. */
  readonly at: string
  /** When it reached home, ISO 8601; null for one home doesn't hold. */
  readonly arrivedAt: string | null
  readonly bytes: number
  readonly place: RecordPlace
  /** Home was told it was set aside. */
  readonly aside: boolean
  readonly plays: PlaysFrom
  /** How long it is, in milliseconds, once home heard it; else null. */
  readonly durationMs: number | null
  readonly heard: Heard
  /**
   * Home said My data may offer to delete it (MD3, #2477). Whether the page
   * does is `./deleting`'s `offersDelete`, which also asks whether this
   * phone can let its own copy go.
   */
  readonly deletable: boolean
  /**
   * When home let its recording go (IW14, #3183), ISO 8601; null while home
   * holds it, and for one only on this phone. Its words stay on home.
   */
  readonly wentAt: string | null
  /** Why home didn't take it, for one only on this phone it refused; else null. */
  readonly refused: Refused | null
  /** What it was said for, where that has a page this phone knows of; else null. */
  readonly saidFor: SaidFor | null
}

export type KindView = {
  /** The kind listed, or null for every kind. */
  readonly of: Of | null
  readonly home: HomeReading["kind"]
  /** Every recording listed for, on home and on this phone, counted once. */
  readonly notes: number
  /**
   * Whether `items` holds all home keeps of them, by home's own counts, so
   * what is in it can be added up and taken apart; false while home hasn't
   * said, or its list came only in part.
   */
  readonly whole: boolean
  /** Newest first: this phone's, and home's as far as they were read. */
  readonly items: ReadonlyArray<KindItem>
  /**
   * The copies on this phone of recordings home holds that home's list,
   * read only in part, hasn't said. Only a view of what is on this phone
   * counts them (`recordsOf`). With home not read they are in `items`.
   */
  readonly copies: ReadonlyArray<KindItem>
}

const playsFrom = (here: boolean, playsBack: boolean): PlaysFrom => {
  if (here) return "here"
  return playsBack ? "home" : "none"
}

type KeptNote = NonNullable<HomeKept["notes"]>[number]

/** One of home's recordings, of a named kind, as either of its reads says it. */
export type HomeNote = KeptNote & { readonly of: Of }

/**
 * A take as home's whole list says it (`lib/take-library`): none for one
 * deleted for good, which home no longer keeps, or of a kind this phone
 * doesn't know. That list doesn't say which may be deleted, so none is
 * offered; a kind's own page says it of its newest.
 */
export function homeNoteOf(take: LibraryTake): ReadonlyArray<HomeNote> {
  const { of } = take
  if (take.status === "deleted" || of === undefined || !isKind(of)) return []
  const went =
    take.status === "recording-let-go" ? (take.goneAt ?? take.storedAt) : null
  return [
    {
      id: take.id,
      of,
      recordedAt: take.recordedAt,
      storedAt: take.storedAt,
      size: take.size,
      setAsideAt: take.setAsideAt,
      deletable: false,
      durationMs: take.durationMs ?? null,
      heard: take.heard?.text ?? null,
      heardCut: false,
      playsBack: went === null,
      recordingLetGoAt: went,
    },
  ]
}

/**
 * Every recording home keeps of `of`, or of every kind (null), read page by
 * page to the end (C2779), with what became of the ones deleted left out.
 */
export type EveryNote = {
  readonly notes: ReadonlyArray<HomeNote>
}

/** Whether `notes` are all home says it keeps of `kind`: as many, their room, and those set aside. */
function addsUp(
  kind: HomeKept["kinds"][number],
  notes: ReadonlyArray<HomeNote>
): boolean {
  const bytes = notes.reduce(
    (n, note) => n + (note.recordingLetGoAt === null ? note.size : 0),
    0
  )
  const aside = notes.filter((note) => note.setAsideAt !== null).length
  return (
    notes.length === kind.notes &&
    bytes === kind.bytes &&
    aside === kind.setAside
  )
}

/**
 * Home's recordings of `of`, or of every kind (null), as far as what was
 * read can say, and whether that is all of them. Home's newest, as it just
 * said them, are enough where they cover its count. Past them, what was read
 * of its whole list (`every`) counts only for a kind it still adds up to:
 * one that doesn't has changed since (a recording deleted, or one more), and
 * which of its rows went isn't known, so none of them is listed.
 */
function homeNotesOf(
  of: Of | null,
  kept: HomeKept,
  every: EveryNote | null
): { readonly notes: ReadonlyArray<HomeNote>; readonly whole: boolean } {
  const newest =
    of === null ? [] : (kept.notes ?? []).map((note) => ({ ...note, of }))
  const kinds = kept.kinds.filter((kind) => of === null || kind.of === of)
  if (newest.length >= kinds.reduce((n, kind) => n + kind.notes, 0))
    return { notes: newest, whole: true }
  const said = new Set(newest.map((note) => note.id))
  const read = kinds.map((kind) => {
    const all = [
      ...newest,
      ...(every?.notes ?? []).filter(
        (note) => note.of === kind.of && !said.has(note.id)
      ),
    ]
    return addsUp(kind, all)
      ? { notes: all, whole: true }
      : { notes: newest, whole: false }
  })
  return {
    notes: read.flatMap(({ notes }) => notes),
    whole: read.every(({ whole }) => whole),
  }
}

/** Which recordings a list of home's names. */
const idsOf = ({
  notes,
  whole,
}: ReturnType<typeof homeNotesOf>): {
  readonly ids: ReadonlySet<string>
  readonly whole: boolean
} => ({ ids: new Set(notes.map(({ id }) => id)), whole })

/**
 * Whether this phone holds any recording of `of` (null: of any kind). Home's
 * whole list then says of each whether home has it, whatever this phone last
 * heard (#4348).
 */
export const holdsAny = (phone: PhoneRead | null, of: Of | null): boolean =>
  phone?.notes.some((note) => of === null || note.of === of) === true

/** Whether a page of `of` has home's whole list still to read. */
export const needsEvery = (
  of: Of | null,
  kept: HomeKept,
  every: EveryNote | null
): boolean => !homeNotesOf(of, kept, every).whole

/** Home's counts and newest without the recordings `ids` names, which it just deleted: `every` finds those past its newest. */
export function withoutDeleted(
  kept: HomeKept,
  every: EveryNote | null,
  of: Of | null,
  ids: ReadonlySet<string>
): { readonly kept: HomeKept; readonly every: EveryNote | null } {
  const newest = of === null ? [] : (kept.notes ?? [])
  const gone = new Map(
    [
      ...(every?.notes ?? []),
      ...newest.flatMap((note) => (of === null ? [] : [{ ...note, of }])),
    ].flatMap((note) => (ids.has(note.id) ? [[note.id, note] as const] : []))
  )
  return {
    kept: {
      ...kept,
      kinds: kept.kinds.flatMap((kind) => {
        const its = [...gone.values()].filter((note) => note.of === kind.of)
        const notes = kind.notes - its.length
        if (notes <= 0) return []
        return [
          {
            ...kind,
            notes,
            bytes: its.reduce(
              (n, note) => n - (note.recordingLetGoAt === null ? note.size : 0),
              kind.bytes
            ),
            setAside:
              kind.setAside -
              its.filter((note) => note.setAsideAt !== null).length,
          },
        ]
      }),
      notes: kept.notes?.filter((note) => !ids.has(note.id)) ?? null,
    },
    every:
      every === null
        ? null
        : { ...every, notes: every.notes.filter((note) => !ids.has(note.id)) },
  }
}

/** What home heard in `note`: words, none (heard, and silent), or not yet. */
function heardOf(note: KeptNote): Heard {
  if (note.heard === undefined) return { kind: "unsaid" }
  const text = note.heard?.trim() ?? ""
  if (text !== "") return { kind: "words", text, cut: note.heardCut }
  // Home's length comes only from its hearing (server `voice_repo::kept`),
  // so one without words heard silence.
  return note.durationMs === null ? { kind: "notYet" } : { kind: "silent" }
}

/**
 * The list of kind `of`, or of every kind (null), from home's reading and
 * this phone's recordings. Home's newest are read only when it was asked for
 * `of` (`listed`): one asked for another kind is not this one's. `every` is
 * home's whole list, where the page read it. `about` is what this phone keeps
 * of what takes were said for, which home's list doesn't say.
 */
export function kindOf(
  of: Of | null,
  listed: Of | null,
  home: HomeReading,
  phone: PhoneRead | null,
  now: Date,
  about: AboutSources = NO_SOURCES,
  every: EveryNote | null = null
): KindView {
  const list =
    home.kind === "read"
      ? homeNotesOf(
          of,
          listed === of ? home.kept : { ...home.kept, notes: null },
          every
        )
      : { notes: [], whole: false }
  const homeList = list.notes
  const listing = idsOf(list)
  const onList = listing.ids
  const known = asListed(phone?.notes ?? [], of, listing)
  const lines = overviewOf(
    home,
    phone === null ? null : { ...phone, notes: known },
    now
  ).kinds.filter((kind) => of === null || kind.of === of)
  const mine = known.filter((note) => of === null || note.of === of)
  const here = new Map(mine.map((note) => [note.id, note]))
  const fromHome = homeList.map((note): KindItem => ({
    id: note.id,
    of: note.of,
    at: note.recordedAt,
    arrivedAt: note.storedAt,
    bytes: note.size,
    place: placeOf(
      { says: "has", since: note.storedAt },
      hereOf(phone, note.of, here.get(note.id)),
      () => here.get(note.id)?.keeps ?? null
    ),
    aside: note.setAsideAt !== null,
    plays: playsFrom(here.has(note.id), note.playsBack),
    durationMs: note.durationMs,
    heard: heardOf(note),
    deletable: note.deletable,
    wentAt: note.recordingLetGoAt,
    refused: null,
    saidFor: saidFor(note.id, about),
  }))
  const ownItem = (note: PhoneNote): KindItem => ({
    id: note.id,
    of: note.of,
    at: note.at,
    arrivedAt: null,
    bytes: note.bytes,
    place: placeHere(note),
    aside: false,
    plays: "here",
    durationMs: null,
    heard: { kind: note.word.says === "has" ? "unsaid" : "notYet" },
    // Only home's word makes a recording deletable: one home doesn't hold
    // is a draft, deleted where it was made.
    deletable: false,
    wentAt: null,
    refused: note.word.says === "refused" ? (note.refused ?? null) : null,
    saidFor: saidFor(note.id, about),
  })
  const held = mine
    .filter((note) => homeLists(note) && !onList.has(note.id))
    .map(ownItem)
  const fromPhone = [
    ...mine.filter((note) => !homeLists(note)).map(ownItem),
    ...(home.kind === "read" ? [] : held),
  ]
  return {
    of,
    home: home.kind,
    notes: lines.reduce((n, line) => n + line.notes, 0),
    whole: list.whole,
    items: [...fromHome, ...fromPhone].sort(
      (a, b) => Date.parse(b.at) - Date.parse(a.at)
    ),
    copies: home.kind !== "read" || list.whole ? [] : held,
  }
}
