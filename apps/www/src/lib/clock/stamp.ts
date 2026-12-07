/** A new record's id and the moment it is made, by this phone's clock (CLK3). */
import type { Stamp } from "@/lib/clock/day"
import { minuteOf } from "@/lib/clock/time"

export function stampNow(): Stamp {
  const at = new Date()
  return { id: crypto.randomUUID(), at: at.toISOString(), now: minuteOf(at) }
}
