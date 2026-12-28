/**
 * @vitest-environment jsdom
 *
 * NRB1 (#4281), as the app wires it: with the Practice lane watched, home's
 * notes of a session reach the screens that show them. The link alone is
 * stood in for: a phone paired and in front, and home's answer.
 */
import { withQueryClient } from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import { stopRecord } from "@/test-support/session-stop"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { shareAgentExport } from "@/lib/agent-export"
import type * as CopyKeys from "@/lib/home-link/copy-keys"
import type * as LogsRead from "@/lib/home-link/logs-read"
import type { Pairing } from "@/lib/home-link/model"
import { practiceLane } from "@/lib/home-link/practice"
import type { Asked } from "@/lib/home-link/while-busy"
import { reflections } from "@/lib/session-reflection"
import { cutShortStop, stopsFromHome } from "@/lib/session-stop"
import { ReflectPanel } from "@/components/reflection/reflect-panel"

const home = vi.hoisted(
  (): { notes: Record<string, unknown>; status: number } => ({
    notes: {},
    status: 200,
  })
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
      answer: { status: 200, body: '{"reflections":[]}' },
    }),
  askSessionNotes: (kind: string, after: number): Promise<Asked> => {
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

it("what home holds of a session is in the export, though none of it is on this phone (#4465)", async () => {
  const counts = { opens: 2, glances: 1, takenBack: 0, pickUps: 0 }
  home.notes.paths = { sessionId: "s1", ...counts }
  const none = {
    list: (): Promise<[]> => Promise.resolve([]),
    audio: (): Promise<null> => Promise.resolve(null),
  }
  await shareAgentExport(none)
  expect(JSON.parse(shared.context)).toMatchObject({
    fromHome: true,
    sessions: [
      {
        id: "s1",
        reflections: [{ kind: "answers", answers: { difficulty: "right" } }],
        paths: counts,
      },
    ],
    pathsWithoutSession: [],
    stops: [{ sessionId: "s1", reason: "call" }],
  })
  // None of it is this phone's own.
  expect(reflections.getSnapshot().kept).toEqual([])

  // Home doesn't give them just now: what was read is there, and it says so.
  home.status = 500
  await shareAgentExport(none)
  expect(JSON.parse(shared.context)).toMatchObject({
    fromHome: false,
    sessions: [{ reflections: [{ kind: "answers" }], paths: null }],
    stops: [{ sessionId: "s1" }],
  })

  // Of a session this phone doesn't list, nothing of home's (C3016).
  home.status = 200
  listed.ids = ["another"]
  await shareAgentExport(none)
  expect(JSON.parse(shared.context)).toMatchObject({
    fromHome: true,
    sessions: [{ id: "another", reflections: [], paths: null }],
    reflectionsWithoutSession: [],
    pathsWithoutSession: [],
    stops: [],
  })
})
