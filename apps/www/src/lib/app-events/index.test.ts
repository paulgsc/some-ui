/**
 * @vitest-environment jsdom
 *
 * What this phone saw happen as it ran (CK2): every take ending as the
 * event names it, kept to wait for home, at most `APP_EVENTS_WAITING`, and
 * let go only by id once home holds it.
 */
import { allContracts } from "@some-ui/contract-harness"
import type { TakeEnded, TakeOutcome } from "@some-ui/voice-capture"
import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { AppEvent } from "@/lib/app-events"
import {
  APP_EVENTS_WAITING,
  appEventsRevision,
  appEventsWaiting,
  keepAppEvent,
  letGoHeldAppEvents,
  recordEngagement,
  TAKE_WENT,
  takeEventOf,
} from "@/lib/app-events"
import { NOT_KEPT_WORDS } from "@/lib/not-kept/words"

const ended = (over: Partial<TakeEnded> = {}): TakeEnded => ({
  seq: 1,
  answers: "the item, never sent",
  ending: "kept",
  id: "k1",
  reason: null,
  unheard: false,
  left: false,
  ...over,
})

const outcome = (over: Partial<TakeOutcome> = {}): TakeOutcome => ({
  screen: "jobs.notes",
  ended: ended(),
  startedAt: Date.UTC(2026, 10, 3, 9, 0),
  readyMs: 310,
  durationMs: 4_200,
  peak: 0.312_345,
  ...over,
})

const event = (id: string): AppEvent =>
  takeEventOf(outcome(), id, "42a72b958", 0)

afterEach(() => {
  letGoHeldAppEvents(new Set(appEventsWaiting().map((e) => e.id)))
})

describe("a take's outcome as an event", () => {
  it("names the process, screen, ending and how it went, and nothing the take was about", () => {
    expect(takeEventOf(outcome(), "e1", "42a72b958", 0)).toEqual({
      family: "outcome",
      id: "e1",
      at: "2026-11-03T09:00:00.000Z",
      build: "42a72b958",
      process: "phone-recording",
      screen: "jobs.notes",
      ending: "kept",
      went: "worked",
      readyMs: 310,
      durationMs: 4_200,
      peak: 0.312,
    })
    expect(JSON.stringify(takeEventOf(outcome(), "e1", null, 0))).not.toContain(
      "the item"
    )
  })

  it.each([
    [ended({ ending: "kept", unheard: true }), "kept-unheard", "failed"],
    [
      ended({ ending: "blocked", reason: "denied" }),
      "blocked-denied",
      "failed",
    ],
    [
      ended({ ending: "blocked", reason: "elsewhere" }),
      "blocked-elsewhere",
      "stopped",
    ],
    [ended({ ending: "blocked", reason: null }), "blocked-failed", "failed"],
  ] as const)("names %o as %s, which %s", (end, ending, went) => {
    const named = takeEventOf(outcome({ ended: end }), "e1", null, 0)
    expect([named.ending, named.went]).toEqual([ending, went])
  })

  it("gives every ending id a name home takes: lowercase words joined by hyphens", () => {
    for (const id of Object.keys(TAKE_WENT)) {
      expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    }
  })

  it("stamps a take the kit did not time with when it ended", () => {
    const untimed = outcome({
      startedAt: null,
      readyMs: null,
      durationMs: null,
      peak: null,
    })
    expect(
      takeEventOf(untimed, "e1", null, Date.UTC(2026, 10, 3))
    ).toMatchObject({
      at: "2026-11-03T00:00:00.000Z",
      readyMs: null,
      durationMs: null,
      peak: null,
    })
  })
})

/**
 * An outcome as home reads one (paulgsc/server `app_event_repo` `model.rs`,
 * `Outcome`): every field its own, times whole milliseconds up to a day.
 */
const HomeOutcomeSchema = z.strictObject({
  family: z.literal("outcome"),
  id: z.string().regex(/^[\w-]{1,64}$/),
  at: z.iso.datetime(),
  build: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .nullable(),
  process: z.string().regex(/^[a-z\d.-]{1,64}$/),
  screen: z.string().regex(/^[a-z\d.-]{1,64}$/),
  ending: z.string().regex(/^[a-z\d.-]{1,64}$/),
  went: z.enum(["worked", "failed", "stopped"]),
  readyMs: z.number().int().min(0).max(86_400_000).nullable(),
  durationMs: z.number().int().min(0).max(86_400_000).nullable(),
  peak: z.number().min(0).max(1).nullable(),
})

