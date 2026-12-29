/**
 * How older study sessions leave this phone on their own (HS8, #4363; the
 * owner, C2922: "if something is home, then it's not kept on the phone").
 * The phone keeps the newest `KEPT_HERE` finished as rows of its own, every
 * unfinished one, and every one home doesn't hold. The rest leave as home's
 * list is read for the study screens: no request of their own.
 *
 * SOL1 (promise, #4363):
 * - Claim: a study session leaves this phone on its own only on home's list,
 *   asked for within the last `FRESH_MS` under the pairing the phone holds
 *   then, that has it with all it carries (`sameRecord`), and no other
 *   finished copy of it that differs, as this phone had sent it before the
 *   list was asked for and still has it; once the phone's copy of home's is
 *   stored with it, or with as many as it has room for; noted as left in the
 *   very write that removes it, while that pairing still stands; and never one
 *   home was sent, or sent a change of, within the last `SETTLED_MS`, nor one
 *   unfinished, finished or started today, among the newest `KEPT_HERE` as
 *   that list came, whose page the app still holds, or whose last save failed.
 *   It then shows, and is exported, as while it was here, or is said to be
 *   missing; and what is noted of it, before it left or since, is named by
 *   home's id for it too.
 * - Family: what home's list has of it (all of it, another finish, another
 *   wording, two of it that differ, none), and since when × when it was sent,
 *   changed, or let go against the list (before it was asked for, while it was
 *   on its way, after) × the pairing, its page and its save as the list comes
 *   and as its row goes (the same, another, none; closed, open; whole,
 *   failed), and how long between × the pairing after (the same home anew,
 *   another, another and back) × room in the page's storage × the app closed
 *   between any two writes, with what that storage last took kept or put back
 *   (KS1) × which phone made it, two finishing one session among them × its id
 *   at home (its own, another).
 * - Proof: `__tests__/leave.test.ts`; in random orders over two phones and
 *   two homes `__tests__/leave-random.test.ts`; the app's own wiring
 *   `__tests__/leave-wiring.test.ts`; the record of what left
 *   `device-backend/__tests__/sessions-left.test.ts`; what is noted of it
 *   `home-link/__tests__/session-notes-shown.test.tsx`.
 * - Tolerance: only a line of it is kept (C2940), so a home put back from a
 *   backup older than it has lost it, and the phone can't send it again:
 *   home's own second copy, made hourly, has had a day to take it. The day is
 *   by home's clock against this phone's. One deleted on home, or changed
 *   there, in the `FRESH_MS` between its list and the row's going is gone
 *   here, as one deleted a moment later is. What changes on the phone as the
 *   write is being committed is not asked again. Another phone set up from the
 *   same backup that writes its own finish, or its own change, of it over this
 *   one's on home (SCF1) after that day is not put right, as SCF2 does while
 *   the row is here. The newest `KEPT_HERE` as that list came are still here
 *   whole, but for any let go by hand. One opened in the instant it leaves is
 *   read from home. Where home comes by a copy of it that differs after it
 *   left, from another phone of the same backup, or is another home that has
 *   an older one, the last that home lists shows. Signed out, paired with
 *   another home, or with a copy that lost them or had no room, the older ones
 *   don't show, and the list and the export say so. Of one a home no longer
 *   lists, deleted or lost there, or set back to unfinished, or finished again
 *   there, which shows as another's, nothing is said: the phone can't tell
 *   which (C2841). One deleted on home while the phone is paired anew goes on
 *   being said to be missing where the home names no account or has another
 *   address since. One whose "Let it go" was asked for and cut short in a
 *   build before #4506, and which then left on its own with the app closed before that was forgotten,
 *   stays off the screens and the export, as was asked. The phone remembers
 *   the newest 5,000 that left: one made before them shows as another phone's.
 */
import type { KeyedStorage } from "@some-ui/core-utils"

import type { Leaving } from "@/lib/device-backend/sessions-left"
import type { AsIs, Held } from "@/lib/home-link/home-copy"
import { homeIdsOf, readReceipt } from "@/lib/tenant/copy-receipt"
import { sameRecord } from "@/lib/tenant/sessions-copy"
import { isSessionRecord } from "@/lib/tenant/sessions-repository"
import type { SessionRecord } from "@/lib/tenant/types"

import { asIs, isFinished, keyOf, ownKey } from "./keys"
import { forgetLetGo, instant, oneRemoval } from "./let-go"

/** How many finished ones stay as the phone's own, the newest finished (C2940). */
export const KEPT_HERE = 20

/**
 * How long home has had a session, as it stands, before it leaves: its second
 * copy, on another disk, is made each hour, and what goes wrong soon after a
 * write (home losing its last ones, another phone's write of the same session
 * landing late) mostly shows by then.
 */
const SETTLED_MS = 24 * 60 * 60 * 1000

/**
 * How old home's word may be as a row goes on it: a phone put to sleep between
 * the two, or a removal before it that takes long, leaves it to the next read.
 */
const FRESH_MS = 2 * 60 * 1000

/**
 * How many leave on one read, the oldest first: each is two calls out of the
 * page, with every other write waiting behind them. Years of them go over a
 * few reads.
 */
const LEAVE_AT_ONCE = 100

