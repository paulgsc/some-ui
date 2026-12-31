/**
 * A week of Rust Rounds as the phone shows it (RR13), on the `/2` sample
 * week (Tallowbrook) with a take per point (RR24): its brief, then each
 * ticket's flow, read, academy, an exercise and voice (RR25, RR29), for
 * `../rust-week-fit.spec.ts`, which walks it by its own buttons. What it
 * keeps is in memory, so each load opens the week afresh; the microphone
 * is the simulated one, at rest, and home is near.
 */
import type { JSX } from "react"
import { useState } from "react"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { RustWeekPorts, WorkPorts } from "@some-ui/rust-rounds"
import {
  createWorkTracker,
  RustWeek,
  TALLOWBROOK_HELD,
  weeksSent,
  workSpans,
} from "@some-ui/rust-rounds"
import { ONE_TAKE } from "@some-ui/voice-capture"
import { simulatedPattern } from "@some-ui/voice-capture/testing"

/**
 * The sample week, its first ticket with a reading at each place one can be
 * (RR39): the ticket, a fork and an academy step.
 */
const WEEK: NonNullable<RustWeekPorts["week"]> = {
  ...TALLOWBROOK_HELD,
  week: {
    ...TALLOWBROOK_HELD.week,
    tickets: TALLOWBROOK_HELD.week.tickets.map((ticket, i) =>
      i === 0
        ? {
            ...ticket,
            readings: [
              { kind: "ticket" as const },
              { kind: "fork" as const, fork: 1 },
              { kind: "academy" as const, item: 1 },
            ].map((place, at) => ({
              for: place,
              source: "ownership-paper" as const,
              what: "What the borrow checker keeps count of",
              part: "The abstract, from its second sentence",
              why: "It names the permissions a move or a borrow takes away, which each option here turns on.",
              minutes: 2,
              url: "https://arxiv.org/abs/2309.04134",
              chapter: `tb-101-${at + 1}`,
            })),
          }
        : ticket
    ),
  },
}

/** The week before, with a thought said on its Sunday, answered on Monday. */
const LAST_WEEK: NonNullable<RustWeekPorts["week"]> = {
  ...WEEK,
  week: { ...WEEK.week, id: "2026-w46", opens: "2026-11-09T00:00:00-08:00" },
}
const LAST_THOUGHT = `${LAST_WEEK.week.id}:TB-101:reading:1:2026-11-15T22:10:00.000Z`

/** Its readings as published: each shape a passage draws, in and out. */
const READINGS = {
  schema: "some-ui.rust-readings/1",
  week: WEEK.week.id,
  chapters: [1, 2, 3].map((n) => ({
    id: `tb-101-${n}`,
    what: "What the borrow checker keeps count of",
    passage: [
      {
        kind: "text",
        text: "A path like `queue[i].address` has permissions, which a use of it can take away:",
        depth: 0,
      },
      {
        kind: "item",
        mark: "1.",
        text: "Reading, while it is borrowed.",
        depth: 0,
      },
      {
        kind: "item",
        mark: "•",
        text: "Writing, while anyone looks.",
        depth: 1,
      },
      {
        kind: "code",
        code: "let to: &String = &queue[i].address; // a line wider than a phone",
        depth: 1,
      },
    ],
    credit:
      "A sample. By nobody, under no terms (https://example.com/a-long-address-with-nowhere-to-break-it).",
    url: "https://arxiv.org/abs/2309.04134",
    plain: ["In short: ask who may still use it, and for how long."],
  })),
}

/** Midweek, while the sample week is open. */
const NOW = Date.parse("2026-11-19T18:00:00Z")

/** A reply of two paragraphs, one with code wider than a phone. */
const REPLY = [
  "Yes: a move takes every permission from the path it moves out of, so nothing may read it after.",
  "The paper's word for what is left is none at all: `let to: &String = &queue[i].address;` only borrows, so the queue keeps the string once `to` is last used.",
]

