/**
 * Home's copy of the picks made in Quickfire (QF2, #4471; `./kinds`'
 * `quickfirePicks`, over `./home-copy`): the newest picks home holds on each
 * card of the weeks open now, this phone's and another's, so a card picked on one
 * phone is picked on the other. Read a set at a time
 * (`GET /quickfire-sets/:id/record`) as Quickfire opens and as
 * the app comes back to the front, and kept, so the picks stand away from
 * home. One this phone sent joins it as it leaves (`./quickfire`).
 */
import { z } from "zod"

import { phoneQuickfireStore } from "@/lib/quickfire"
import { PICKS_A_CARD, readRecord } from "@/lib/quickfire/home"
import type { PicksAtHome } from "@/lib/quickfire/runtime"
import { openSets } from "@/lib/quickfire/runtime"
import type { KeptPick } from "@/lib/quickfire/store"
import { KeptPickSchema, pickId } from "@/lib/quickfire/store"

import { COPIES } from "./copy-keys"
import { askHeard } from "./heard"
import type { CopySpec, Held } from "./home-copy"
import { homeCopy } from "./home-copy"
import { askQuickfireRecord } from "./logs-read"
import { phoneCopy } from "./phone-copy"
import { whileOpen } from "./visibility"

/** A set's record, each pick known here from `now`. */
const answerAt = (now: () => number): z.ZodType<ReadonlyArray<Held>> =>
  z.unknown().transform((body, ctx): ReadonlyArray<Held> => {
    const picks = readRecord(body)
    if (picks === null) {
      ctx.addIssue({ code: "custom", message: "Not a set's record." })
      return z.NEVER
    }
    const known = new Date(now()).toISOString()
    return picks.map((pick) => heldPick({ ...pick, known }))
  })

const knownOf = ({ known }: Held): string =>
  typeof known === "string" ? known : ""

const heldPick = (pick: KeptPick): Held => ({ ...pick, id: pickId(pick) })

const KeptSchema = KeptPickSchema.extend({ id: z.string() }).transform(
  ({ id: _id, ...pick }): KeptPick => pick
)

export type QuickfireCopy = PicksAtHome & {
  /** Takes in a pick home answered that it holds, as it leaves this phone. */
  readonly adopt: (pick: KeptPick) => void
}

/** The copy over `ports`: what the app uses, and what a test hands in. */
export function quickfireCopy({
  sets,
  now,
  ...ports
}: Pick<
  CopySpec<string, null>,
  "key" | "ask" | "storage" | "inFront" | "pairing" | "watchPairing"
> & {
  /** The sets whose picks are shown now, by id. */
  readonly sets: () => ReadonlyArray<string>
  /** Milliseconds since the epoch. */
  readonly now: () => number
}): QuickfireCopy {
  const copy = homeCopy<string, null>({
    ...ports,
    pages: sets,
    // One set's record says nothing of another's.
    apart: true,
    answer: answerAt(now),
    through: () => null,
    readThrough: () => null,
    // One sent is let go of here only once it is in the copy.
    own: () => new Set(),
    takes: () => true,
    // One made here and read back before it left was known from its making.
    grows: (held, got) => Date.parse(knownOf(got)) < Date.parse(knownOf(held)),
    order: ({ at }) => (typeof at === "string" ? Date.parse(at) || 0 : 0),
    maxBytes: COPIES.quickfirePicks.bytes,
  })
  let last: {
    readonly of: ReadonlyArray<Held>
    readonly picks: ReadonlyArray<KeptPick>
  } | null = null
  const held = (): ReadonlyArray<KeptPick> => {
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
    watch: () => whileOpen(copy.refresh),
    adopt: (pick): void => {
      copy.adopt([heldPick(pick)])
      const older = held()
        .filter(({ set, card }) => set === pick.set && card === pick.card)
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
        .slice(0, -PICKS_A_CARD)
      if (older.length > 0) copy.sweep(new Set(older.map(pickId)))
    },
    refresh: copy.refresh,
  }
}

/** What home holds of Quickfire's picks, on this phone. */
export const quickfireAtHome = quickfireCopy({
  ...phoneCopy("quickfirePicks"),
  ask: askQuickfireRecord,
  now: () => Date.now(),
  sets: () =>
    openSets(phoneQuickfireStore().sets(), Date.now()).map(({ id }) => id),
})

/** What home heard in a reason; null while it has no words to give. Never rejects. */
export async function hearReason(take: string): Promise<string | null> {
  const answer = await askHeard(take)
  // A reason home heard as silence has no words either.
  return answer.kind === "heard" && answer.text.trim() !== ""
    ? answer.text
    : null
}
