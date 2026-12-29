/**
 * @vitest-environment jsdom
 *
 * NRB1 (#4281), as the app wires it: with the Practice lane watched, home's
 * notes of a session reach the screens that show them. The link alone is
 * stood in for: a phone paired and in front, and home's answer.
 */
import { withQueryClient } from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { shareAgentExport } from "@/lib/agent-export"
import type * as CopyKeys from "@/lib/home-link/copy-keys"
import type * as LogsRead from "@/lib/home-link/logs-read"
import type { Pairing } from "@/lib/home-link/model"
import { practiceLane } from "@/lib/home-link/practice"
import type { Asked } from "@/lib/home-link/while-busy"
import type { Reflection } from "@/lib/session-reflection"
import { REFLECTION_LIMIT, reflections } from "@/lib/session-reflection"
import { cutShortStop, stopsFromHome, storeEffect } from "@/lib/session-stop"
import { ReflectPanel } from "@/components/reflection/reflect-panel"

const home = vi.hoisted(
  (): {
    notes: Record<string, unknown>
    status: number
    written: Array<unknown>
    /** Runs once, as its counts are asked for: the last ask of an export. */
    asking: (() => void) | null
  } => ({ notes: {}, status: 200, written: [], asking: null })
)
const shared = vi.hoisted((): { context: string } => ({ context: "{}" }))
/** The sessions this phone lists. */
const listed = vi.hoisted((): { ids: Array<string> } => ({ ids: [] }))

vi.mock("@/lib/share-files", () => ({
  atSheet: (): undefined => undefined,
  shareFiles: (
    _name: string,
    _title: string,
    files: ReadonlyArray<{ data: string }>
  ): Promise<object> => {
    shared.context = files[0]?.data ?? "{}"
    return Promise.resolve({ status: "succeeded", value: "shared" })
  },
}))
vi.mock("@/lib/study-sessions/own", async (actual) => ({
  ...(await actual<object>()),
  ownStudySessions: (): Promise<object> =>
    Promise.resolve({
      sessions: listed.ids.map((id) => sessionRecord({ id })),
      lacking: 0,
    }),
}))

vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  pairing: (): Pairing => ({ kind: "paired", id: "p1" }),
}))
vi.mock("@/lib/home-link/logs-read", async (actual) => ({
  ...(await actual<typeof LogsRead>()),
  askReflections: (): Promise<Asked> =>
    Promise.resolve({
      kind: "answered",
      answer: {
        status: home.status,
        body: JSON.stringify({ reflections: home.written }),
      },
    }),
  askSessionNotes: (kind: string, after: number): Promise<Asked> => {
    if (kind === "paths") {
      home.asking?.()
      home.asking = null
    }
    const body = home.notes[kind]
    const entries =
      body === undefined || after >= 1
        ? []
        : [
            {
              key: "k",
              revision: 1,
              body,
              writtenAt: "2026-12-20T09:00:00.000Z",
            },
          ]
    return Promise.resolve({
      kind: "answered",
      answer: {
        status: home.status,
        body: JSON.stringify({
          entries,
          next: entries.length === 0 ? after : 1,
          more: false,
        }),
      },
    })
  },
}))
vi.mock("@/lib/home-link/phone-copy", async (): Promise<unknown> => {
  const { COPIES } = await import("@/lib/home-link/copy-keys")
  return {
    phoneCopy: (kind: keyof typeof CopyKeys.COPIES): unknown => ({
      key: COPIES[kind].key,
      storage: (): Storage => localStorage,
      inFront: (): boolean => true,
      pairing: (): Pairing => ({ kind: "paired", id: "p1" }),
      watchPairing: (): (() => void) => () => undefined,
    }),
  }
})
vi.mock("@/components/reflection/device-reflection-voice", () => ({
  DeviceReflectionVoice: (): null => null,
}))

let unwatch = (): void => undefined
beforeEach(() => {
  localStorage.clear()
  home.status = 200
  home.written = []
  listed.ids = ["s1"]
  const { stoppedAt: _now, ...stop } = stopRecord(0, {
    sessionId: "s1",
    outcome: "done",
    reason: "call",
  })
  home.notes = {
    stop: { ...stop, stoppedAt: "2026-12-20T09:00:00.000Z" },
    answers: {
      id: "theirs",
      sessionId: "s1",
      createdAt: "2026-12-20T09:00:00.000Z",
      atMs: null,
      answers: { difficulty: "right" },
    },
  }
  unwatch = practiceLane.subscribe(() => undefined)
})
afterEach(() => {
  cleanup()
  unwatch()
  vi.restoreAllMocks()
})

it("the other phone's stop reaches a screen that shows one", async () => {
  const stop = stopsFromHome.watch()
  await vi.waitFor(() => {
    expect(cutShortStop({ id: "s1", finalElapsedMs: 738_000 })?.reason).toBe(
      "call"
    )
  })
  stop()
})

