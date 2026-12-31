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
import type { QuickfirePick, QuickfireSet } from "@some-ui/interview-week"
import { copyForChat, reasonRef, roundOf } from "@some-ui/interview-week"
import type { HeardAnswer } from "@some-ui/voice-capture"

import type { PickOnCard } from "./reasons"
import type { CameAnswer } from "./reflection"
import { isSettled } from "./reflection"
import type { QuickfireStore, SaidFor } from "./store"
import { pickId } from "./store"

/** What home says was picked, by any phone, as this one last heard it. */
export type PicksAtHome = {
  readonly held: () => ReadonlyArray<QuickfirePick>
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home now and as the app comes back to the front, until the returned stop. */
  readonly watch: () => () => void
  /** Asks home now, for what `setsAsked` says and the set on screen; never rejects. */
  readonly refresh: () => Promise<void>
  /** The set on screen, which every read asks for while it is; null for none. */
  readonly onScreen: (set: string | null) => void
}

export type QuickfirePorts = {
  readonly store: QuickfireStore
  readonly home: PicksAtHome
  /** What home says of a take's words, by its id. Never rejects. */
  readonly hear: (take: string) => Promise<HeardAnswer>
  /** What home says came of a reflection, by its id. Never rejects. */
  readonly came: (take: string) => Promise<CameAnswer>
  /** Puts text on the clipboard; rejects when it is refused. */
  readonly write: (text: string) => Promise<void>
  /** Milliseconds since the epoch. */
  readonly now: () => number
}

export type QuickfireSnapshot = {
  /** The sets open now, in the order they came. */
  readonly sets: ReadonlyArray<QuickfireSet>
  readonly picks: ReadonlyArray<QuickfirePick>
  /** The copy last asked for; `what` is its card's ref (`reasonRef`), or null before any. */
  readonly copy: CopyState<string | null>
  /** The last pick couldn't be kept on this phone. */
  readonly notKept: boolean
  /** Which pick each reason was said for. */
  readonly said: ReadonlyArray<SaidFor>
  /** What home last said of each reason asked about, by take. */
  readonly heard: ReadonlyMap<string, HeardAnswer>
  /** What came of the reflections asked about, by take. */
  readonly came: ReadonlyMap<string, CameAnswer>
}

