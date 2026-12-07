/**
 * How Clock's records go home (#3705, CLK2): each record this phone keeps
 * (`@/lib/clock/records`) that home does not hold as it is, one PUT each,
 * oldest first (paulgsc/server `handlers::clock`, `PUT /clock/records/:id`).
 * A record counts as home's once home's answer carries it exactly as sent,
 * remembered under the pairing (`./sent`), so another home is sent all of
 * it again. Home keeps each for good and refuses a different record under an
 * id it holds. A home that keeps no Clock records yet answers 404, and every
 * record waits for one that does. The phone lets go of nothing here. The
 * lane is `./clock`.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import { canonicalJson, isRecord, jsonOf } from "@some-ui/core-utils"

import type { ClockRecord } from "@/lib/clock/record"

import { untakenTold } from "./keyed-send"
import { bucketOf, emptyLogReport, sentOutcome } from "./leetype-log"
import type { Sent } from "./sent"
import { fingerprintOf, readSent, rememberSent } from "./sent"
import { answerOrEnd } from "./shelf"

/** Whether `sent` says home holds `record` as it is. */
export const heldNow = (sent: Sent, record: ClockRecord): boolean =>
  sent.clock[record.id] === fingerprintOf(record)

const pathOf = (record: ClockRecord): string =>
  `/clock/records/${encodeURIComponent(record.id)}`

/** Whether home's answer carries `text` as the record it now holds. */
function carries(body: string, text: string): boolean {
  const answer = jsonOf(body)
  return isRecord(answer) && canonicalJson(answer.record) === text
}

const untaken = untakenTold("Clock records (send to home)", {
  unkept: "Home keeps no Clock records yet, so they wait on this phone.",
  refused: "Home refused a Clock record.",
})

/**
 * Sends each record of `kept` home does not hold as it is now, under
 * `pairing`, oldest first. A refusal (`409`, `422`) is counted and the run
 * goes on; a `404` ends it with every record still waiting.
 */
export async function sendClockRecords(
  send: HomeCall,
  kept: ReadonlyArray<ClockRecord>,
  storage: KeyedStorage | null,
  pairing: string
): Promise<HomeExchanged> {
  const sent = readSent(storage, pairing)
  const report = emptyLogReport()
  const held: Record<string, string> = {}
  try {
    for (const record of kept) {
      if (heldNow(sent, record)) continue
      const text = canonicalJson(record)
      const answer = await answerOrEnd(
        send,
        report,
        "PUT",
        pathOf(record),
        text
      )
      if (answer === null) break
      if (answer.status === 404) {
        untaken(record.id, 404)
        break
      }
      const bucket = bucketOf(answer.status)
      if (bucket === "refused") untaken(record.id, answer.status)
      if (bucket !== "held") report[bucket] += 1
      else if (!carries(answer.body, text)) report.differs += 1
      else {
        report.held += 1
        held[record.id] = fingerprintOf(record)
      }
    }
  } finally {
    rememberSent(storage, sent, { clock: held })
  }
  return sentOutcome(report)
}
