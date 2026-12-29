/**
 * Runs Quickfire on the phone (QF2, paulgsc/some-ui#4471): the sets open now,
 * the picks made and the copy for a chat. The spoken reason is the take
 * pattern's (`./index`).
 *
 * **The phone never says whether a pick was right.** Nothing here could: a set
 * holds no answer, and a pick is kept as made, said back only as the letter
 * picked. Picking another choice adds a pick, and the last one stands. A pick
 * is taken only while its set's week runs, by the clock as it is made.
 */
import type { CopySignal, CopyState } from "@some-ui/core-utils"
import {
  createListeners,
  runCopy,
  settleCopy,
  startCopy,
} from "@some-ui/core-utils"
import type { QuickfireSet } from "@some-ui/interview-week"
import { copyForChat, reasonRef } from "@some-ui/interview-week"

import type { KeptPick, QuickfireStore } from "./store"
import { pickId } from "./store"

/** What home says was picked, by any phone, as this one last heard it. */
export type PicksAtHome = {
  readonly held: () => ReadonlyArray<KeptPick>
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home now and as the app comes back to the front, until the returned stop. */
  readonly watch: () => () => void
  /** Asks home now, for the sets open now; never rejects. */
  readonly refresh: () => Promise<void>
}

export type QuickfirePorts = {
  readonly store: QuickfireStore
  readonly home: PicksAtHome
  /** Home's words for a take, by its id; null while it has none to give. Never rejects. */
  readonly hear: (take: string) => Promise<string | null>
  /** Puts text on the clipboard; rejects when it is refused. */
  readonly write: (text: string) => Promise<void>
  /** Milliseconds since the epoch. */
  readonly now: () => number
}

export type QuickfireSnapshot = {
  /** The sets open now, in the order they came. */
  readonly sets: ReadonlyArray<QuickfireSet>
  readonly picks: ReadonlyArray<KeptPick>
  /** The copy last asked for; `what` is its card's ref (`reasonRef`), or null before any. */
  readonly copy: CopyState<string | null>
  /** The last pick couldn't be kept on this phone. */
  readonly notKept: boolean
  /** What home heard in the reasons asked about, by take. */
  readonly heard: ReadonlyMap<string, string>
}

export type Quickfire = {
  readonly getSnapshot: () => QuickfireSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly pick: (set: string, card: string, choice: string) => void
  /**
   * Copies the card as picked, with `reason` only when it was said for the
   * pick that stands and home has heard it.
   */
  readonly copy: (set: string, card: string, reason?: Reason) => void
  /** Lets go of the last copy: read, or its card left. One under way lands as stale. */
  readonly closeCopy: () => void
  /** Closes the word that a pick wasn't kept; the next one lost says it again. */
  readonly closeNotKept: () => void
  /** Reads again what this phone holds and which weeks run: a set that came, a week that ended. */
  readonly refresh: () => void
  /** Follows what this phone and home hold, until the returned stop. */
  readonly watch: () => () => void
  /** Asks home what it heard in `take`, unless it is known or being asked. */
  readonly hear: (take: string) => void
}

/**
 * The sets whose week holds `at`. A drill on recorded decisions isn't offered
 * here: how it is picked and told is IW13's (#3181).
 */
export const openSets = (
  sets: ReadonlyArray<QuickfireSet>,
  at: number
): ReadonlyArray<QuickfireSet> =>
  sets.filter(
    ({ topic, opens, due }) =>
      topic !== "decisions" && Date.parse(opens) <= at && at <= Date.parse(due)
  )

/** The letter picked on a card: the last one made; null for none. */
export const pickedOf = (
  picks: ReadonlyArray<KeptPick>,
  set: string,
  card: string
): string | null =>
  picks.filter((pick) => pick.set === set && pick.card === card).at(-1)
    ?.choice ?? null

/** When a pick was made by this phone's own clock, which times a reason too. */
const madeAt = ({ made, at }: KeptPick): number => Date.parse(made ?? at)

/** The letter that stood on a card at `at`, an ISO time: what a reason said then was said for. */
export const pickedAt = (
  picks: ReadonlyArray<KeptPick>,
  set: string,
  card: string,
  at: string
): string | null =>
  pickedOf(
    picks.filter((pick) => madeAt(pick) <= Date.parse(at)),
    set,
    card
  )

/** A reason said for a card. */
type Reason = {
  readonly take: string
  /** When it was recorded, as an ISO time. */
  readonly at: string
}

/** Whether a reason said at `at` was said after the pick that stands was made, so it speaks for it. */
const isForPick = (
  picks: ReadonlyArray<KeptPick>,
  set: string,
  card: string,
  at: string
): boolean => {
  const last = picks
    .filter((pick) => pick.set === set && pick.card === card)
    .at(-1)
  return last !== undefined && madeAt(last) <= Date.parse(at)
}

