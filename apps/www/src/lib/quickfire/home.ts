/**
 * Quickfire's exchange with home (QF2, paulgsc/some-ui#4471; home's half is
 * paulgsc/server#1807, `routes::quickfire_sets`), pure over a `HomeCall` and
 * what this phone keeps (`./store`).
 *
 * - **The sets** (`exchangeSets`): `GET /quickfire-sets`, then each set this
 *   phone lacks whose week runs now, by its own route, through `readSet`, the
 *   one door a set comes in by: one that says which choice is right is
 *   refused there. The first copy read of an id is the one kept.
 * - **The picks** (`sendPicks`): one `PUT` each, a card's in the order made, known by
 *   its card and its instant, so a second send is the same pick. One leaves
 *   this phone on home's answer that it holds it (LOA1).
 * - **A set's record** (`readRecord`): the pick that stands on each of its
 *   cards, whichever phone made it.
 *
 * Nothing here says whether a pick was right: home doesn't know.
 */
import type { HomeCall, HomeExchanged, ItemEnd } from "@some-ui/core-utils"
import {
  createTurns,
  eachInTurn,
  FORGOTTEN_HERE,
  PASSED,
  readAs,
  unexpectedAnswer,
  unexpectedOf,
  weekAround,
  WENT,
} from "@some-ui/core-utils"
import type { QuickfirePick, QuickfireSet } from "@some-ui/interview-week"
import {
  QuickfirePickSchema,
  readSet,
  reasonRef,
} from "@some-ui/interview-week"
import { z } from "zod"

import { broughtBack, movedOn } from "./moments"
import type { QuickfireStore } from "./store"
import { pickId } from "./store"

const SETS_PATH = "/quickfire-sets"

const setPath = (id: string): string => `${SETS_PATH}/${encodeURIComponent(id)}`

export const recordPath = (id: string): string => `${setPath(id)}/record`

export const pickPath = ({ set, card, at }: QuickfirePick): string =>
  `${setPath(set)}/picks/${encodeURIComponent(card)}/${encodeURIComponent(at)}`

const ListSchema = z.object({ sets: z.array(z.object({ id: z.string() })) })

const SetSchema = z.object({ id: z.string(), set: z.unknown() })

const RecordSchema = z.object({
  set: z.string(),
  cards: z.array(
    z.object({
      card: z.string(),
      picks: z.array(z.object({ choice: z.string(), at: z.string() })),
    })
  ),
})

/**
 * The pick that stands on each card of a set's record, the last made; null
 * for an answer this build can't read.
 */
export function readRecord(
  answer: unknown
): ReadonlyArray<QuickfirePick> | null {
  const read = RecordSchema.safeParse(answer)
  if (!read.success) return null
  const { set, cards } = read.data
  return cards.flatMap(({ card, picks }) =>
    // Home gives a card's picks in the order they were made.
    picks.slice(-1).flatMap(({ choice, at }) => {
      const pick = QuickfirePickSchema.safeParse({ set, card, choice, at })
      return pick.success ? [pick.data] : []
    })
  )
}

/** The set `body` gives, when it is `id`'s and one this build can read. */
function setOf(id: string, body: string): QuickfireSet | null {
  const from = readAs(SetSchema, body)
  const reading = from === null ? null : readSet(from.set)
  return reading?.ok === true && reading.set.id === id ? reading.set : null
}

/** Sets this build couldn't read, by the home that gave them: not asked for again until the app starts again. */
const unread = new Set<string>()

const setTurns = createTurns(Infinity)

/**
 * What home's answer came to for the week's sets, for a screen that has none:
 * it had none, this phone holds what it had, or why this phone doesn't.
 */
export type SetsLook =
  | "none"
  | "held"
  /** It has some, and they didn't get here. */
  | "notGot"
  | "unreadable"
  | "noRoom"
  | "failed"

/**
 * One exchange through `send`: this week's sets that this phone lacks come to
 * it. `looked` is told what home's answer came to, once it answered.
 */
