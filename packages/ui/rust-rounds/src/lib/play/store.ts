/**
 * Rust Rounds' kept records on the phone, through the one reader and writer
 * of a kept record (core-utils `openKept`/`writeKept`, KR1): a value this
 * build cannot read whole is copied aside before anything is written over
 * it, and storage that cannot be read takes no write at all.
 *
 * - `LOG_KEY`, the log (`some-ui.rust-round-log/1`). Append-only: `append`
 *   opens what is stored and adds to it, never writing the session's own copy
 *   over it. A card's event is added once: one the stored log already holds
 *   (the same card, left at the same moment) is not added again, so two
 *   openings that both settle a card left waiting on its note log it once.
 *   An addition the phone refused is not dropped: it is kept (`unlogged`, in
 *   the place record, and in memory should that write be refused too, which
 *   then lasts only as long as this opening) and
 *   written with the next addition, or by `flush` at the next opening, and
 *   `append` says false until every one of them is in the log.
 *   A sitting leaves the log only by `letGo`, once home holds it (HS8,
 *   #4277), and never one that may still be added to: a sitting added to
 *   after it left would go home under its id without what left, which home
 *   refuses, and what was added would wait here for good. `settled` names those that can't be: nothing was added to them
 *   since the page loaded, no addition refused waits for them, and no card
 *   or paste still to be settled, or still open, is in them already: the next
 *   opening logs it again, and only the log says it was.
 * - `HELD_KEY`, what plays: the rounds taken, rustc's recorded runs, every
 *   version of the tutor notes, and what the phone knows of the rounds home
 *   holds (`./held`). `hold` merges (`mergeHeld`), and every keeper of the
 *   same storage hears each write (`subscribe`).
 * - `PLACE_KEY`, the card on screen and how far into it, so leaving at any
 *   card and coming back lands on it with nothing lost; the take under way
 *   (`taking`) and the cards left while their voice note was still being
 *   kept (`pending`), so a note that lands after the screen was left, or the
 *   app was ended, still finds its card at the next opening; an error being
 *   pasted from the desk (`desk`), and those left while their note was still
 *   being kept (`deskPending`), the same way (RR4c); and the additions the
 *   log refused (`unlogged`), which only the store writes.
 */
import type {
  CardEvent,
  CardRef,
  DeskPaste,
  RoundLog,
  Session,
} from "@rust-rounds/lib/formats"
import {
  CardEventSchema,
  CardRefSchema,
  DeskPasteSchema,
  RoundLogSchema,
  RoundSchema,
  TutorNotesSchema,
} from "@rust-rounds/lib/formats"
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  isRecord,
  openKept,
  readJson,
  writeKept,
} from "@some-ui/core-utils"
import { RustcRunSchema } from "@some-ui/program-proof"
import { z } from "zod"

import type { Held } from "./held"
import { mergeHeld, NOTHING_HELD, NOTHING_ON_HOME } from "./held"
import { HELD_KEY, LET_GO_KEY, LOG_KEY, PLACE_KEY } from "./keys"
import type { LogAdd, SessionHead } from "./log"
import { appendToLog, EMPTY_LOG, holdsAdd, withHome } from "./log"

export { HELD_KEY, LOG_KEY, PLACE_KEY } from "./keys"

/**
 * Whether the card was played before it came up: never, in an earlier turn,
 * or just now, the only card left to come back to.
 */
export type Again = "fresh" | "played" | "same" | "unknown"

/** The card on screen, and what has happened on it so far. */
export type Visit = CardRef & {
  /** The voice note said on this card; null while none is kept. */
  readonly note: string | null
  readonly pinned: boolean
  readonly again: Again
}

/** What the entry says to come back to a card: its concept and number. */
export type Title = { readonly concept: string; readonly number: number }

/** Where the person is: the card on screen, and the concept they chose. */
export type Place = {
  readonly visit: Visit
  /** The concept picked from the menu; null for Mixed. */
  readonly menu: string | null
  readonly title: Title
}

