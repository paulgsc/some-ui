/**
 * What an answer to one of the link's requests says of home, read alone:
 * pure, with no request, timer or state of its own. `./runtime` hears each
 * answer through these and keeps what they say.
 *
 * - AD3, HERD2: a `429`, or home's overload (`overloaded`: `503
 *   service_overloaded` with a `Retry-After` in whole seconds), is home's
 *   busy, held for `homeBusyFor` its `Retry-After`; while it lasts the link
 *   answers `UNSENT_BUSY` itself. `noticingBusy` tells a run that sends
 *   through the link whether home answered any of it busy.
 * - HR1 (`__tests__/home-restart.test.ts`): a `502` or `504` is home's door
 *   answering for it (`fromHomesDoor`), thrown as no answer (`doorError`).
 * - NA1: `BLOCKED_SUMMARY` is what the native log says as a blocked
 *   stretch starts, for each reason the phone could not reach home.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { isRecord } from "@some-ui/core-utils"

import type { HomeBlockedReason } from "@/lib/device-backend/native-http/no-answer"
import { HomeBlockedError } from "@/lib/device-backend/native-http/no-answer"

/** How long home's busy lasts when its `Retry-After` can't be read. */
const HOME_BUSY_MS = 60_000
/** The shortest and longest wait a `Retry-After` is held to. */
const HOME_BUSY_MIN_MS = 1_000
const HOME_BUSY_MAX_MS = 600_000

/**
 * How long to leave home alone after its `429`: its `Retry-After` in whole
 * seconds, held between 1 s and 10 minutes, or a minute when it sent none
 * this phone can read (a date, say).
 */
export function homeBusyFor(retryAfter: string | undefined): number {
  const ms = retryAfterMs(retryAfter)
  if (ms === null) return HOME_BUSY_MS
  return Math.min(Math.max(ms, HOME_BUSY_MIN_MS), HOME_BUSY_MAX_MS)
}

/** Home's `Retry-After` in ms, when it sent whole seconds; null otherwise. */
export function retryAfterMs(retryAfter: string | undefined): number | null {
  const text = retryAfter?.trim() ?? ""
  return /^\d+$/.test(text) ? Number(text) * 1_000 : null
}

/** Home's error code in an answer's body, or null. */
export function errorCodeOf(answer: HomeAnswer): string | null {
  try {
    const parsed: unknown = JSON.parse(answer.body)
    const code =
      isRecord(parsed) && isRecord(parsed.error) ? parsed.error.code : null
    return typeof code === "string" ? code : null
  } catch {
    return null
  }
}

/**
 * Home said it has no room just now (paulgsc/server#934, AD4): `503` with
 * its code `service_overloaded` and a `Retry-After` this phone can read. Busy,
 * as a `429` is (HERD2). A `503` with that code and no `Retry-After` is one
 * of home's caps (a day's new accounts, pairing), which waiting out a
 * moment does not end, so it is not busy.
 */
export function overloaded(answer: HomeAnswer): boolean {
  return (
    answer.status === 503 &&
    retryAfterMs(answer.retryAfter) !== null &&
    errorCodeOf(answer) === "service_overloaded"
  )
}

/** What the link answers for home's overload, which a request sent met. */
export const HOME_BUSY: HomeAnswer = { status: 429, body: "" }

/** What it answers while home's busy lasts: nothing was sent. */
export const UNSENT_BUSY: HomeAnswer = { status: 429, body: "" }

const UNSENT = new WeakSet<object>([UNSENT_BUSY])

/** `error`, marked as the link's own: it turned the request away unsent. */
export function unsent<E extends Error>(error: E): E {
  UNSENT.add(error)
  return error
}

/** False where the link itself turned the request away unsent; `outcome` is how it ended. */
export const wasSent = (outcome: unknown): boolean =>
  !(typeof outcome === "object" && outcome !== null && UNSENT.has(outcome))

/** What the native log says as a blocked stretch starts (NA1). */
export const BLOCKED_SUMMARY: Readonly<Record<HomeBlockedReason, string>> = {
  name: "This phone couldn't look up home's name on this network.",
  trust: "This phone doesn't trust home's certificate.",
  door: "Home's address answered, but home's server didn't.",
  held: "This phone keeps the app off the network.",
}

/**
 * Whether `answer` came from what stands in front of home's server rather
 * than from it (HR1): a `502` or a `504`, which paulgsc/server's file host
 * never sends itself, so its proxy answered for a server that was down or
 * didn't answer in time, as while home restarts to update (#2843).
 */
export function fromHomesDoor(answer: Pick<HomeAnswer, "status">): boolean {
  return answer.status === 502 || answer.status === 504
}

/** What a request answered at home's door throws (HR1): no answer from home. */
export function doorError(): HomeBlockedError {
  return new HomeBlockedError(
    {
      kind: "unreachable",
      retryable: true,
      summary: BLOCKED_SUMMARY.door,
      cause: null,
    },
    "door"
  )
}

/** `send`, and whether home answered any of it as busy (`429`). */
export function noticingBusy(send: HomeCall): {
  send: HomeCall
  seen: { busy: boolean }
} {
  const seen = { busy: false }
  return {
    seen,
    send: async (method, path, body): ReturnType<HomeCall> => {
      const answer = await send(method, path, body)
      if (answer.status === 429) seen.busy = true
      return answer
    },
  }
}
