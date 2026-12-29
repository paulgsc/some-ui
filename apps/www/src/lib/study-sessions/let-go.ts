/**
 * The finished study sessions let go by hand on this phone, by when each was
 * made (C2841, C3004): home keeps them and the other phone shows them, and
 * they stay gone from this phone's screens. It is a record of its own, since
 * a session no longer here isn't always one let go: an older one also leaves
 * on its own once home holds it (#4363), and that one still shows. It is a
 * copy: the phone's database notes each as its row goes
 * (`device-backend/sessions-left`), which a kill can't undo (SLG1), and
 * remembers fewer of the oldest made.
 *
 * Before this record a session this phone had sent and no longer held was
 * one let go. `fillLetGo` writes those down once, from what is known then;
 * until it has (`whole`), that is still how one is told (`./home`).
 *
 * The last `SESSIONS_LET_GO_KEPT` let go are remembered beside those of the
 * latest let go, since nothing the phone keeps is unbounded: one let go
 * before them is forgotten, and can show again from home, and be let go
 * again. Never one of the last thousand for a let go that then fails. Of
 * those let go together, the oldest made count as let go first.
 */
import type { KeyedStorage, Salvaged } from "@some-ui/core-utils"
import { isRecord, onJson, openKept, writeKept } from "@some-ui/core-utils"

import type { Sent } from "@/lib/home-link/sent"
import { movesSignal } from "@/lib/moves"
import type { SessionRecord } from "@/lib/tenant/types"

export const SESSIONS_LET_GO_KEY = "some-ui:study-sessions-let-go"
/** Home lists every session, so no number is home's: as many as the reflections' (C2877). */
export const SESSIONS_LET_GO_KEPT = 1000

export type SessionsLetGo = {
  /** Whether those let go before this record are in it. */
  readonly whole: boolean
  /** When each was made, as an instant (`instant`), the last let go first. */
  readonly made: ReadonlyArray<string>
}

export const NONE_LET_GO: SessionsLetGo = { whole: false, made: [] }

/** An instant as one text, however each side spells it; none for what names none. */
export const instant = (at: unknown): string => {
  const ms = typeof at === "string" ? Date.parse(at) : Number.NaN
  return Number.isNaN(ms) ? "" : String(ms)
}

const letGoMoves = movesSignal()
/** Moves each time the record does, for a screen to look again. */
export const sessionsLetGoMoved = letGoMoves.moves

const read = onJson((value): Salvaged<SessionsLetGo> | null => {
  if (!isRecord(value) || !Array.isArray(value.made)) return null
  const made = value.made.filter((at): at is string => typeof at === "string")
  return {
    value: { whole: value.whole === true, made },
    whole: made.length === value.made.length,
  }
})

export const sessionsLetGo = (storage: KeyedStorage | null): SessionsLetGo =>
  openKept(storage, SESSIONS_LET_GO_KEY, read, NONE_LET_GO).value

/** Keeps `made`, the last let go first; false where the storage won't take it. */
function keep(
  storage: KeyedStorage | null,
  whole: boolean,
  made: ReadonlyArray<string>
): boolean {
  const last = [...new Set(made)].filter((at) => at !== "")
  const isKept = writeKept(
    storage,
    SESSIONS_LET_GO_KEY,
    { whole, made: last },
    read
  )
  if (isKept) letGoMoves.moved()
  return isKept
}

/** When each of `left`, which left on their own, that was let go by hand since was made. */
export const letGoSince = (
  left: ReadonlyArray<Made & { readonly letGo: boolean }>
): ReadonlySet<string> =>
  new Set(left.flatMap((one) => (one.letGo ? [instant(one.createdAt)] : [])))

const newestMadeFirst = (made: ReadonlyArray<string>): Array<string> =>
  [...made].sort((a, b) => Number(b) - Number(a))

type Made = Pick<SessionRecord, "createdAt">

/**
 * Remembers each of `sessions` as let go by hand, beside the last
 * `SESSIONS_LET_GO_KEPT`; false where the storage won't.
 */
export function noteLetGo(
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<Made>
): boolean {
  if (sessions.length === 0) return true
  const { whole, made } = sessionsLetGo(storage)
  return keep(storage, whole, [
    ...newestMadeFirst(sessions.map(({ createdAt }) => instant(createdAt))),
    ...made.slice(0, SESSIONS_LET_GO_KEPT),
  ])
}

/** Takes that back for each of `sessions`, which is still here after all. */
export function forgetLetGo(
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<Made>
): boolean {
  const { whole, made } = sessionsLetGo(storage)
  const back = new Set(sessions.map(({ createdAt }) => instant(createdAt)))
  if (!made.some((at) => back.has(at))) return true
  return keep(
    storage,
    whole,
    made.filter((at) => !back.has(at))
  )
}

/** The last removal asked for, settled once it has ended either way. */
let removing: Promise<unknown> = Promise.resolve()

/**
 * Runs `remove` once every removal of sessions asked for before it has ended:
 * by hand (`home-link/let-go`, `./own`) or on their own (`./leave`). Each
 * notes or forgets what was let go by which rows it finds, so two at once
 * could each take the other's for its own.
 */
export function oneRemoval<T>(remove: () => Promise<T>): Promise<T> {
  const run = removing.then(remove)
  // Ignored: `run` itself tells its caller; this only says it has ended.
  removing = run.catch(() => undefined)
  return run
}

/** When each session `sent` remembers home holding was made, where it says. */
export const sentMade = (sent: Sent): ReadonlySet<string> =>
  new Set(
    // `updatedAt createdAt`, as `home-link/sent` keeps it.
    Object.values(sent.sessions)
      .map((entry) => instant(entry.split(" ")[1]))
      .filter((made) => made !== "")
  )

/**
 * Writes down, once, those let go before this record: what `sent` says a home
 * holds, whichever the phone was paired with, and `known` lacks, this phone's
 * rows and those that left on their own; `sent` is read before `known`, so one
 * sent since isn't taken for one. True once the record is whole.
 */
export function fillLetGo(
  storage: KeyedStorage | null,
  known: ReadonlyArray<Made>,
  sent: Sent | null
): boolean {
  const { whole, made } = sessionsLetGo(storage)
  if (whole) return true
  const counted = new Set([
    ...made,
    ...known.map(({ createdAt }) => instant(createdAt)),
  ])
  const before = newestMadeFirst(
    [...(sent === null ? [] : sentMade(sent))].filter((at) => !counted.has(at))
  )
  // Beside `made`, whose latest may be of a let go that fails yet.
  return keep(storage, true, [
    ...made,
    ...before.slice(0, SESSIONS_LET_GO_KEPT),
  ])
}