it("the other phone's answers show pressed on the panel, are added to, and leave it as they are let go", async () => {
  vi.stubGlobal("confirm", () => true)
  render(withQueryClient(<ReflectPanel sessionId="s1" atMs={null} />))
  const chip = (name: string): string | null =>
    screen.getByRole("button", { name }).getAttribute("aria-pressed")
  await vi.waitFor(() => {
    expect(chip("Right")).toBe("true")
  })
  expect(reflections.getSnapshot().kept).toEqual([])

  fireEvent.click(screen.getByRole("button", { name: "Keen" }))
  expect(chip("Right")).toBe("true")
  expect(chip("Keen")).toBe("true")
  expect(reflections.getSnapshot().kept).toMatchObject([
    { body: { answers: { difficulty: "right", enthusiasm: "keen" } } },
  ])

  act(() => {
    fireEvent.click(screen.getByRole("button", { name: /let go/i }))
  })
  expect(chip("Right")).toBe("false")
  expect(chip("Keen")).toBe("false")
})

describe("the study-context export (SEX1, #4465)", () => {
  const COUNTS = { opens: 2, glances: 1, takenBack: 0, pickUps: 0 }
  const GAVE = { reflections: true, stopsAndAnswers: true, counts: true }
  const written = (id: string, sessionId: string, n = 0): Reflection => ({
    id,
    sessionId,
    createdAt: new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString(),
    atMs: null,
    body: { kind: "text", text: id },
  })
  /** What it says, and whether the screen is told that it lacks some. */
  const exported = async (): Promise<unknown> => {
    await shareAgentExport({
      list: (): Promise<[]> => Promise.resolve([]),
      audio: (): Promise<null> => Promise.resolve(null),
    })
    return JSON.parse(shared.context)
  }

  it("has what home holds of a session, though none of it is on this phone, and says where home didn't give it", async () => {
    home.notes.paths = { sessionId: "s1", ...COUNTS }
    home.written = [written("w", "s1")]
    expect(await exported()).toMatchObject({
      fromHome: GAVE,
      sessions: [
        {
          id: "s1",
          reflections: expect.arrayContaining([
            expect.objectContaining({ answers: { difficulty: "right" } }),
            expect.objectContaining({ text: "w" }),
          ]),
          paths: COUNTS,
        },
      ],
      pathsWithoutSession: [],
      stops: [{ sessionId: "s1", reason: "call" }],
    })
    // None of it is this phone's own.
    expect(reflections.getSnapshot().kept).toEqual([])

    // Home doesn't give them just now: what was read is there.
    home.status = 500
    expect(await exported()).toMatchObject({
      fromHome: { reflections: false, stopsAndAnswers: false, counts: false },
      sessions: [{ paths: null }],
      stops: [{ sessionId: "s1" }],
    })
  })

  it("has nothing of home's on a session this phone doesn't list, but its own (C3016)", async () => {
    home.notes.paths = { sessionId: "s1", ...COUNTS }
    home.written = [written("w", "s1")]
    listed.ids = ["another"]
    reflections.keep(written("mine", "gone"))
    expect(await exported()).toMatchObject({
      fromHome: GAVE,
      sessions: [{ id: "another", reflections: [], paths: null }],
      reflectionsWithoutSession: [{ sessionId: "gone", text: "mine" }],
      pathsWithoutSession: [],
      stops: [],
    })
  })

  it("puts what the other phone noted by home's id for a session under the one listed here, once", async () => {
    listed.ids = ["ours"]
    seedStop(
      stopRecord(0, {
        sessionId: "ours",
        homeSessionIds: ["s1"],
        outcome: "done",
        reason: "focus",
      })
    )
    storeEffect({ kind: "count", sessionId: "ours", path: "opens" })
    home.notes.paths = { sessionId: "s1", ...COUNTS }
    home.written = [written("w", "s1")]
    const said = await exported()
    expect(said).toMatchObject({
      sessions: [
        {
          id: "ours",
          reflections: [{ kind: "answers" }, { text: "w" }],
          // This phone's own count.
          paths: { opens: 1 },
        },
      ],
      reflectionsWithoutSession: [],
      pathsWithoutSession: [],
    })
    expect(said).toHaveProperty(
      "stops",
      expect.arrayContaining([
        expect.objectContaining({ sessionId: "ours", reason: "focus" }),
        expect.objectContaining({ sessionId: "ours", reason: "call" }),
      ])
    )
  })

  it("has a written one that leaves this phone as the export is made, but not one let go then", async () => {
    for (let n = 0; n < REFLECTION_LIMIT + 2; n += 1)
      reflections.keep(written(`t${String(n)}`, "s1", n))
    home.written = reflections.getSnapshot().kept.slice()
    home.asking = (): void => {
      reflections.trimOffline(new Set(["t0", "t1"]))
      reflections.letGo(["t5"])
    }
    const said = JSON.stringify(await exported())
    expect(reflections.getSnapshot().kept.map(({ id }) => id)).not.toContain(
      "t0"
    )
    expect(said).toContain('"text":"t0"')
    expect(said).not.toContain('"text":"t5"')
  })
})
