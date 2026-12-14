/**
 * Clock's records as home holds them (paulgsc/server `handlers::clock`,
 * `GET /clock/records?from=&until=`): every phone's paired to the account,
 * about the days `from` to `until` (exclusive). Clock reads the phones'
 * signals from them (`lib/clock/signals-home`), so the alarm set on one phone
 * plans the day on another. Nothing of the phone's is sent.
 */
import type { Day } from "@/lib/clock/types"

import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

/** Asks home once for the records about days `from` to `until`; never rejects. */
export function askClockRecords(from: Day, until: Day): Promise<Asked> {
  const query = `from=${String(from)}&until=${String(until)}`
  return asked(() =>
    homeLink().keep((send) => send("GET", `/clock/records?${query}`))
  )
}
