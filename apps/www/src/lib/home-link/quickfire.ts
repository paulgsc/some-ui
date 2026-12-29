/**
 * Quickfire's lane (QF2, #4471; LA15): this week's sets come from home, then
 * the picks this phone holds go to it (`lib/quickfire/home`), through the one
 * wiring (`./lanes`). A pick leaves this phone on home's answer that it holds
 * it, into the phone's copy of home's (`./quickfire-copy`). The reasons said
 * go by the voice lane (`./voice`). The lane has no wing mark: Settings'
 * readout says where the picks are kept.
 */
import { useEffect, useSyncExternalStore } from "react"
import type { HomeExchanged } from "@some-ui/core-utils"
import { inSteps } from "@some-ui/core-utils"

import { phoneQuickfireStore } from "@/lib/quickfire"
import { exchangeSets, sendPicks } from "@/lib/quickfire/home"
import { pickId } from "@/lib/quickfire/store"
import { QUICKFIRE_WORDS } from "@/lib/quickfire/words"

import { usePairing } from "./index"
import { untakenTold } from "./keyed-send"
import type { Lane, LaneCounts } from "./lanes"
import { nudgeLane, useLaneRun } from "./lanes"
import type { Pairing } from "./model"
import { quickfireAtHome } from "./quickfire-copy"

/** The picks each pairing's home refused as it was last asked: kept, and offered it again. */
const refusedBefore = new Map<string, Set<string>>()

function refusedBy(pairing: string): Set<string> {
  const refused = refusedBefore.get(pairing) ?? new Set<string>()
  refusedBefore.set(pairing, refused)
  return refused
}

const untaken = untakenTold("Quickfire: a pick for home", {
  unkept: "Home keeps no Quickfire picks yet, so they wait on this phone.",
  refused: "Home refused a Quickfire pick, so it stays on this phone.",
})

/** Of the picks on this phone, how many wait for the home of `pairing`, and how many it didn't take. */
export function quickfireCounts(pairing: Pairing): {
  readonly refused: number
  readonly waiting: number
} {
  const picks = phoneQuickfireStore().picks()
  const by =
    pairing.kind === "paired" ? refusedBy(pairing.id) : new Set<string>()
  const refused = picks.filter((pick) => by.has(pickId(pick))).length
  return { refused, waiting: picks.length - refused }
}

export const quickfireLane: Lane = {
  id: "quickfire",
  exchange: (send, { pairing, stands }) => {
    const refused = refusedBy(pairing)
    const store = phoneQuickfireStore()
    // Neither needs the other: a pick is on a set home gave before.
    return inSteps([
      (): Promise<HomeExchanged> =>
        exchangeSets(store, send, Date.now(), pairing),
      (): Promise<HomeExchanged> =>
        sendPicks(
          {
            store,
            home: quickfireAtHome.held,
            now: () => Date.now(),
            stands,
            holds: quickfireAtHome.adopt,
            untaken: (pick, status) => {
              if (status !== 404) refused.add(pickId(pick))
              untaken(pickId(pick), status)
            },
          },
          send
        ),
    ])
  },
  revision: () => phoneQuickfireStore().revision(),
  subscribe: (listener) => phoneQuickfireStore().subscribe(listener),
  useCounts: (): LaneCounts => {
    const store = phoneQuickfireStore()
    useSyncExternalStore(store.subscribe, () => store.picks().length)
    const held = useSyncExternalStore(
      quickfireAtHome.subscribe,
      quickfireAtHome.kept
    )
    // Read again whenever a run ends, which is when home's answers land.
    const { refused, waiting } = quickfireCounts(usePairing())
    return {
      held: { quickfirePicks: held },
      refused: { quickfirePicks: refused },
      waiting,
      hidden: 0,
      pulled: true,
    }
  },
}

/**
 * Why no set is open on this phone, for a screen that would show one; null
 * while one is (`isEmpty` false). A screen that opens with none, or whose
 * last one closes, asks home, since the lane has no moment of its own then.
 */
export function useNoCards(isEmpty: boolean): string | null {
  const pairing = usePairing().kind
  const { last } = useLaneRun(quickfireLane)
  useEffect(() => {
    if (isEmpty) nudgeLane(quickfireLane)
  }, [isEmpty])
  return isEmpty ? QUICKFIRE_WORDS.none(pairing, last) : null
}
