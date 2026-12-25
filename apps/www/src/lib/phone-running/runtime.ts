/**
 * Tells home how this phone is running, over ports (`./model`): once at a
 * time, sent only where it differs from what home last kept. One asked for
 * while another is under way is made once it ends, so the last word is always the
 * phone's state after it was asked. What home kept is remembered across
 * launches; a phone too full to note it tells home again at the next.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, jsonOf } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { Ended, PhoneRunning, Told } from "./model"
import { isNews, outcomeOf } from "./model"

const PHONE_RUNNING_KEY = "some-ui:phone-running"

export type RunningPorts = {
  /** This phone's state now. */
  readonly read: (pairing: string) => Promise<PhoneRunning>
  /** Sends one report's bytes; never rejects. */
  readonly send: (body: string) => Promise<Ended>
  /** The pairing this phone holds; null while it holds none. */
  readonly pairing: () => string | null
  /** The version home last said it runs, this launch. */
  readonly version: () => string | null
  readonly storage: () => KeyedStorage | null
}

export type Running = {
  /** Reads this phone's state, and tells home if it is news. */
  readonly tell: () => Promise<void>
  /**
   * What a report still to go waits for: the link or home (`send`), since the
   * last one had no word on it, or another version of home (`version`), since
   * this one refused it. Null when home has the last.
   */
  readonly owes: () => "send" | "version" | null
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
    ? { pairing: kept.pairing, kept: kept.kept }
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
    try {
      ports.storage()?.setItem(PHONE_RUNNING_KEY, JSON.stringify(next))
    } catch {
      // Ignored: remembered for this launch alone, and told again at the next.
    }
  }

  const once = async (): Promise<void> => {
    const pairing = ports.pairing()
    if (pairing === null) return
    if (refusal?.pairing === pairing && refusal.by === ports.version()) {
      owed = "version"
      return
    }
    told ??= toldIn(ports.storage())
    const body = JSON.stringify(await ports.read(pairing))
    // Paired anew while it was read: counted by what another home holds, so
    // it is no report for this one. The new pairing's own is made next.
    if (ports.pairing() !== pairing) {
      if (ports.pairing() !== null) asks += 1
      return
    }
    if (!isNews(told, body, pairing)) {
      owed = null
      return
    }
    const outcome = outcomeOf(await ports.send(body))
    if (outcome === "owed") {
      owed = "send"
      return
    }
    owed = outcome === "refused" ? "version" : null
    // Paired anew meanwhile: what was heard is another home's.
    if (ports.pairing() !== pairing) return
    refusal = outcome === "refused" ? { pairing, by: ports.version() } : null
    if (outcome === "kept") remember({ pairing, kept: body })
  }

  const run = async (): Promise<void> => {
    let heard: number
    do {
      heard = asks
      try {
        await once()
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
    tell(): Promise<void> {
      asks += 1
      telling ??= run()
      return telling
    },
    owes: () => owed,
  }
}