/** A card left while its voice note was still being kept: logged once it lands. */
export type Pending = {
  /** What the take was started on (`lineOf`). */
  readonly line: string
  /** When the take was started (ms since the epoch). */
  readonly since: number
  /** Read by nothing now; an earlier build can't read a place without it. */
  readonly title: Title
  /**
   * The card's event, with the note it had when left: null, or the note a
   * Redo under way would supersede (D2).
   */
  readonly event: CardEvent
  readonly guessedWrong: boolean
}

/** A take under way: the card it was started on (`lineOf`), and when (ms since the epoch). */
export type Taking = { readonly line: string; readonly since: number }

/**
 * An error being pasted from the desk, from any card (RR4c): the paste as it
 * will be logged, named by when its step opened, its text possibly blank yet.
 */
export type DeskDraft = DeskPaste

/** A paste left while its voice note was still being kept (`deskLine`): logged once it lands. */
export type DeskPending = Taking & { readonly paste: DeskPaste }

const HeldSchema = z.strictObject({
  v: z.literal(1),
  rounds: z.array(RoundSchema),
  runs: z.record(z.string(), RustcRunSchema),
  notes: z.array(TutorNotesSchema),
  notesMissing: z.boolean(),
  // Absent from a record kept before the phone talked to home: it knew of
  // no round there.
  home: z
    .strictObject({
      sent: z.array(z.string()),
      fetched: z.array(z.string()),
      refused: z.array(
        z.strictObject({
          id: z.string(),
          why: z.enum(["other-round", "not-taken"]),
        })
      ),
      unread: z.array(z.string()),
      ended: z.array(z.string()).default([]),
    })
    .default(() => ({
      sent: [...NOTHING_ON_HOME.sent],
      fetched: [...NOTHING_ON_HOME.fetched],
      refused: [...NOTHING_ON_HOME.refused],
      unread: [...NOTHING_ON_HOME.unread],
      ended: [...NOTHING_ON_HOME.ended],
    })),
})

const TitleSchema = z.strictObject({
  concept: z.string(),
  number: z.int().positive(),
})

const TakingSchema = z.strictObject({ line: z.string(), since: z.number() })

/** An addition the log refused, with the session it belongs to. */
type Unlogged = { readonly head: SessionHead; readonly add: LogAdd }

const UnloggedSchema = z.strictObject({
  head: z.strictObject({ id: z.string(), startedAt: z.string() }),
  add: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("card"),
      event: CardEventSchema,
      guessedWrong: z.boolean(),
    }),
    z.strictObject({ kind: z.literal("pin"), ref: CardRefSchema }),
    z.strictObject({ kind: z.literal("desk"), paste: DeskPasteSchema }),
  ]),
})

const PlaceRecordSchema = z.strictObject({
  v: z.literal(1),
  place: z
    .strictObject({
      visit: z
        .strictObject({
          round: z.string(),
          card: z.string(),
          // A card's stage, pick and reveal, kept until TALK5 (#2550): read,
          // so a place kept before it still opens, and dropped.
          stage: z.enum(["choose", "speak", "see"]).optional(),
          picked: z.string().nullable().optional(),
          note: z.string().nullable(),
          shown: z.boolean().optional(),
          pinned: z.boolean(),
          again: z.enum(["fresh", "played", "same", "unknown"]),
        })
        .transform(
          ({ stage: _stage, picked: _picked, shown: _shown, ...visit }) => visit
        ),
      menu: z.string().nullable(),
      title: TitleSchema,
    })
    .nullable(),
  // Absent from a record kept before there was one: none under way.
  taking: TakingSchema.nullable().default(null),
  unlogged: z.array(UnloggedSchema).default([]),
  pending: z.array(
    z.strictObject({
      line: z.string(),
      since: z.number(),
      title: TitleSchema,
      event: CardEventSchema,
      guessedWrong: z.boolean(),
    })
  ),
  // Absent from a record kept before the desk step: none open, none waiting.
  desk: DeskPasteSchema.extend({ pasted: z.string() }).nullable().default(null),
  deskPending: z
    .array(TakingSchema.extend({ paste: DeskPasteSchema }))
    .default([]),
})