/** The pick that stands on the card `ref` names (`reasonRef`), by its name; null for none. */
const standingOn = (
  picks: ReadonlyArray<KeptPick>,
  ref: string
): string | null => {
  const last = picks
    .filter(({ set, card }) => reasonRef(set, card) === ref)
    .at(-1)
  return last === undefined ? null : pickId(last)
}

/** Every pick known, this phone's and home's, each once, in the order made. */
function allPicks(
  own: ReadonlyArray<KeptPick>,
  home: ReadonlyArray<KeptPick>
): ReadonlyArray<KeptPick> {
  const picks = new Map([...home, ...own].map((pick) => [pickId(pick), pick]))
  return [...picks.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

export function createQuickfire({
  store,
  home,
  hear,
  write,
  now,
}: QuickfirePorts): Quickfire {
  const listeners = createListeners()
  const held = (): Pick<QuickfireSnapshot, "sets" | "picks"> => ({
    sets: openSets(store.sets(), now()),
    picks: allPicks(store.picks(), home.held()),
  })
  const asking = new Set<string>()
  let snapshot: QuickfireSnapshot = {
    ...held(),
    copy: { kind: "idle", seq: 0, what: null },
    notKept: false,
    heard: new Map(),
  }
  const set = (next: Partial<QuickfireSnapshot>): void => {
    snapshot = { ...snapshot, ...next }
    listeners.notify()
  }
  const cardOf = (
    id: string,
    card: string
  ): QuickfireSet["cards"][number] | undefined =>
    openSets(store.sets(), now())
      .find((each) => each.id === id)
      ?.cards.find((each) => each.id === card)
  /** `copy` let go, numbered on, so an answer still to come is stale. */
  const noCopy = (): QuickfireSnapshot["copy"] => ({
    kind: "idle",
    seq: snapshot.copy.seq + 1,
    what: null,
  })
  /** What is held now; a copy of a card whose pick has changed since names the pick before, so it goes. */
  const look = (): Pick<QuickfireSnapshot, "sets" | "picks" | "copy"> => {
    const next = held()
    const { what } = snapshot.copy
    const isSame =
      what === null ||
      standingOn(next.picks, what) === standingOn(snapshot.picks, what)
    return { ...next, copy: isSame ? snapshot.copy : noCopy() }
  }
  const settle = (signal: CopySignal): void => {
    const copy = settleCopy(snapshot.copy, signal)
    if (copy !== snapshot.copy) set({ copy })
  }
  const refresh = (): void => {
    const next = look()
    const shown = new Set(snapshot.sets.map(({ id }) => id))
    // With no set left to pick in, there is nothing to pick again.
    set({ ...next, notKept: snapshot.notKept && next.sets.length > 0 })
    // One that came since may have been picked on another phone.
    if (next.sets.some(({ id }) => !shown.has(id))) void home.refresh()
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: listeners.add,
    pick: (id, card, choice): void => {
      const offered = cardOf(id, card)?.choices.some(
        (each) => each.id === choice
      )
      if (offered !== true) {
        // Its week may have ended since the page last looked.
        set({ ...look(), notKept: false })
        return
      }
      if (pickedOf(snapshot.picks, id, card) === choice) {
        if (snapshot.notKept) set({ notKept: false })
        return
      }
      // After every pick known on the card, so this one stands though another
      // phone's clock runs ahead of this one's.
      const last = held()
        .picks.filter((each) => each.set === id && each.card === card)
        .at(-1)
      const made = now()
      const at = Math.max(
        made,
        last === undefined ? 0 : Date.parse(last.at) + 1
      )
      const kept = store.pick({
        set: id,
        card,
        choice,
        at: new Date(at).toISOString(),
        ...(at === made ? {} : { made: new Date(made).toISOString() }),
      })
      set({ ...look(), notKept: !kept })
    },
    copy: (id, card, reason): void => {
      const asked = cardOf(id, card)
      if (asked === undefined) return
      const copy = startCopy(snapshot.copy, reasonRef(id, card))
      set({ copy })
      const picked = pickedOf(snapshot.picks, id, card)
      runCopy(
        write,
        copy.seq,
        copyForChat({
          card: asked,
          picked,
          said:
            reason !== undefined &&
            isForPick(snapshot.picks, id, card, reason.at)
              ? (snapshot.heard.get(reason.take) ?? null)
              : null,
        }),
        settle
      )
    },
    closeCopy: () => set({ copy: noCopy() }),
    closeNotKept: () => set({ notKept: false }),
    refresh,
    watch: (): (() => void) => {
      const stops = [
        store.subscribe(refresh),
        home.subscribe(refresh),
        home.watch(),
      ]
      return (): void => {
        for (const stop of stops) stop()
      }
    },
    hear: (take): void => {
      if (snapshot.heard.has(take) || asking.has(take)) return
      asking.add(take)
      void hear(take).then((words) => {
        asking.delete(take)
        if (words !== null)
          set({ heard: new Map([...snapshot.heard, [take, words]]) })
      })
    },
  }
}
