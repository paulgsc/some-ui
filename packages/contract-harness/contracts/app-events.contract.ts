/**
 * What the phone saw happen as it ran (CK2, paulgsc/some-ui#2381): one event a
 * `PUT`, sent as the phone made it. And the owner's `left` engagement events (CLK15, paulgsc/some-ui#3761;
 * paulgsc/server `routes::app_events`, `handlers/app_events.rs`
 * `get_lefts`): each time an affordance was started and stopped, read back
 * so Clock can fold the sittings they make into the practice it counts
 * (`apps/www/src/lib/clock/sittings-home`).
 *
 * Hand-written: `LeftsSchema` is what that read believes it receives,
 * checked by hand against the server's `app_event_repo::Lefts` (`lefts` of
 * `Left` in camelCase, `next` absent when the phone didn't know it, `entry`
 * absent when the sitting's way in wasn't known (paulgsc/some-ui#3950), and
 * `partial` once more than one read's worth matched).
 *
 * **Who may call.** The caller's own subject (`SubjectId`): a browser's
 * passkey session or a paired phone's bearer token, so these are `session`
 * contracts.
 *
 * **What a probe changes.** Nothing: two are reads, and the `PUT` is refused.
 */

import { z } from "zod"

import { defineContract } from "../src/contract"

const LeftSchema = z.object({
  pipeline: z.string().min(1),
  affordance: z.string().min(1),
  surface: z.enum(["apk", "web"]),
  at: z.iso.datetime(),
  startedAt: z.iso.datetime(),
  place: z.string().min(1),
  next: z.string().min(1).optional(),
  entry: z.string().min(1).optional(),
})

const LeftsSchema = z.object({
  lefts: z.array(LeftSchema),
  partial: z.boolean(),
})

/** Home's `422` naming the event's id and nothing else (`FileHostError::unprocessable_entity`). */
const OnlyIdRefusedSchema = z.object({
  error: z.object({
    code: z.literal("unprocessable_entity"),
    details: z.strictObject({ id: z.array(z.string()).min(1) }),
  }),
})

/** A day before any event was kept: nothing to read, but a valid window. */
const QUIET = {
  from: "2024-01-01T00:00:00.000Z",
  to: "2024-01-02T00:00:00.000Z",
}

export const contracts = [
  defineContract({
    id: "app_events.take_named_otherwise",
    module: "app_events",
    session: true,
    method: "PUT",
    path: "/app-events/:id",
    summary:
      "a take's event as the phone makes it is refused only for an id that is not the path's: a 422 naming `id` alone, and nothing is kept",
    mutates: true,
    request: {
      path: { id: "contract-harness-a" },
      // What `takeEventOf` makes of a real recorder's times; that it does is
      // held by apps/www `lib/app-events/index.test.ts` (TE5).
      body: {
        family: "outcome",
        id: "contract-harness-b",
        at: "2024-01-01T09:00:00.000Z",
        build: "contract-harness",
        process: "phone-recording",
        screen: "jobs.notes",
        ending: "kept",
        went: "worked",
        readyMs: 310,
        durationMs: 4_213,
        peak: 0.312,
      },
    },
    expect: { status: 422, schema: OnlyIdRefusedSchema },
  }),
  defineContract({
    id: "app_events.lefts",
    module: "app_events",
    session: true,
    method: "GET",
    path: "/app-events/lefts",
    summary:
      "the subject's own `left` events of the affordances asked, with `at` from `from` to `to` (both included), by `at` then id, and whether more matched than one read answers",
    request: {
      query: { ...QUIET, affordance: "topik.routine-read-aloud.apk" },
    },
    expect: { status: 200, schema: LeftsSchema },
  }),
  defineContract({
    id: "app_events.lefts_refused",
    module: "app_events",
    session: true,
    method: "GET",
    path: "/app-events/lefts",
    summary:
      "a window with no affordance asked is a 422 naming it, and nothing is read",
    request: { query: QUIET },
    expect: { status: 422 },
  }),
]
