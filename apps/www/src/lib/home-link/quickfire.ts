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
import { inSteps, weekAround } from "@some-ui/core-utils"

import { useMinuteClock } from "@/lib/clock"
import { phoneQuickfireStore } from "@/lib/quickfire"
import type { SetsLook } from "@/lib/quickfire/home"
import { exchangeSets, sendPicks } from "@/lib/quickfire/home"
import { pickId } from "@/lib/quickfire/store"
import type { NoCards } from "@/lib/quickfire/words"
import { QUICKFIRE_WORDS } from "@/lib/quickfire/words"

import { useHomeLink, usePairing } from "./index"
import type { KeptRun } from "./kept-model"
import { untakenTold } from "./keyed-send"
import type { Lane, LaneCounts } from "./lanes"
import { nudgeLane, useLaneRun } from "./lanes"
import type { HomeLinkState, Pairing } from "./model"
import { pairingIn } from "./model"
import { quickfireAtHome } from "./quickfire-copy"

/** The picks each pairing's home refused as it was last asked: kept, and offered it again. */
const refusedBefore = new Map<string, Set<string>>()

function refusedBy(pairing: string): Set<string> {
  const refused = refusedBefore.get(pairing) ?? new Set<string>()
  refusedBefore.set(pairing, refused)
  return refused
}

/** What home's last answer about a week's sets came to, by the pairing it was asked under. */
const looks = new Map<
  string,
  { readonly week: string; readonly look: SetsLook; readonly at: number }
>()

const untaken = untakenTold("Quickfire: a pick for home", {
  unkept: "Home keeps no Quickfire picks yet, so they wait on this phone.",
  refused: "Home refused a Quickfire pick, so it stays on this phone.",
})

/** Of the picks on this phone, how many wait for the home of `pairing`, and how many it didn't take. */
export function quickfireCounts(pairing: Pairing): {
  readonly refused: number
  readonly waiting: number
  /** When each that waits was picked. */
  readonly since: ReadonlyArray<string>
} {
  const picks = phoneQuickfireStore().picks()
  const by =
    pairing.kind === "paired" ? refusedBy(pairing.id) : new Set<string>()
  const waits = picks.filter((pick) => !by.has(pickId(pick)))
  return {
    refused: picks.length - waits.length,
    waiting: waits.length,
    since: waits.map(({ at }) => at),
  }
}

export const quickfireLane: Lane = {
  id: "quickfire",
  // Its picks go after its sets are read, a few at most.
  urgency: () => "brings",
  exchange: (send, { pairing, stands }) => {
    const refused = refusedBy(pairing)
    const store = phoneQuickfireStore()
    const asked = Date.now()
    const week = weekAround(new Date(asked)).id
    // Neither needs the other: a pick is on a set home gave before.
    return inSteps([
      (): Promise<HomeExchanged> =>
        exchangeSets(store, send, asked, pairing, (look) => {
          looks.set(pairing, { week, look, at: Date.now() })
        }),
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
  whole: () => phoneQuickfireStore().revision(),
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

/** Why no set is open now, of this week's `week`, from the link's state and the lane's last end. */
function whyNoCards(
  { link }: HomeLinkState,
  last: KeptRun | null,
  week: string
): NoCards {
  if (link.kind === "unpaired") return { kind: "unpaired" }
  if (link.kind !== "paired") return { kind: "unasked" }
  if (link.standing.kind === "forgotten") return { kind: "forgotten" }
  const look = looks.get(link.id)
  // A set held and not open is of no use to say: its week is over.
  if (look?.week === week && look.look !== "held")
    return { kind: "answered", look: look.look, at: look.at }
  return { kind: last?.kind === "unreachable" ? "unreached" : "unasked" }
}

/**
 * Why no set is open on this phone, for a screen that would show one; null
 * while one is (`isEmpty` false). Such a screen asks home as it opens, as its
 * last set closes, as the week turns and as the phone is paired anew, since
 * the lane has no moment of its own then (LA15).
 */
export function useNoCards(isEmpty: boolean): string | null {
  const now = useMinuteClock()
  const week = weekAround(now).id
  const state = useHomeLink()
  const { last } = useLaneRun(quickfireLane)
  const pairing = pairingIn(state)
  const under = pairing.kind === "paired" ? pairing.id : null
  useEffect(() => {
    if (isEmpty && under !== null) nudgeLane(quickfireLane)
  }, [isEmpty, week, under])
  return isEmpty
    ? QUICKFIRE_WORDS.none(whyNoCards(state, last, week), now)
    : null
}