function parsed<T>(schema: z.ZodType<T>): (value: unknown) => T | null {
  return (value) => {
    const result = schema.safeParse(value)
    return result.success ? result.data : null
  }
}

const readLog = readJson(parsed(RoundLogSchema))
const readHeld = readJson(parsed(HeldSchema))
const readPlace = readJson(parsed(PlaceRecordSchema))

/** The log as kept in `storage`, read only: what goes home of it (`lib/kept-home`). */
export const keptLog = (storage: KeyedStorage | null): RoundLog =>
  openKept(storage, LOG_KEY, readLog, EMPTY_LOG).value

/** Where the session was: the card on screen, the take under way, and the cards waiting on a note. */
type Whereabouts = {
  readonly place: Place | null
  readonly taking: Taking | null
  readonly pending: ReadonlyArray<Pending>
  readonly desk: DeskDraft | null
  readonly deskPending: ReadonlyArray<DeskPending>
}

/** What the store opened: each record, or what stands in for one it could not read. */
export type Opened = Whereabouts & {
  readonly log: RoundLog
  readonly held: Held
  /** How many additions the log refused, still kept to write to it. */
  readonly unlogged: number
}

const NO_PLACE: z.infer<typeof PlaceRecordSchema> = {
  v: 1,
  place: null,
  taking: null,
  unlogged: [],
  pending: [],
  desk: null,
  deskPending: [],
}

export type RoundsStore = {
  readonly open: () => Opened
  /**
   * Adds to the stored log, once, after every addition it refused before: a
   * card's event the log already holds is not added again. False while any
   * of them is not kept.
   */
  readonly append: (head: SessionHead, add: LogAdd) => boolean
  /** Writes the additions the log refused before; false while any is not kept. */
  readonly flush: () => boolean
  /** The sittings nothing more is to be added to, as above. */
  readonly settled: () => ReadonlyArray<Session>
  /**
   * Takes `sessions`, each `settled` and still as given, out of the log: home
   * holds them. False when the phone did not store it, and they all stay.
   */
  readonly letGo: (sessions: ReadonlyArray<Session>) => boolean
  /**
   * Puts back in the log each of `sessions`, this phone's own as they left
   * it, that it lacks: home has lost them. False when the phone did not store
   * it. One this build can't read stays out.
   */
  readonly takeBack: (sessions: ReadonlyArray<unknown>) => boolean
  /**
   * Notes that one of `sent`, this phone's own sittings the home of `pairing`
   * holds, has left for it, if any isn't in the log, once for each home; and
   * finds those noted before (`foundAt`).
   */
  readonly noteLeft: (pairing: string, sent: ReadonlySet<string>) => void
  /**
   * The home of `pairing` holds `held`, any phone's: one noted under another
   * pairing, and among them, left for this same home. It notes none anew.
   */
  readonly foundAt: (pairing: string, held: ReadonlySet<string>) => void
  /** One sitting that left for each home some did, by the pairing it left under. */
  readonly leftFor: () => Readonly<Record<string, string>>
  /** What plays, as stored now. */
  readonly held: () => Held
  /** Keeps what plays (`mergeHeld`); false when the phone did not keep it. */
  readonly hold: (held: Held) => boolean
  /**
   * Calls `listener` after each write of what plays, by any keeper of the
   * same storage. Returns an unsubscribe.
   */
  readonly subscribe: (listener: () => void) => () => void
  /** Keeps where the session is; false when the phone did not keep it. */
  readonly place: (whereabouts: Whereabouts) => boolean
}

