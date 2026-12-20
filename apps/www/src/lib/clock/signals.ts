/**
 * The Clock records a phone makes itself from what it reads of the owner's
 * day (Clock epic #3703, C2253): device signals that are neither a place
 * (`./sensors`) nor said by the owner. Each is a kind of record, and this is
 * their list, known at compile time: the phone holds and sends each
 * (`lib/device-signals`), the page keeps each (`./signals-phone`), and every
 * phone reads every phone's back from home with every other record
 * (`./home-records`). A new signal
 * is a new kind here, never a new path.
 *
 * Pure.
 */
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"

const SIGNAL_KINDS = [
  /** The next alarm a phone's clock will ring: when the owner plans to wake (`./alarm`). */
  "alarm",
  /** A stretch of use on a phone, by the minutes each app was in front (`./usage`). */
  "usage",
] as const satisfies ReadonlyArray<ClockRecord["kind"]>

type SignalKind = (typeof SIGNAL_KINDS)[number]

export type SignalRecord = Extract<ClockRecord, { readonly kind: SignalKind }>

const KINDS: ReadonlySet<string> = new Set(SIGNAL_KINDS)

/** Whether `v` is a Clock record of a signal's kind. */
export const isSignalRecord = (v: unknown): v is SignalRecord =>
  isClockRecord(v) && KINDS.has(v.kind)
