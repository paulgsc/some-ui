/**
 * The study-nudge boundary the client still calls: the presence lease. The
 * web's push and signals were retired with the web nudge (#3691); the
 * phone's reminders are its own and reach no server. Presence goes next
 * (#3690).
 */

import { z } from "zod"

import { defineContract } from "../src/contract"

/**
 * `ObserveLeaseResponse` — `presence.rs`'s handler echoes `context_key` back
 * verbatim and answers with its own clock, not the client's, since a lease's
 * freshness is judged server-side against `observed_at` at read time.
 */
const PresenceLeaseSchema = z.object({
  context_key: z.string(),
  observed_at: z.string(),
})

export const contracts = [
  defineContract({
    id: "presence.lease",
    module: "presence",
    session: true,
    method: "POST",
    path: "/presence/lease",
    summary:
      "assert presence on a session id, so a nudge can be suppressed for it",
    mutates: true,
    // `context_key` must be exactly the string `nudge::presence` compares
    // against `StudyAction::session_id()` — this probe's value is fake, but
    // the shape (a bare non-empty string, not a slug or a wrapped object) is
    // the thing worth pinning.
    request: { body: { context_key: "contract-harness-probe" } },
    expect: { status: 200, schema: PresenceLeaseSchema },
  }),
]
