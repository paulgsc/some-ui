/**
 * Home's copy of the picks made in Quickfire (QF2, #4471; `./kinds`'
 * `quickfirePicks`, over `./home-copy`): the pick that stands on each card
 * of the weeks open now, this phone's and another's, so a card picked on one
 * phone is picked on the other. Read a set at a time, those `setsToAsk` says
 * (`GET /quickfire-sets/:id/record`) as Quickfire opens and as
 * the app comes back to the front, and kept, so the picks stand away from
 * home. One this phone sent joins it as it leaves (`./quickfire`).
 */
import { onJson, openKept } from "@some-ui/core-utils"
import type { QuickfirePick } from "@some-ui/interview-week"
import { QuickfirePickSchema, reasonRef } from "@some-ui/interview-week"
import { z } from "zod"

import { phoneQuickfireStore } from "@/lib/quickfire"
import { readRecord } from "@/lib/quickfire/home"
import type { PicksAtHome } from "@/lib/quickfire/runtime"
import { openSets, setsToAsk } from "@/lib/quickfire/runtime"

import { COPIES } from "./copy-keys"
import { askHeard } from "./heard"
import type { CopySpec, Held } from "./home-copy"
import { homeCopy } from "./home-copy"
import { askQuickfireRecord } from "./logs-read"
import { phoneCopy } from "./phone-copy"

const ANSWER = z.unknown().transform((body, ctx): ReadonlyArray<Held> => {
  const picks = readRecord(body)
  if (picks === null) {
    ctx.addIssue({ code: "custom", message: "Not a set's record." })
    return z.NEVER
  }
  return picks.map(heldPick)
})

/** One record a card: a later pick on it takes the place of the one before. */
const heldPick = (pick: QuickfirePick): Held => ({
  ...pick,
  id: reasonRef(pick.set, pick.card),
})

const madeAt = ({ at }: Held): number =>
  typeof at === "string" ? Date.parse(at) || 0 : 0

const KeptSchema = QuickfirePickSchema.extend({ id: z.string() }).transform(
  ({ id: _id, ...pick }): QuickfirePick => pick
)

const HeldSchema = z.object({ held: z.array(z.unknown()) })
/** How many records a stored copy holds. */
const readHeldCount = onJson((value: unknown) => {
  const read = HeldSchema.safeParse(value)
  return read.success ? { value: read.data.held.length, whole: true } : null
})

export type QuickfireCopy = PicksAtHome & {
  /**
   * How many cards' picks are kept here as home's, whichever pairing they were
   * read under: with none now, home still has them.
   */
  readonly kept: () => number
  /** Takes in a pick home answered that it holds, as it leaves this phone. */
  readonly adopt: (pick: QuickfirePick) => void
}

/** The copy over `ports`: what the app uses, and what a test hands in. */
export function quickfireCopy({
  sets,
  ...ports
}: Pick<
  CopySpec<string, null>,
  "key" | "ask" | "storage" | "inFront" | "pairing" | "watchPairing"
> & {
  /** The sets to ask for, by id, given the picks this copy holds. */
  readonly sets: (held: ReadonlyArray<QuickfirePick>) => ReadonlyArray<string>
}): QuickfireCopy {
  /** The set opened last, asked for once more by the next read. */
  let opened: string | null = null
  const copy = homeCopy<string, null>({
    ...ports,
    pages: (): ReadonlyArray<string> => {
      const asked = [...(opened === null ? [] : [opened]), ...sets(held())]
      opened = null
      return [...new Set(asked)]
    },
    // One set's record says nothing of another's.
    apart: true,
    answer: ANSWER,
    through: () => null,
    readThrough: () => null,
    // One sent is let go of here only once it is in the copy.
    own: () => new Set(),
    takes: () => true,
    grows: (held, got) => madeAt(got) > madeAt(held),
    order: madeAt,
    maxBytes: COPIES.quickfirePicks.bytes,
  })
  let last: {
    readonly of: ReadonlyArray<Held>
    readonly picks: ReadonlyArray<QuickfirePick>
  } | null = null
  const held = (): ReadonlyArray<QuickfirePick> => {
    const of = copy.held()
    if (last?.of !== of)
      last = {
        of,
        picks: of.flatMap((each) => {
          const read = KeptSchema.safeParse(each)
          return read.success ? [read.data] : []
        }),
      }
    return last.picks
  }
  return {
    held,
    subscribe: copy.subscribe,
    watch: copy.watch,
    kept: () => openKept(ports.storage(), ports.key, readHeldCount, 0).value,
    adopt: (pick) => copy.adopt([heldPick(pick)]),
    refresh: (set): Promise<void> => {
      opened = set ?? opened
      return copy.refresh()
    },
  }
}

/** What home holds of Quickfire's picks, on this phone. */
export const quickfireAtHome = quickfireCopy({
  ...phoneCopy("quickfirePicks"),
  ask: askQuickfireRecord,
  sets: (held) => {
    const store = phoneQuickfireStore()
    const open = openSets(store.sets(), Date.now())
    return setsToAsk(open, [...held, ...store.picks()]).map(({ id }) => id)
  },
})

/** What home heard in a reason; null while it has no words to give. Never rejects. */
export async function hearReason(take: string): Promise<string | null> {
  const answer = await askHeard(take)
  // A reason home heard as silence has no words either.
  return answer.kind === "heard" && answer.text.trim() !== ""
    ? answer.text
    : null
}