/** The sittings added to since the page loaded, by the storage of their log. */
const addedTo = new WeakMap<KeyedStorage, Set<string>>()

/** One sitting that left, by the pairing it left under. */
const LeftSchema = z.record(z.string(), z.string())
const readLeft = readJson(parsed(LeftSchema))

/** Who hears a write of what plays, by the storage it was written to. */
const heldListeners = new WeakMap<KeyedStorage, Set<() => void>>()

function listenersOf(storage: KeyedStorage): Set<() => void> {
  const found = heldListeners.get(storage)
  if (found !== undefined) return found
  const made = new Set<() => void>()
  heldListeners.set(storage, made)
  return made
}

/** The records in `storage`; with none (or one that throws), nothing is kept. */
export function keptRounds(storage: KeyedStorage | null): RoundsStore {
  /** What plays as stored, and whether it may be written over. */
  const keptHeld = (): { held: Held; writable: boolean } => {
    const kept = openKept(storage, HELD_KEY, readHeld, {
      v: 1,
      ...NOTHING_HELD,
    })
    const { v: _held, ...held } = kept.value
    return { held, writable: kept.writable }
  }
  const openHeld = (): Held => keptHeld().held
  const openPlace = (): z.infer<typeof PlaceRecordSchema> =>
    openKept(storage, PLACE_KEY, readPlace, NO_PLACE).value
  /**
   * The additions the log refused, oldest first: read from the place record
   * once, then held here too, so one is kept even if that record refuses it.
   */
  let unlogged: ReadonlyArray<Unlogged> | null = null
  const waiting = (): ReadonlyArray<Unlogged> =>
    (unlogged ??= openPlace().unlogged)

  /** Writes `adds` to the log in order; keeps them to write again when it is refused. */
  function write(adds: ReadonlyArray<Unlogged>): boolean {
    if (adds.length === 0) return true
    if (storage !== null) {
      const added = addedTo.get(storage) ?? new Set()
      for (const { head } of adds) added.add(head.id)
      addedTo.set(storage, added)
    }
    const kept = openKept(storage, LOG_KEY, readLog, EMPTY_LOG)
    const log = adds.reduce(
      (each, { head, add }) =>
        holdsAdd(each, add) ? each : appendToLog(each, head, add),
      kept.value
    )
    const written =
      kept.writable &&
      (log === kept.value || writeKept(storage, LOG_KEY, log, readLog))
    const before = waiting()
    unlogged = written ? [] : adds
    if (before.length > 0 || !written) {
      writeKept(
        storage,
        PLACE_KEY,
        { ...openPlace(), unlogged: waiting() },
        readPlace
      )
    }
    return written
  }

  const leftFor = (): Readonly<Record<string, string>> =>
    openKept(storage, LET_GO_KEY, readLeft, {}).value

  const writeLeft = (left: Readonly<Record<string, string>>): void => {
    writeKept(storage, LET_GO_KEY, left, readLeft)
  }
  const foundAt = (pairing: string, held: ReadonlySet<string>): void => {
    const left = leftFor()
    const isHere = ([under, id]: readonly [string, string]): boolean =>
      under !== pairing && held.has(id)
    const here = Object.entries(left).find(isHere)
    if (here === undefined) return
    const others = Object.entries(left).filter((entry) => !isHere(entry))
    writeLeft({ [pairing]: here[1], ...Object.fromEntries(others) })
  }

  /** The log, its sittings nothing more is to be added to, and whether it may be written. */
  const settledLog = (): {
    readonly log: RoundLog
    readonly settled: ReadonlyArray<Session>
    readonly writable: boolean
  } => {
    const { value: log, writable } = openKept(
      storage,
      LOG_KEY,
      readLog,
      EMPTY_LOG
    )
    const added = storage === null ? undefined : addedTo.get(storage)
    // Read again, not `waiting()`: another opening may have kept more since.
    const { value: place, writable: isPlaceRead } = openKept(
      storage,
      PLACE_KEY,
      readPlace,
      NO_PLACE
    )
    // Unread, and not set aside: a later build may settle what it holds.
    if (!isPlaceRead) return { log, settled: [], writable }
    const owed = new Set(
      [...waiting(), ...place.unlogged].map(({ head }) => head.id)
    )
    const unsettled: ReadonlyArray<LogAdd> = [
      ...place.pending.map(({ event, guessedWrong }) => ({
        kind: "card" as const,
        event,
        guessedWrong,
      })),
      ...[
        ...place.deskPending.map(({ paste }) => paste),
        ...(place.desk === null ? [] : [place.desk]),
      ].map((paste) => ({ kind: "desk" as const, paste })),
    ]
    const settled = log.sessions.filter(
      (session) =>
        added?.has(session.id) !== true &&
        !owed.has(session.id) &&
        !unsettled.some((add) => holdsAdd({ ...log, sessions: [session] }, add))
    )
    return { log, settled, writable }
  }

  return {
    open(): Opened {
      const held = openHeld()
      const { v: _place, unlogged: refused, ...whereabouts } = openPlace()
      unlogged ??= refused
      return {
        log: openKept(storage, LOG_KEY, readLog, EMPTY_LOG).value,
        held,
        ...whereabouts,
        unlogged: waiting().length,
      }
    },
    append: (head, add): boolean => write([...waiting(), { head, add }]),
    flush: (): boolean => write(waiting()),
    settled: () => settledLog().settled,
    letGo(sessions): boolean {
      if (sessions.length === 0) return true
      const { log, settled, writable } = settledLog()
      if (!writable) return false
      const given = new Map(
        sessions.map((each) => [each.id, canonicalJson(each)])
      )
      const leaving = new Set(
        settled.filter((each) => given.get(each.id) === canonicalJson(each))
      )
      if (leaving.size === 0) return false
      const kept = log.sessions.filter((each) => !leaving.has(each))
      return writeKept(storage, LOG_KEY, { ...log, sessions: kept }, readLog)
    },
    takeBack(sessions): boolean {
      const { value: log, writable } = openKept(
        storage,
        LOG_KEY,
        readLog,
        EMPTY_LOG
      )
      if (!writable) return false
      const here = new Set(log.sessions.map(({ id }) => id))
      const whole = withHome(
        log,
        sessions.filter((each) => !isRecord(each) || !here.has(String(each.id)))
      )
      return whole === log || writeKept(storage, LOG_KEY, whole, readLog)
    },
    noteLeft(pairing, sent): void {
      foundAt(pairing, sent)
      if (Object.hasOwn(leftFor(), pairing)) return
      const { value: log, writable } = openKept(
        storage,
        LOG_KEY,
        readLog,
        EMPTY_LOG
      )
      // A log that can't be read says nothing of what left it.
      if (!writable) return
      const kept = new Set(log.sessions.map(({ id }) => id))
      const gone = [...sent].find((id) => !kept.has(id))
      if (gone !== undefined) writeLeft({ ...leftFor(), [pairing]: gone })
    },
    foundAt,
    leftFor,
    held: openHeld,
    hold(held): boolean {
      const stored = keptHeld()
      if (!stored.writable) return false
      const written = writeKept(
        storage,
        HELD_KEY,
        { v: 1, ...mergeHeld(stored.held, held) },
        readHeld
      )
      if (written && storage !== null) {
        for (const listener of [...listenersOf(storage)]) listener()
      }
      return written
    },
    subscribe(listener): () => void {
      if (storage === null) return (): void => {}
      const listeners = listenersOf(storage)
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    place(whereabouts): boolean {
      return writeKept(
        storage,
        PLACE_KEY,
        { v: 1, ...whereabouts, unlogged: waiting() },
        readPlace
      )
    },
  }
}