describe("home takes every event a take leaves (TE5)", () => {
  // As `performance.now()` gives them, and as a clock that jumped would.
  const times: ReadonlyArray<[number | null, number | null]> = [
    [null, null],
    [0, 0],
    [4_200, 4_200],
    [4_212.600000023842, 4_213],
    [0.4, 0],
    [86_400_000, 86_400_000],
    [86_400_000.4, 86_400_000],
    [86_400_001, null],
    [-3.2, null],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
  ]
  const endings: ReadonlyArray<TakeEnded> = [
    ...(["kept", "short", "early", "full", "failed"] as const).map((ending) =>
      ended({ ending })
    ),
    ended({ unheard: true }),
    ...(
      ["denied", "unsupported", "busy", "elsewhere", "full", "failed"] as const
    ).map((reason) => ended({ ending: "blocked", reason })),
  ]

  it("whatever the recorder's clock gave for its times, and however it ended", () => {
    for (const end of endings)
      for (const [ready, readyMs] of times)
        for (const [duration, durationMs] of times) {
          const made = takeEventOf(
            outcome({ ended: end, readyMs: ready, durationMs: duration }),
            "e1",
            "42a72b958",
            0
          )
          expect(made).toMatchObject({ readyMs, durationMs })
          // As it goes: a time JSON can't hold would go as none.
          const sent: unknown = JSON.parse(JSON.stringify(made))
          expect(HomeOutcomeSchema.parse(sent)).toEqual(made)
        }
  })

  it("whatever screen it was on", () => {
    // Every screen that records has words for a take it couldn't keep.
    const screens = Object.keys(NOT_KEPT_WORDS).flatMap((thing) =>
      thing.startsWith("take:") ? [thing.slice("take:".length)] : []
    )
    expect(screens.length).toBeGreaterThan(10)
    const made = takeEventOf(outcome(), "e1", null, 0)
    for (const screen of screens)
      expect(HomeOutcomeSchema.safeParse({ ...made, screen }).success).toBe(
        true
      )
  })

  it("is the event the contract asks home about", () => {
    const contract = allContracts.find(
      ({ id }) => id === "app_events.take_named_otherwise"
    )
    expect(contract?.request?.body).toEqual(
      takeEventOf(
        outcome({
          startedAt: Date.UTC(2024, 0, 1, 9),
          durationMs: 4_212.600000023842,
        }),
        "contract-harness-b",
        "contract-harness",
        0
      )
    )
  })
})

describe("the events waiting for home (TE2)", () => {
  it("keeps each newest first, and moves its revision on each change", () => {
    const before = appEventsRevision()
    expect(keepAppEvent(event("e1"))).toBe(true)
    expect(keepAppEvent(event("e2"))).toBe(true)
    expect(appEventsWaiting().map((e) => e.id)).toEqual(["e2", "e1"])
    expect(appEventsRevision()).toBe(before + 2)
    letGoHeldAppEvents(new Set(["e1"]))
    expect(appEventsWaiting().map((e) => e.id)).toEqual(["e2"])
    letGoHeldAppEvents(new Set())
    expect(appEventsRevision()).toBe(before + 3)
  })

  it("refuses a new one once full, and lets none of the waiting ones go for it", () => {
    for (let i = 0; i < APP_EVENTS_WAITING; i += 1) keepAppEvent(event(`e${i}`))
    expect(keepAppEvent(event("one-more"))).toBe(false)
    const waiting = appEventsWaiting()
    expect(waiting).toHaveLength(APP_EVENTS_WAITING)
    expect(waiting.at(-1)?.id).toBe("e0")
  })
})

describe("an engagement event (ENG2)", () => {
  const taken = {
    kind: "taken",
    pipeline: "topik",
    affordance: "routine-lens",
    surface: "apk",
    at: "2026-11-03T09:00:00.000Z",
  } as const

  it("waits beside the outcomes as exactly its kind's fields, under an id and the build", () => {
    expect(recordEngagement(taken, "42a72b958", "g1")).toBe(true)
    keepAppEvent(event("e1"))
    expect(appEventsWaiting().map((e) => e.family)).toEqual([
      "outcome",
      "engagement",
    ])
    expect(appEventsWaiting()[1]).toEqual({
      ...taken,
      family: "engagement",
      id: "g1",
      build: "42a72b958",
    })
  })

  it("is refused when the registry doesn't list it", () => {
    expect(
      recordEngagement({ ...taken, affordance: "no-such-thing" }, null, "g1")
    ).toBe(false)
    expect(appEventsWaiting()).toEqual([])
  })

  it("reads back by its shape alone, so one kept under an earlier registry still goes", () => {
    const kept = {
      ...taken,
      affordance: "since-retired",
      family: "engagement",
      id: "g1",
      build: null,
    }
    localStorage.setItem("some-ui:app-events", JSON.stringify([kept]))
    keepAppEvent(event("e1"))
    expect(appEventsWaiting().map((e) => e.id)).toEqual(["e1", "g1"])
  })

  it("keeps a way in and the entry its practice carries, as they were (RD3b)", () => {
    const left = {
      kind: "left",
      pipeline: "topik",
      affordance: "routine-read-aloud",
      surface: "apk",
      at: "2026-11-03T09:10:00.000Z",
      startedAt: "2026-11-03T09:00:00.000Z",
      place: "summary",
      entry: "w-1",
    } as const
    const entered = {
      kind: "entered",
      pipeline: "topik",
      affordance: "practice-entry",
      surface: "apk",
      at: "2026-11-03T08:59:00.000Z",
      entry: "w-1",
      route: "clock-offer",
      launch: "warm",
      offer: "2f1c9b7e-0a4d-4f6e-9b31-7d2a6c8e5f10",
    } as const
    expect(recordEngagement(left, null, "g1")).toBe(true)
    expect(recordEngagement(entered, null, "g2")).toBe(true)
    expect(appEventsWaiting()).toEqual([
      { ...entered, family: "engagement", id: "g2", build: null },
      { ...left, family: "engagement", id: "g1", build: null },
    ])
  })

  it("is not read back with a field outside its kind's", () => {
    const said = {
      ...taken,
      family: "engagement",
      id: "g1",
      build: null,
      words: "what I said",
    }
    localStorage.setItem("some-ui:app-events", JSON.stringify([said]))
    keepAppEvent(event("e1"))
    expect(appEventsWaiting().map((e) => e.id)).toEqual(["e1"])
  })
})