function fixturePorts(): RustWeekPorts {
  const asked: Array<string> = []
  const { pattern, store } = simulatedPattern({
    options: { ...ONE_TAKE, send: "on-confirm" },
    seed: [
      {
        id: "last-week",
        answers: LAST_THOUGHT,
        durationMs: 9_000,
        recordedAt: "2026-11-15T22:10:09.000Z",
        standing: "current",
        kept: { place: "home", since: null },
      },
    ],
  })
  return {
    week: WEEK,
    lastWeek: LAST_WEEK,
    takes: {
      pattern,
      takes: { getSnapshot: store.getSnapshot, subscribe: store.subscribe },
      discard: store.discard,
      drop: store.drop,
      release: store.release,
    },
    storage: inMemoryStorage(),
    home: { reach: () => "near", subscribe: () => (): void => undefined },
    heard: () => Promise.resolve({ kind: "notYet" }),
    homeHolds: () => "notHeld",
    onHomeHolds: () => (): void => undefined,
    // It ticks, so each thought is said at a moment of its own.
    now: () => NOW + Math.floor(performance.now()),
    newId: () => "fit",
    onVisibility: (listener) => {
      listener(false)
      return (): void => undefined
    },
    engage: () => undefined,
    perPoint: true,
    reflections: true,
    askReadings: () => Promise.resolve({ kind: "file", body: READINGS }),
    askRoutine: (ask): boolean => {
      asked.push(ask.ref)
      return true
    },
    // The first thought is replied to, and any other couldn't be made out.
    askReplies: (week) =>
      Promise.resolve({
        kind: "read",
        body: {
          week,
          replies: (week === WEEK.week.id
            ? asked.filter((ref) => ref !== LAST_THOUGHT)
            : [LAST_THOUGHT]
          ).map((ref, at) => ({
            ref,
            at: "2026-11-20T14:03:00.000Z",
            ...(at === 0
              ? { outcome: "replied", reply: REPLY }
              : { outcome: "refused" }),
          })),
        },
      }),
    verdicts: false,
  }
}

/** The tracker idle, and work the owner's desk measured on two exercises (RR43). */
function deskWork(): WorkPorts {
  const none = (): (() => void) => () => undefined
  const stretch = (
    exercise: number,
    seconds: number,
    done: boolean
  ): ReturnType<WorkPorts["spansOf"]>["desk"][number] => ({
    id: `desk-${String(exercise)}`,
    week: WEEK.week.id,
    ticket: "TB-101",
    exercise,
    at: new Date(NOW - exercise * 86_400_000).toISOString(),
    seconds,
    done,
  })
  return {
    tracker: createWorkTracker({
      record: workSpans(inMemoryStorage()),
      homeOpen: () => null,
      onHome: none,
      atHome: () => "held",
      send: () => undefined,
      now: () => NOW,
      newId: () => "fit",
      device: "Phone",
      onVisibility: none,
      after: none,
    }),
    spansOf: () => ({
      phone: [],
      home: [],
      desk: [stretch(2, 5 * 3600 + 2520, true), stretch(3, 40, false)],
      refused: () => false,
    }),
    revision: () => 0,
    onChange: none,
  }
}

export const RustWeekFixture = (): JSX.Element => {
  const [ports] = useState(() => ({ ...fixturePorts(), work: deskWork() }))
  return <RustWeek ports={ports} />
}

/** The brief of a week sent, while the phone still reads its pairing (PO1). */
function checkingPorts(): RustWeekPorts {
  const ports = fixturePorts()
  weeksSent(ports.storage).keep(() => [
    {
      week: WEEK.week.id,
      at: "2026-11-18T22:58:00.000Z",
      answers: [],
      passed: [],
    },
  ])
  return { ...ports, homeHolds: () => "unread" }
}

export const RustWeekCheckingFixture = (): JSX.Element => {
  const [ports] = useState(checkingPorts)
  return <RustWeek ports={ports} />
}
