/**
 * The shop's part of the one drain (`./drain`, KP4, #3596): each hunch this
 * phone keeps because home didn't answer its look-up (`lib/shop-home`'s
 * outbox), sent again as one `POST /phrases/lookup` each (paulgsc/server
 * `handlers::phrases`, #1265), its words and its name only; what each
 * answer does to the hunch is the outbox's (`lib/shop-home/outbox`). It is
 * the drain's last part, so a home that can't look up holds back nothing
 * else.
 */
import type { HomeCall, HomeExchanged, ItemEnd } from "@some-ui/core-utils"
import {
  createTurns,
  eachInTurn,
  FORGOTTEN_HERE,
  PASSED,
  unexpectedOf,
  WENT,
} from "@some-ui/core-utils"

import type { PendingHunch } from "@/lib/shop-home/outbox"

import { lookupBody } from "./phrase-lookup"

/** How the part ended. */
export type HunchesSent = {
  /** Home refused one (`422`): set aside, and the run ends short. */
  readonly isRefused: boolean
  /** The run's end when home no longer knows this phone (`401`). */
  readonly ended: HomeExchanged | null
}

/** Whose turn it is among the hunches. */
const turns = createTurns(Infinity)

export async function sendHunches(
  going: ReadonlyArray<PendingHunch>,
  send: HomeCall,
  /** Told once what home said of each, however the sending ended (KAA1). */
  hear: (answered: ReadonlySet<string>, refused: ReadonlySet<string>) => void
): Promise<HunchesSent> {
  const answered = new Set<string>()
  const refused = new Set<string>()
  const ended = await eachInTurn(
    turns,
    going,
    ({ hunch }) => hunch,
    async (pending): Promise<ItemEnd> => {
      const { hunch } = pending
      const body = lookupBody(pending)
      const answer = await send("POST", "/phrases/lookup", body)
      if (answer.status === 200) {
        answered.add(hunch)
        return WENT
      }
      if (answer.status === 422) {
        refused.add(hunch)
        return PASSED
      }
      if (answer.status === 401) return FORGOTTEN_HERE
      // No route yet, meaning off: the rest wait for the next run.
      if (answer.status === 404) {
        return { kind: "ends", ended: { kind: "synced" } }
      }
      return unexpectedOf("a hunch", answer.status)
    }
  ).finally(() => {
    hear(answered, refused)
  })
  // One home couldn't look up now goes on a later run (ITEM1), which this
  // run doesn't call a failure.
  return {
    isRefused: refused.size > 0,
    ended: ended.kind === "forgotten" ? ended : null,
  }
}
