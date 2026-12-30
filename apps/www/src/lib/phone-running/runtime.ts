/**
 * Tells home how this phone is running, over ports (`./model`): once at a
 * time, sent where it differs from what home last kept. One asked for
 * while another is under way is made once it ends, so the last word is always the
 * phone's state after it was asked. What home kept is remembered across
 * launches; a phone too full to note it tells home again at the next. What
 * waits on the phone is told as left there only once it has tried to send
 * (`tried`), and what is left once a UTC day at least, though nothing changed
 * (#4582). A phone too full to note what it told finds it anew each launch, so
 * a kind stuck there is said to wait since that day.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, jsonOf, writeText } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { Ended, PhoneRunning, Told, Trying } from "./model"
import { dayOf, isNews, outcomeOf, toldNow } from "./model"

const PHONE_RUNNING_KEY = "some-ui:phone-running"

export type RunningPorts = {
  /** This phone's state now, with what is left on it where that is known (`leftOf`). */
  readonly read: (pairing: string, trying: Trying) => Promise<PhoneRunning>
  /** Sends one report's bytes; never rejects. */
  readonly send: (body: string) => Promise<Ended>
  /** The pairing this phone holds; null while it holds none. */
  readonly pairing: () => string | null
  /** The version home last said it runs, this launch. */
  readonly version: () => string | null
  readonly storage: () => KeyedStorage | null
  /** Epoch ms. */
  readonly now: () => number
}

export type Running = {
  /**
   * Reads this phone's state, and tells home if it is news. `tried`: it has
   * tried to send what it holds since the app came to the front, so what it
   * still holds is left.
   */
  readonly tell: (tried?: boolean) => Promise<void>
  /**
   * What a report still to go waits for: the link or home (`send`), since the
   * last one had no word on it, or another version of home (`version`), since
   * this one refused it. Null when home has the last.
   */
  readonly owes: () => "send" | "version" | null
}

/** What an older build remembered has none; one that doesn't read is none, and told again. */
function leftIn(value: unknown): Told["left"] {
  if (!isRecord(value) || typeof value.on !== "string") return null
  if (!isRecord(value.days)) return null
  const days = Object.entries(value.days).filter(
    (each): each is [string, string] => typeof each[1] === "string"
  )
  return { on: value.on, days: Object.fromEntries(days) }
}

function toldIn(storage: KeyedStorage | null): Told | null {
  let raw: string | null
  try {
    raw = storage?.getItem(PHONE_RUNNING_KEY) ?? null
  } catch {
    // Unreadable: home is told again, which changes nothing there.
    return null
  }
  const kept = raw === null ? null : jsonOf(raw)
  return isRecord(kept) &&
    typeof kept.pairing === "string" &&
    typeof kept.kept === "string"
    ? { pairing: kept.pairing, kept: kept.kept, left: leftIn(kept.left) }
    : null
}

/**
 * A home that wouldn't take a report: which pairing's, and the version it had
 * said it runs, if any. Kept for this launch alone, so the next asks once
 * more, by an app or a home that may have changed since.
 */
type Refused = { readonly pairing: string; readonly by: string | null }

export function createRunning(ports: RunningPorts): Running {
  let told: Told | null | undefined
  let refusal: Refused | null = null
  let telling: Promise<void> | null = null
  /** How many times telling was asked for: one more than when a turn began owes another. */
  let asks = 0
  let owed: "send" | "version" | null = null

  const remember = (next: Told): void => {
    told = next
    // Refused, it is remembered for this launch alone, and told again at the next.
    writeText(ports.storage(), PHONE_RUNNING_KEY, JSON.stringify(next))
  }

  /** Whether the telling asked for comes after a try to send. */
  let hasTried = false

  const once = async (tried: boolean): Promise<void> => {
    const pairing = ports.pairing()
    if (pairing === null) return
    if (refusal?.pairing === pairing && refusal.by === ports.version()) {
      owed = "version"
      return
    }
    told ??= toldIn(ports.storage())
    const today = dayOf(ports.now())
    const before = told?.pairing === pairing ? (told.left?.days ?? {}) : {}
    const report = await ports.read(pairing, { tried, before, today })
    // Paired anew while it was read: counted by what another home holds, so
    // it is no report for this one. The new pairing's own is made next.
    if (ports.pairing() !== pairing) {
      if (ports.pairing() !== null) asks += 1
      return
    }
    if (!isNews(told, report, pairing, today)) {
      owed = null
      return
    }
    const outcome = outcomeOf(await ports.send(JSON.stringify(report)))
    if (outcome === "owed") {
      owed = "send"
      return
    }
    owed = outcome === "refused" ? "version" : null
    // Paired anew meanwhile: what was heard is another home's.
    if (ports.pairing() !== pairing) return
    refusal = outcome === "refused" ? { pairing, by: ports.version() } : null
    if (outcome === "kept") remember(toldNow(report, told, pairing, today))
  }

  const run = async (): Promise<void> => {
    let heard: number
    do {
      heard = asks
      const tried = hasTried
      hasTried = false
      try {
        await once(tried)
      } catch (error) {
        reportFailure({
          port: "how this phone is running (tell home)",
          error: toIntentError(error),
        })
      }
    } while (asks !== heard)
    telling = null
  }

  return {
    tell(tried = false): Promise<void> {
      hasTried ||= tried
      asks += 1
      telling ??= run()
      return telling
    },
    owes: () => owed,
  }
}