export type LeavePorts = {
  readonly now: () => number
  /** Whether the phone still has the pairing home answered `under` (LOA1). */
  readonly stands: (under: string) => boolean
  readonly own: () => Promise<ReadonlyArray<SessionRecord>>
  readonly storage: () => KeyedStorage | null
  /** Whether it may leave on its own now: its page not held, no failed save, not today's. */
  readonly mayLeave: (session: SessionRecord) => boolean
  /**
   * Removes each that is unchanged since and that `may` still go, asked in the
   * very write, noted with it as left for the home of `under`; the ids that went.
   */
  readonly leave: (
    leaving: ReadonlyArray<Leaving>,
    under: string,
    may: (id: string) => boolean
  ) => Promise<ReadonlyArray<string>>
  /** Forgets this phone's copies of them, naming what is noted around each by when it was made. */
  readonly forget: (left: ReadonlyArray<SessionRecord>) => void
}

export type Leaver = {
  /** Told as home's list is about to be asked for. */
  readonly asking: () => void
  /**
   * Which leave on `answer`, by key: those the copy takes in. The copy
   * (`home-link/home-copy`, `leaves`) sees to it that the answer is this
   * pairing's still, and stored, before `gone`.
   */
  readonly which: (
    answer: ReadonlyArray<Held>,
    heldAsIs: AsIs
  ) => Promise<ReadonlySet<string>>
  /** Removes them, once the copy that has them is stored. */
  readonly gone: (under: string) => Promise<void>
}

/** Of finished `own`, those past the newest `kept`. */
const older = (
  own: ReadonlyArray<SessionRecord>,
  kept: number
): ReadonlyArray<SessionRecord> =>
  own
    .filter((session) => session.status === "completed")
    .sort(
      (a, b) =>
        Number(instant(b.completedAt)) - Number(instant(a.completedAt)) ||
        Number(instant(b.createdAt)) - Number(instant(a.createdAt))
    )
    .slice(kept)

export function createLeaver(ports: LeavePorts, kept = KEPT_HERE): Leaver {
  let leaving: ReadonlyArray<{ session: SessionRecord; homeId: string }> = []
  let askedAt = 0
  return {
    asking: (): void => {
      askedAt = ports.now()
    },
    which: async (answer, heldAsIs): Promise<ReadonlySet<string>> => {
      leaving = []
      const storage = ports.storage()
      if (storage === null) return new Set()
      let own: ReadonlyArray<SessionRecord>
      try {
        own = await ports.own()
      } catch {
        // Ignored: the screen's own read of the same store says it failed.
        return new Set()
      }
      const receipt = readReceipt(storage)
      const atHome = new Map(
        answer.flatMap((record): Array<[string, SessionRecord]> =>
          isSessionRecord(record) ? [[record.id, record]] : []
        )
      )
      // The copy keeps one of each finish, home's last, whichever id it has.
      const finishes = new Map<string, Array<Held>>()
      for (const record of answer.filter(isFinished))
        finishes.set(keyOf(record), [
          ...(finishes.get(keyOf(record)) ?? []),
          record,
        ])
      const isAllOfIt = (session: SessionRecord): boolean =>
        (finishes.get(ownKey(session)) ?? []).every(
          (there) => isSessionRecord(there) && sameRecord(session, there)
        )
      leaving = older(own, kept).flatMap((session): typeof leaving => {
        if (heldAsIs[ownKey(session)] !== asIs(session)) return []
        if (!ports.mayLeave(session) || !isAllOfIt(session)) return []
        const homeId = [session.id, ...homeIdsOf(receipt, session.id)].find(
          (id) => {
            const there = atHome.get(id)
            return (
              there !== undefined &&
              sameRecord(session, there) &&
              // Home dates each write by its own clock.
              ports.now() - Date.parse(there.updatedAt) >= SETTLED_MS
            )
          }
        )
        return homeId === undefined ? [] : [{ session, homeId }]
      })
      leaving = leaving.slice(-LEAVE_AT_ONCE)
      return new Set(leaving.map(({ session }) => ownKey(session)))
    },
    gone: (under): Promise<void> => {
      const going = leaving
      leaving = []
      return going.length === 0
        ? Promise.resolve()
        : oneRemoval(() => remove(going, under, askedAt))
    },
  }

  async function remove(
    going: typeof leaving,
    under: string,
    asked: number
  ): Promise<void> {
    const byId = new Map(going.map(({ session }) => [session.id, session]))
    // Asked as each row goes: while it waited its turn the phone can have been
    // signed out or paired anew, home's word have grown old, or the session's
    // page have been opened.
    const may = (id: string): boolean => {
      const session = byId.get(id)
      return (
        session !== undefined &&
        ports.stands(under) &&
        Math.abs(ports.now() - asked) <= FRESH_MS &&
        ports.mayLeave(session)
      )
    }
    let left: ReadonlySet<string>
    try {
      left = new Set(
        await ports.leave(
          going.map(({ session, homeId }) => ({
            id: session.id,
            homeId,
            createdAt: session.createdAt,
            completedAt: session.completedAt ?? null,
            updatedAt: session.updatedAt,
          })),
          under,
          may
        )
      )
    } catch {
      // Ignored: they are here still, and shown so; the next read tries again.
      return
    }
    const gone = going.flatMap(({ session }) =>
      left.has(session.id) ? [session] : []
    )
    // Here until now, so none was let go: a note of one is of a let go an
    // older build was closed on before the row went.
    forgetLetGo(ports.storage(), gone)
    ports.forget(gone)
  }
}
