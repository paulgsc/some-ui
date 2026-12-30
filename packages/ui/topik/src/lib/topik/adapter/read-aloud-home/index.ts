/**
 * Read aloud's paces and sentence tally as home keeps them, joined with the
 * phone's own (HOME-STATE HS3, #4050). www hands in what home
 * answered, read beside its drain or in it; what the phone sends is `readAloudForHome`, and what either
 * keeps of a word or a sentence once joined is `read-aloud/records` and
 * `read-aloud/tally`'s to say.
 *
 * KPT1 (promise, #4050):
 * - Claim: with both phones paired to one home, each word's pace and each
 *   sentence's row come to be the same on both and on home once each has
 *   read home after the other's last send; no showing or rep is counted
 *   twice; and what was cleared, or started over, on either stays so on
 *   both. No row a clear on one phone takes from the other goes before home
 *   has it, or a row of that sentence saying at least as much.
 * - Family: which phone read, counted, cleared or dropped a word × the order
 *   of each phone's reads and sends × home answering or away × one row on
 *   both phones or on one × the phone keeping what it joined or full × home
 *   keeping, not answering for, answering with another, or refusing a row a
 *   clear is to take.
 * - Tolerance: showings of one sentence on both phones, neither having read
 *   the other's, count as the higher of the two and not their sum. A clear
 *   takes what the other phone counted of a sentence begun before it from
 *   both phones' screens, home keeping it, and the two phones' clocks say which came first, of a row the
 *   clearing phone never read or had no room to keep. A showing on a phone
 *   whose clock is behind a clear it knows of is dated just after it, and
 *   the screen says that date. While home answers a row a clear is to take
 *   with another one, neither the clear nor this phone's tally goes on, and
 *   each run says it fell short. A row home refuses for good (it takes any
 *   object) goes with the clear and is reported; so may a showing made on a
 *   phone out of room, once there is room again. Two phones in front at once can each send
 *   over the other's until the one that counted more comes to the front
 *   again. The same new file of a set picked on one phone and later on the
 *   other starts its changed words over twice, losing the reps between; a
 *   lesson left open since before a word started over counts none of that
 *   word's reps until it is opened again; and a word dropped before its
 *   pace had come from home takes that pace when it does. A clear made by a
 *   build before this one was never told to home, nor a pace dropped by
 *   one: what home kept from before shows again, until it is cleared or
 *   dropped again. A phone on such a build sends its own row over home's,
 *   and the higher is sent again by the phone that has it.
 * - Proof: `index.test.ts`, and through the real drain, www's
 *   `lib/home-link/__tests__/korean-join.test.ts` and, at random,
 *   `korean-random.test.ts`, its sweep a test for each answer, so each has
 *   VP1's minute on a slow CI runner.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { localStorageOrNull } from "@some-ui/core-utils"
import type { KoreanEntry } from "@topik/lib/topik/adapter/read-aloud-store"
import {
  clearedEntry,
  ClearedSchema,
  createReadAloudStore,
  cutEntry,
  isSame,
  paceEntry,
  rowEntry,
} from "@topik/lib/topik/adapter/read-aloud-store"
import {
  joinPace,
  own,
  readPaceEntry,
} from "@topik/lib/topik/read-aloud/records"
import type { TallyRow } from "@topik/lib/topik/read-aloud/tally"
import {
  joinTally,
  laterOf,
  readTallyRow,
  withoutCleared,
} from "@topik/lib/topik/read-aloud/tally"
import { z } from "zod"

/** Home's Korean kinds the phone reads back and joins with its own. */
export const JOINED_KINDS = ["pace", "tally"] as const
type JoinedKind = (typeof JOINED_KINDS)[number]

/** What home has and lacks of its entries and the phone's own as one. */
type Parted = {
  /** Those home holds as they are. */
  readonly held: ReadonlyArray<KoreanEntry>
  /** Those the phone knew more of, to send as they are joined. */
  readonly lacking: ReadonlyArray<KoreanEntry>
}

export type JoinedFromHome = Parted & {
  /**
   * Whether the phone kept them joined. Where it had no room, its own then
   * say less than home's, and only `lacking` may be sent, never they.
   */
  readonly isKept: boolean
}

const WordOf = z.object({ wordId: z.string().min(1) })
const SentenceOf = z.object({ sentence: z.string().min(1) })
/** A row a clear took, as `cutEntry` keeps it. */
const CutOf = z.object({ cut: z.string().min(1), cutAt: z.string() })

