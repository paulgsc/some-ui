/**
 * Clock's records (CLK2, paulgsc/some-ui#3705; paulgsc/server `routes::clock`,
 * `handlers/clock.rs`): what the owner told Clock and the plans it made, each
 * kept on home for good under the phone's id. The phone sends each with one
 * PUT and counts it as home's once the answer's `record` is what it sent
 * (`apps/www/src/lib/home-link/clock-send`).
 *
 * **Who may call.** A paired phone only (`subject::Paired`).
 *
 * **What a probe changes.** A record home accepts is kept for good, so the
 * write is pinned by a refusal, which keeps nothing: a record whose id is not
 * the path's is a `422`, and so is a tune (CLK11) that moves nothing, which
 * home refuses naming its `to`. The read of a range keeps nothing.
 */

import { z } from "zod"

import { defineContract, pairedPhoneOnly } from "../src/contract"

/** One record as home stores it: the phone's own shape, its body by kind. */
const RecordSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum([
    "check-in",
    "mode",
    "skip",
    "shift",
    "event",
    "dropped",
    "plan",
    "tune",
    "step",
    "answer",
  ]),
  day: z.number().int(),
  recordedAt: z.iso.datetime(),
  body: z.record(z.string(), z.unknown()),
})

const RecordsSchema = z.object({ records: z.array(RecordSchema) })

/** Home's `422` naming a tune's `to` (`FileHostError::unprocessable_entity`). */
const ToRefusedSchema = z.object({
  error: z.object({
    code: z.literal("unprocessable_entity"),
    details: z.object({ "body.to": z.array(z.string()).min(1) }),
  }),
})

/** A Clock day home holds nothing about for any phone: day 0 is 1 January 2024. */
const QUIET_DAY = 0

export const contracts = [
  defineContract({
    id: "clock.records",
    module: "clock",
    paired: true,
    method: "GET",
    path: "/clock/records",
    summary:
      "this phone's subject's Clock records about the days from `from` to `until` (exclusive), each as stored, in day, time and id order",
    request: { query: { from: QUIET_DAY, until: QUIET_DAY + 1 } },
    expect: { status: 200, schema: RecordsSchema },
  }),
  defineContract({
    id: "clock.records_range_refused",
    module: "clock",
    paired: true,
    method: "GET",
    path: "/clock/records",
    summary: "a range with no `until` is a 422 naming it",
    request: { query: { from: QUIET_DAY } },
    expect: { status: 422 },
  }),
  defineContract({
    id: "clock.record_refused",
    module: "clock",
    paired: true,
    method: "PUT",
    path: "/clock/records/:id",
    summary:
      "a record whose id is not the path's is a 422, and nothing is kept",
    mutates: true,
    request: {
      path: { id: "contract-harness-a" },
      body: {
        id: "contract-harness-b",
        kind: "skip",
        day: QUIET_DAY,
        recordedAt: "2024-01-01T09:00:00.000Z",
        body: { hour: 1140, practice: "topik", why: "contract harness" },
      },
    },
    expect: { status: 422 },
  }),
  defineContract({
    id: "clock.tune_refused",
    module: "clock",
    paired: true,
    method: "PUT",
    path: "/clock/records/:id",
    summary:
      "a tune whose `to` is its `from` moves nothing: a 422 naming `body.to`, and nothing is kept",
    mutates: true,
    request: {
      path: { id: "contract-harness-tune" },
      body: {
        id: "contract-harness-tune",
        kind: "tune",
        day: QUIET_DAY,
        recordedAt: "2024-01-01T09:00:00.000Z",
        body: {
          predictor: "sleep",
          param: "sleep.workdayMinutes",
          from: 360,
          to: 360,
          policy: 3,
          weeks: 3,
          bias: 30,
          decision: "accepted",
        },
      },
    },
    expect: { status: 422, schema: ToRefusedSchema },
  }),
  ...pairedPhoneOnly(
    "clock",
    "clock.records",
    "GET",
    "/clock/records",
    "Clock's records",
    { query: { from: QUIET_DAY, until: QUIET_DAY + 1 } }
  ),
]