export async function exchangeSets(
  store: Pick<QuickfireStore, "sets" | "hold">,
  send: HomeCall,
  now: number,
  pairing: string,
  looked: (look: SetsLook) => void
): Promise<HomeExchanged> {
  const list = await send("GET", SETS_PATH)
  if (list.status === 401) return { kind: "forgotten" }
  // A home from before Quickfire: nothing to read yet.
  if (list.status === 404) {
    looked("none")
    return { kind: "synced" }
  }
  if (list.status !== 200) {
    // Busy says nothing of the sets, and the link says it with home unasked.
    if (list.status !== 429) looked("failed")
    return unexpectedAnswer("Quickfire's sets", list.status)
  }
  const listed = readAs(ListSchema, list.body)
  if (listed === null) {
    looked("failed")
    return { kind: "failed", why: "Quickfire's sets: unreadable" }
  }
  const week = `${weekAround(new Date(now)).id}-`
  const held = new Set(store.sets().map(({ id }) => id))
  const open = listed.sets
    .map(({ id }) => id)
    .filter((id) => id.startsWith(week))
  const isUnread = (id: string): boolean => unread.has(`${pairing}/${id}`)
  const lacking = open.filter((id) => !held.has(id) && !isUnread(id))
  // Before they are asked for: a run can end with no answer to one.
  if (lacking.length > 0) looked("notGot")
  const full: Array<string> = []
  const ended = await eachInTurn(
    setTurns,
    lacking,
    (id) => id,
    async (id): Promise<ItemEnd> => {
      const answer = await send("GET", setPath(id))
      if (answer.status === 401) return FORGOTTEN_HERE
      if (answer.status === 404) return PASSED
      if (answer.status !== 200) {
        return unexpectedOf("a Quickfire set", answer.status)
      }
      const set = setOf(id, answer.body)
      if (set === null) {
        unread.add(`${pairing}/${id}`)
        return PASSED
      }
      if (!store.hold(set)) full.push(id)
      return WENT
    }
  )
  if (open.length === 0) looked("none")
  else if (full.length > 0) looked("noRoom")
  else if (ended.kind === "synced")
    looked(open.some((id) => isUnread(id)) ? "unreadable" : "held")
  return full.length > 0 && ended.kind === "synced"
    ? { kind: "failed", why: "fault" }
    : ended
}

const pickTurns = createTurns(Infinity)

export type PickPorts = {
  readonly store: Pick<QuickfireStore, "picks" | "letGo" | "moveTo">
  /** What this phone knows home holds. */
  readonly home: () => ReadonlyArray<QuickfirePick>
  /** Milliseconds since the epoch. */
  readonly now: () => number
  /** Whether the phone is still under the pairing this run goes under (LOA1). */
  readonly stands: () => boolean
  /** Told of a pick home holds, before it leaves this phone. */
  readonly holds: (pick: QuickfirePick) => void
  /** Told of a pick home refuses (`422`), or can't take for want of its set (`404`): it stays, and goes again. */
  readonly untaken: (pick: QuickfirePick, status: number) => void
}

/** Sends each pick home hasn't answered for, and lets go of those it holds. */
export function sendPicks(
  { store, home, now, stands, holds, untaken }: PickPorts,
  send: HomeCall
): Promise<HomeExchanged> {
  return eachInTurn(
    pickTurns,
    store.picks(),
    // By card: one that fails holds back the later ones on it, or it could be
    // moved past one home has already.
    ({ set, card }) => reasonRef(set, card),
    async (pick): Promise<ItemEnd> => {
      // Given a new moment since this run began: it goes on the next.
      const isHere = store
        .picks()
        .some(
          (each) => pickId(each) === pickId(pick) && each.choice === pick.choice
        )
      if (!isHere) return PASSED
      const answer = await send(
        "PUT",
        pickPath(pick),
        JSON.stringify({ choice: pick.choice })
      )
      if (answer.status === 200 || answer.status === 201) {
        if (stands()) {
          holds(pick)
          store.letGo(pickId(pick))
        }
        return WENT
      }
      if (answer.status === 401) return FORGOTTEN_HERE
      // The other phone picked something else on the card in the very same
      // millisecond, and home had it first: this one was made too, so it
      // goes just after, on the next run.
      if (answer.status === 409) {
        store.moveTo(movedOn(store.picks(), pick))
        return PASSED
      }
      if (answer.status === 422) {
        const moments = broughtBack(store.picks(), home(), pick, now())
        if (moments.size > 0) {
          store.moveTo(moments)
          return PASSED
        }
      }
      // On a 404 home doesn't hold its set, or keeps none yet: it waits.
      if (answer.status === 404 || answer.status === 422) {
        untaken(pick, answer.status)
        return PASSED
      }
      return unexpectedOf("a Quickfire pick", answer.status)
    }
  )
}