/** Home's `bodies` this build reads, by the id each names; another is passed over. */
const byId = <T>(
  bodies: ReadonlyArray<unknown>,
  idOf: (body: unknown) => string | undefined,
  readOne: (body: unknown) => T | null
): Record<string, T> =>
  Object.fromEntries(
    bodies.flatMap((body): Array<[string, T]> => {
      const id = idOf(body)
      const value = readOne(body)
      return id === undefined || value === null ? [] : [[id, value]]
    })
  )

/** Each of `all` as home's entry, by whether home's, joined with it, says any more than it did. */
function parted<T>(
  all: Readonly<Record<string, T>>,
  home: Record<string, T>,
  join: (there: T, here: T, id: string) => T,
  entryOf: (each: [string, T]) => KoreanEntry
): Parted {
  const held: Array<KoreanEntry> = []
  const lacking: Array<KoreanEntry> = []
  for (const [id, here] of Object.entries(all)) {
    const there = own(home, id)
    const isHeld = there !== undefined && isSame(join(there, here, id), there)
    ;(isHeld ? held : lacking).push(entryOf([id, here]))
  }
  return { held, lacking }
}

/** Home's sentence rows among `bodies`, those from before a clear too. */
const rowsIn = (bodies: ReadonlyArray<unknown>): Record<string, TallyRow> =>
  byId(
    bodies,
    (body) => SentenceOf.safeParse(body).data?.sentence,
    readTallyRow
  )

/** The latest clear among `bodies`, or null. */
const clearIn = (bodies: ReadonlyArray<unknown>): string | null =>
  bodies.reduce<string | null>(
    (at, body) =>
      laterOf(at, ClearedSchema.safeParse(body).data?.clearedAt ?? null),
    null
  )

/** `there` and `here`, one sentence's rows, as one. */
const joinRows = (there: TallyRow, here: TallyRow, id: string): TallyRow =>
  own(joinTally({ [id]: there }, { [id]: here }, null), id) ?? here

/**
 * What joining home's tally `bodies` would take from this phone though they
 * say less of it: the rows a clear made on the other phone reaches, as home
 * is to keep them first (`cutEntry`). By home's answer alone, since what
 * this phone remembers sending may be gone from there (put back from an
 * older backup). None once the phone knows of that clear.
 */
export function cutByClear(
  bodies: ReadonlyArray<unknown>,
  storage: KeyedStorage | null = localStorageOrNull()
): Array<KoreanEntry> {
  const store = createReadAloudStore(storage)
  const clearedAt = clearIn(bodies)
  if (
    clearedAt === null ||
    laterOf(store.tallyCleared(), clearedAt) !== clearedAt
  )
    return []
  const mine = store.tally()
  const stays = withoutCleared(mine, clearedAt)
  const home = rowsIn(bodies)
  // Those a run before this one kept there, before it was cut short.
  const cut = byId(
    bodies,
    (body) => {
      const { data } = CutOf.safeParse(body)
      return data?.cutAt === clearedAt ? data.cut : undefined
    },
    readTallyRow
  )
  return Object.entries(mine).flatMap(([id, row]) => {
    const isHeld = [own(home, id), own(cut, id)].some(
      (there) => there !== undefined && isSame(joinRows(there, row, id), there)
    )
    return isHeld || own(stays, id) !== undefined
      ? []
      : [cutEntry([id, row], clearedAt)]
  })
}

/**
 * Joins what home keeps of `kind`, its every standing body, with the
 * phone's own, and says what home has and lacks of the two as one.
 */
export function joinFromHome(
  kind: JoinedKind,
  bodies: ReadonlyArray<unknown>,
  storage: KeyedStorage | null = localStorageOrNull()
): JoinedFromHome {
  const store = createReadAloudStore(storage)
  if (kind === "pace") {
    const home = byId(
      bodies,
      (body) => WordOf.safeParse(body).data?.wordId,
      readPaceEntry
    )
    const { value, isKept } = store.joinPaces(home)
    return { isKept, ...parted(value, home, joinPace, paceEntry) }
  }
  const cleared = clearIn(bodies)
  const at = laterOf(store.tallyCleared(), cleared)
  const home = withoutCleared(rowsIn(bodies), at)
  const { value, isKept } = store.joinTally(home, cleared)
  const rows = parted(value, home, joinRows, rowEntry)
  const mark = clearedEntry(at)
  return cleared === at
    ? { isKept, held: [...mark, ...rows.held], lacking: rows.lacking }
    : { isKept, held: rows.held, lacking: [...mark, ...rows.lacking] }
}
