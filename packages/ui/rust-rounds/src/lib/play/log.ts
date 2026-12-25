/**
 * Adding to the log (`some-ui.rust-round-log/1`). Only ever adds: a session
 * is opened by its first addition, a card event is appended to it, and
 * nothing already logged is rewritten or dropped (CLAUDE.md, "Never lose the
 * record"). A session has a start and no end: leaving is not finishing.
 *
 * Beside it, `withHome` lays the sessions other phones played (HS4, #4050)
 * into the log the screens read; the kept log never takes one.
 */
import type {
  CardEvent,
  CardRef,
  DeskPaste,
  RoundLog,
  Session,
} from "@rust-rounds/lib/formats"
import { LOG_SCHEMA, RoundLogSchema } from "@rust-rounds/lib/formats"
import { canonicalJson, isRecord } from "@some-ui/core-utils"

export const EMPTY_LOG: RoundLog = { schema: LOG_SCHEMA, sessions: [] }

/** One opening of Rust Rounds, as the log names it. */
export type SessionHead = { readonly id: string; readonly startedAt: string }

/** What one addition to the log carries. */
export type LogAdd =
  | {
      readonly kind: "card"
      readonly event: CardEvent
      /** The tutor's `expect` differs from rustc's recorded run. */
      readonly guessedWrong: boolean
    }
  | { readonly kind: "pin"; readonly ref: CardRef }
  /** An error pasted from the owner's own code, and the note said on it. */
  | { readonly kind: "desk"; readonly paste: DeskPaste }

/**
 * `log` already holds `add`: the same card's event, left at the same moment,
 * or a paste from the desk made at the same moment. A pin is never held this
 * way; `appendToLog` adds a pin once by itself.
 */
export function holdsAdd(log: RoundLog, add: LogAdd): boolean {
  if (add.kind === "desk") {
    return log.sessions.some((session) =>
      session.fromMyDesk.some((each) => each.at === add.paste.at)
    )
  }
  if (add.kind !== "card") return false
  const { round, card, at } = add.event
  return log.sessions.some((session) =>
    session.cards.some(
      (each) => each.round === round && each.card === card && each.at === at
    )
  )
}

const sameRef = (a: CardRef, b: CardRef): boolean =>
  a.round === b.round && a.card === b.card

/** `log` with `add` appended to the session `head` names, opened if new. */
export function appendToLog(
  log: RoundLog,
  head: SessionHead,
  add: LogAdd
): RoundLog {
  const found = log.sessions.find((session) => session.id === head.id)
  const session = found ?? {
    id: head.id,
    startedAt: head.startedAt,
    cards: [],
    pinned: [],
    fromMyDesk: [],
    tutorGuessedWrong: [],
  }
  const withRef = (
    refs: ReadonlyArray<CardRef>,
    ref: CardRef
  ): Array<CardRef> =>
    refs.some((each) => sameRef(each, ref)) ? [...refs] : [...refs, ref]
  const next =
    add.kind === "pin"
      ? { ...session, pinned: withRef(session.pinned, add.ref) }
      : add.kind === "desk"
        ? { ...session, fromMyDesk: [...session.fromMyDesk, add.paste] }
        : {
            ...session,
            cards: [...session.cards, add.event],
            tutorGuessedWrong: add.guessedWrong
              ? withRef(session.tutorGuessedWrong, {
                  round: add.event.round,
                  card: add.event.card,
                })
              : session.tutorGuessedWrong,
          }
  return {
    ...log,
    sessions:
      found === undefined
        ? [...log.sessions, next]
        : log.sessions.map((each) => (each === found ? next : each)),
  }
}

/** A session as home holds it: the log's, with the log's schema beside it. */
function sessionOf(value: unknown): Session | null {
  if (!isRecord(value)) return null
  const { schema, ...session } = value
  const read = RoundLogSchema.safeParse({ schema, sessions: [session] })
  return read.success ? (read.data.sessions[0] ?? null) : null
}

/**
 * Whether `held`, a session as home gives it, is an earlier version of
 * `ours`: the same, with less added. Only a longer one can take its place.
 */
export function isEarlier(held: unknown, ours: unknown): boolean {
  const [was, now] = [sessionOf(held), sessionOf(ours)]
  if (was === null || now === null) return false
  if (was.id !== now.id || was.startedAt !== now.startedAt) return false
  const lists = ["cards", "pinned", "fromMyDesk", "tutorGuessedWrong"] as const
  return (
    canonicalJson(was) !== canonicalJson(now) &&
    lists.every(
      (list) =>
        canonicalJson(was[list]) ===
        canonicalJson(now[list].slice(0, was[list].length))
    )
  )
}

const sizeOf = (session: Session): number =>
  session.cards.length + session.pinned.length + session.fromMyDesk.length

/**
 * `log` with each session of `held` it lacks, and home's fuller one where it
 * holds an earlier read of it, in the order they started; one this build
 * can't read is passed over. The same `log` when nothing moved.
 */
export function withHome(
  log: RoundLog,
  held: ReadonlyArray<unknown>
): RoundLog {
  const sessions = new Map(log.sessions.map((each) => [each.id, each]))
  let moved = false
  for (const value of held) {
    const session = sessionOf(value)
    if (session === null) continue
    const has = sessions.get(session.id)
    if (has !== undefined && sizeOf(has) >= sizeOf(session)) continue
    sessions.set(session.id, session)
    moved = true
  }
  if (!moved) return log
  return {
    ...log,
    sessions: [...sessions.values()].sort(
      (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)
    ),
  }
}