export type Quickfire = {
  readonly getSnapshot: () => QuickfireSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly pick: (set: string, card: string, choice: string) => void
  /**
   * Copies the card as picked, with the reason `take` only when it was said
   * for the pick that stands and home has heard it.
   */
  readonly copy: (set: string, card: string, take?: string) => void
  /** Lets go of the last copy: read, or its card left. One under way lands as stale. */
  readonly closeCopy: () => void
  /** Closes the word that a pick wasn't kept; the next one lost says it again. */
  readonly closeNotKept: () => void
  /** Reads again what this phone holds and which weeks run: a set that came, a week that ended. */
  readonly refresh: () => void
  /**
   * The set on screen, or null as it is left. One the next read would pass
   * over, answered and not its topic's newest, is asked for as it opens:
   * another phone may have changed a pick.
   */
  readonly opened: (set: string | null) => void
  /** Follows what this phone and home hold, until the returned stop. */
  readonly watch: () => () => void
  /** Asks home what it heard in `take`, unless it has given words or is being asked. */
  readonly hear: (take: string) => void
  /**
   * Asks home what came of the reflection `take`, unless it is answered or
   * being asked. One home lists as waiting is asked for again within the hour,
   * no sooner: the night's run answers it.
   */
  readonly askCame: (take: string) => void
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

/** The pick that stands on the card `ref` names (`reasonRef`), the last one made; null for none. */
export const pickOn = (
  picks: ReadonlyArray<QuickfirePick>,
  ref: string
): PickOnCard | null => {
  const last = picks
    .filter(({ set, card }) => reasonRef(set, card) === ref)
    .at(-1)
  return last === undefined ? null : { pick: pickId(last), choice: last.choice }
}

/** The letter picked on a card: the last one made; null for none. */
export const pickedOf = (
  picks: ReadonlyArray<QuickfirePick>,
  set: string,
  card: string
): string | null => pickOn(picks, reasonRef(set, card))?.choice ?? null

/** Whether every card of `set` has a pick: a round answered, whatever was said (#4696). */
export const isAnswered = (
  set: QuickfireSet,
  picks: ReadonlyArray<QuickfirePick>
): boolean => set.cards.every(({ id }) => pickedOf(picks, set.id, id) !== null)

/**
 * The open sets whose picks to ask home for: each not answered as far as this
 * phone knows, and each topic's newest. A week can hold 28, and every ask
 * takes a turn on the one pace to home, so an older one answered is asked for
 * as it is opened.
 */
export const setsToAsk = (
  open: ReadonlyArray<QuickfireSet>,
  picks: ReadonlyArray<QuickfirePick>
): ReadonlyArray<QuickfireSet> =>
  open.filter(
    (set) =>
      !isAnswered(set, picks) ||
      !open.some(
        (each) => each.topic === set.topic && roundOf(each) > roundOf(set)
      )
  )

/** The ids to ask home for at `now`, of what this phone keeps in `store` and the picks it knows home holds. */
export const setsAsked = (
  store: Pick<QuickfireStore, "sets" | "picks">,
  atHome: ReadonlyArray<QuickfirePick>,
  now: number
): ReadonlyArray<string> =>
  setsToAsk(openSets(store.sets(), now), [...atHome, ...store.picks()]).map(
    ({ id }) => id
  )

/** What a reason was said for, by its take; null when nothing tells. */
export const saidForOf = (
  { said }: Pick<QuickfireSnapshot, "said">,
  take: string
): SaidFor | null => said.find((each) => each.take === take) ?? null

/** Every pick known, this phone's and home's, each once, in the order made. */
function allPicks(
  own: ReadonlyArray<QuickfirePick>,
  home: ReadonlyArray<QuickfirePick>
): ReadonlyArray<QuickfirePick> {
  const picks = new Map([...home, ...own].map((pick) => [pickId(pick), pick]))
  return [...picks.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

/** The words home gave; null for none, silence too. */
const wordsOf = (answer: HeardAnswer | undefined): string | null =>
  answer?.kind === "heard" && answer.text.trim() !== "" ? answer.text : null

/** How long a reflection home lists as waiting goes unasked. */
const LOOK_AGAIN_MS = 3_600_000

/** Asks home about one take at a time, each answer put beside the others. */
function askEach<Answer>({
  ask,
  held,
  isDone,
  stands,
  keep,
}: {
  readonly ask: (take: string) => Promise<Answer>
  readonly held: () => ReadonlyMap<string, Answer>
  /** Whether there is nothing to ask now. */
  readonly isDone: (answer: Answer | undefined, take: string) => boolean
  /** Whether an answer says what home knows, which one that doesn't never replaces. */
  readonly stands: (answer: Answer) => boolean
  readonly keep: (answers: ReadonlyMap<string, Answer>) => void
}): (take: string) => void {
  const asking = new Set<string>()
  return (take) => {
    if (isDone(held().get(take), take) || asking.has(take)) return
    asking.add(take)
    void ask(take).then((answer) => {
      asking.delete(take)
      const before = held().get(take)
      if (before !== undefined && stands(before) && !stands(answer)) return
      keep(new Map([...held(), [take, answer]]))
    })
  }
}

export function createQuickfire({
  store,
  home,
  hear,
  came,
  write,
  now,
}: QuickfirePorts): Quickfire {
  const listeners = createListeners()
  const lookedAt = new Map<string, number>()
  const held = (): Pick<QuickfireSnapshot, "sets" | "picks" | "said"> => ({
    sets: openSets(store.sets(), now()),
    picks: allPicks(store.picks(), home.held()),
    said: store.said(),
  })
  let snapshot: QuickfireSnapshot = {
    ...held(),
    copy: { kind: "idle", seq: 0, what: null },
    notKept: false,
    heard: new Map(),
    came: new Map(),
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
  const look = (): Pick<
    QuickfireSnapshot,
    "sets" | "picks" | "said" | "copy"
  > => {
    const next = held()
    const { what } = snapshot.copy
    const isSame =
      what === null ||
      pickOn(next.picks, what)?.pick === pickOn(snapshot.picks, what)?.pick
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
      const at = Math.max(
        now(),
        last === undefined ? 0 : Date.parse(last.at) + 1
      )
      const kept = store.pick({
        set: id,
        card,
        choice,
        at: new Date(at).toISOString(),
      })
      set({ ...look(), notKept: !kept })
    },
    copy: (id, card, take): void => {
      const asked = cardOf(id, card)
      if (asked === undefined) return
      const copy = startCopy(snapshot.copy, reasonRef(id, card))
      set({ copy })
      const standing = pickOn(snapshot.picks, reasonRef(id, card))
      const isForIt =
        take !== undefined &&
        standing !== null &&
        saidForOf(snapshot, take)?.pick === standing.pick
      runCopy(
        write,
        copy.seq,
        copyForChat({
          card: asked,
          picked: standing?.choice ?? null,
          said: isForIt ? wordsOf(snapshot.heard.get(take)) : null,
        }),
        settle
      )
    },
    closeCopy: () => set({ copy: noCopy() }),
    closeNotKept: () => set({ notKept: false }),
    refresh,
    opened: (id): void => {
      home.onScreen(id)
      if (id !== null && !setsAsked(store, home.held(), now()).includes(id))
        void home.refresh()
    },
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
    hear: askEach({
      ask: hear,
      held: () => snapshot.heard,
      isDone: (answer) => wordsOf(answer) !== null,
      // Silence is known, whatever keeps home from saying so again.
      stands: ({ kind }) => kind === "heard",
      keep: (heard) => set({ heard }),
    }),
    askCame: askEach({
      ask: async (take) => {
        const answer = await came(take)
        // Only what home said holds for the hour; and by a clock that may move.
        if (answer.kind === "listed") lookedAt.set(take, now())
        return answer
      },
      held: () => snapshot.came,
      isDone: (answer, take) =>
        isSettled(answer) ||
        (answer?.kind === "listed" &&
          Math.abs(now() - (lookedAt.get(take) ?? 0)) < LOOK_AGAIN_MS),
      stands: ({ kind }) => kind === "listed",
      keep: (answers) => set({ came: answers }),
    }),
  }
}
