/**
 * @vitest-environment jsdom
 *
 * NRB1 (#4281), as the app wires it: with the Practice lane watched, home's
 * notes of a session reach the screens that show them. The link alone is
 * stood in for: a phone paired and in front, and home's answer.
 */
import { queryClient } from "@/providers/tanstack-query"
import { withQueryClient } from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { shareAgentExport } from "@/lib/agent-export"
import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import type * as HomeLinkIndex from "@/lib/home-link"
import type { HomeLink } from "@/lib/home-link"
import type * as CopyKeys from "@/lib/home-link/copy-keys"
import type * as LogsRead from "@/lib/home-link/logs-read"
import type { Pairing } from "@/lib/home-link/model"
import { practiceLane } from "@/lib/home-link/practice"
import type { Asked } from "@/lib/home-link/while-busy"
import type { Reflection } from "@/lib/session-reflection"
import { REFLECTION_LIMIT, reflections } from "@/lib/session-reflection"
import { cutShortStop, stopsFromHome, storeEffect } from "@/lib/session-stop"
import { fromHomeAs } from "@/lib/study-sessions/at-home"
import { sessionsLeftKey } from "@/lib/study-sessions/keys"
import { RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { sessionsKey } from "@/lib/tenant/queries"
import { ReflectPanel } from "@/components/reflection/reflect-panel"

const home = vi.hoisted(
  (): {
    notes: Record<string, unknown>
    status: number
    written: Array<unknown>
    /** Runs once, as its counts are asked for: the last ask of an export. */
    asking: (() => void) | null
    /** The link holds its own asks after home didn't answer (AW1). */
    isHeld: boolean
    /** Where its notes stand in the order written: later each test, past what the one copy has read. */
    at: number
    /** Whether the app is in front. */
    isInFront: boolean
  } => ({
    notes: {},
    status: 200,
    written: [],
    asking: null,
    isHeld: false,
    at: 0,
    isInFront: true,
  })
)
const shared = vi.hoisted((): { context: string } => ({ context: "{}" }))
/** The sessions this phone lists. */
const listed = vi.hoisted((): { ids: Array<string>; left: boolean } => ({
  ids: [],
  // Each of them has left the phone for home, which has it as `s1`.
  left: false,
}))

vi.mock("@/lib/share-files", () => ({
  atSheet: (_wait: unknown, onSheet: () => void): object => ({ onSheet }),
  shareFiles: (
    _name: string,
    _title: string,
    files: ReadonlyArray<{ data: string }>,
    wait: { onSheet: () => void }
  ): Promise<object> => {
    wait.onSheet()
    shared.context = files[0]?.data ?? "{}"
    return Promise.resolve({ status: "succeeded", value: "shared" })
  },
}))
vi.mock("@/lib/study-sessions/own", async (actual) => ({
  ...(await actual<object>()),
  ownStudySessions: (): Promise<object> =>
    Promise.resolve({
      sessions: listed.ids.map((id) =>
        listed.left
          ? fromHomeAs(sessionRecord({ id }), { homeId: "s1", isLine: true })
          : sessionRecord({ id })
      ),
      lacking: 0,
    }),
}))

vi.mock("@/lib/home-link", async (actual) => {
  const real = await actual<typeof HomeLinkIndex>()
  return {
    ...real,
    pairing: (): Pairing => ({ kind: "paired", id: "p1" }),
    homeLink: (): HomeLink => ({
      ...real.homeLink(),
      lookAgain: (): void => {
        home.isHeld = false
      },
    }),
  }
})
vi.mock("@/lib/home-link/logs-read", async (actual) => ({
  ...(await actual<typeof LogsRead>()),
  askReflections: (): Promise<Asked> =>
    Promise.resolve(
      home.isHeld
        ? { kind: "unreachable" }
        : {
            kind: "answered",
            answer: {
              status: home.status,
              body: JSON.stringify({ reflections: home.written }),
            },
          }
    ),
  askSessionNotes: (kind: string, after: number): Promise<Asked> => {
    if (home.isHeld) return Promise.resolve({ kind: "unreachable" })
    if (kind === "paths") {
      home.asking?.()
      home.asking = null
    }
    const body = home.notes[kind]
    const entries =
      body === undefined || after >= home.at
        ? []
        : [
            {
              key: "k",
              revision: home.at,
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
          next: entries.length === 0 ? after : home.at,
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
      inFront: (): boolean => home.isInFront,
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
  home.at += 1
  home.status = 200
  home.written = []
  home.isHeld = false
  home.isInFront = true
  listed.ids = ["s1"]
  listed.left = false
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

it("answers given on a session that left this phone go home by home's id for it too, so the other phone shows them (SOL1)", () => {
  queryClient.setQueryData(sessionsKey, [])
  const createdAt = "2026-12-01T09:00:00.000Z"
  queryClient.setQueryData(sessionsLeftKey, [
    { id: "ours", homeId: "s1", createdAt },
  ])
  reflections.answer("ours", "enthusiasm", "keen", null)
  expect(reflections.getSnapshot().kept).toMatchObject([
    { sessionId: "ours", sessionCreatedAt: createdAt, homeSessionIds: ["s1"] },
  ])
  queryClient.removeQueries({ queryKey: sessionsKey })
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
  /** What the file says; `isShort`, that the screen is told it lacks some of home's notes. */
  const exported = async (): Promise<unknown> => {
    let isShort: boolean | null = null
    await shareAgentExport(
      {
        list: (): Promise<[]> => Promise.resolve([]),
        audio: (): Promise<null> => Promise.resolve(null),
      },
      undefined,
      undefined,
      (_, lacksNotes) => {
        isShort = lacksNotes
      }
    )
    return { ...JSON.parse(shared.context), isShort }
  }

  it("has what home holds of a session, though none of it is on this phone, and says where home didn't give it", async () => {
    home.notes.paths = { sessionId: "s1", ...COUNTS }
    home.written = [written("w", "s1")]
    expect(await exported()).toMatchObject({
      isShort: false,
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
      isShort: true,
      fromHome: { reflections: false, stopsAndAnswers: false, counts: false },
      sessions: [{ paths: null }],
      stops: [{ sessionId: "s1" }],
    })
  })

  it("says home gave none of it where the app went to the background as it was made, though it was read before", async () => {
    home.notes.paths = { sessionId: "s1", ...COUNTS }
    expect(await exported()).toMatchObject({ isShort: false, fromHome: GAVE })
    home.written = [written("newer", "s1")]
    home.isInFront = false
    const said = await exported()
    expect(said).toMatchObject({
      isShort: true,
      fromHome: { reflections: false, stopsAndAnswers: false, counts: false },
      // As last read.
      stops: [{ sessionId: "s1", reason: "call" }],
    })
    expect(JSON.stringify(said)).not.toContain('"text":"newer"')
  })

  it("has each once that is both here and at home", async () => {
    const mine = stopRecord(0, { sessionId: "s1", outcome: "done" })
    seedStop(mine)
    reflections.keep(written("both", "s1"))
    reflections.answer("s1", "difficulty", "too-easy", null)
    storeEffect({ kind: "count", sessionId: "s1", path: "opens" })
    const [answers] = reflections
      .answerSets()
      .given.map(({ body, ...set }) => ({
        ...set,
        answers: body.kind === "answers" ? body.answers : {},
      }))
    home.notes = {
      stop: { ...mine },
      answers: { ...answers },
      paths: { sessionId: "s1", ...COUNTS },
    }
    home.written = [written("both", "s1")]
    const said = await exported()
    const times = (part: string): number =>
      JSON.stringify(said).split(part).length - 1
    expect(times(`"stoppedAt":"${mine.stoppedAt}"`)).toBe(1)
    expect(times('"text":"both"')).toBe(1)
    expect(times('"kind":"answers"')).toBe(1)
    expect(said).toMatchObject({ sessions: [{ paths: { opens: 1 } }] })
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

  it("has one set of answers a session, this phone's just given, where only the copy receipt knows home's id for it", async () => {
    listed.ids = ["ours"]
    const receipt = { ours: [{ remoteId: "s1", complete: true }] }
    localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
    home.written = [written("w", "s1")]
    // Home's, shown by its own id there, before any is given here.
    expect(await exported()).toMatchObject({
      sessions: [{ reflections: [{ kind: "answers" }, { text: "w" }] }],
    })
    reflections.answer("ours", "difficulty", "too-easy", null)
    const said = await exported()
    expect(said).toMatchObject({
      sessions: [
        {
          id: "ours",
          reflections: expect.arrayContaining([
            expect.objectContaining({ answers: { difficulty: "too-easy" } }),
          ]),
        },
      ],
    })
    expect(JSON.stringify(said)).not.toContain('"difficulty":"right"')
  })

  it("has one set of answers a session on a phone too full to keep home's id beside them", async () => {
    listed.ids = ["ours"]
    const receipt = { ours: [{ remoteId: "s1", complete: true }] }
    localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
    // Home's is shown already as this phone's own is given.
    await exported()
    reflections.answer("ours", "difficulty", "too-easy", null)
    fillStorage()
    const said = JSON.stringify(await exported())
    vi.restoreAllMocks()
    expect(said.match(/"kind":"answers"/g)).toHaveLength(1)
    expect(said).toContain('"difficulty":"too-easy"')
  })

  it("has no answers of a session whose were taken back here, where only the copy receipt knows home's id for it", async () => {
    listed.ids = ["ours"]
    const receipt = { ours: [{ remoteId: "s1", complete: true }] }
    localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
    await exported()
    reflections.answer("ours", "difficulty", "too-easy", null)
    expect(reflections.answer("ours", "difficulty", null, null)).toBe("kept")
    expect(JSON.stringify(await exported())).not.toContain('"kind":"answers"')
  })

  it("puts what the other phone noted under a session that left this phone, whose receipt went with it (SOL1)", async () => {
    listed.ids = ["ours"]
    listed.left = true
    home.notes.paths = { sessionId: "s1", ...COUNTS }
    home.written = [written("w", "s1")]
    expect(await exported()).toMatchObject({
      sessions: [
        {
          id: "ours",
          reflections: [{ kind: "answers" }, { text: "w" }],
          paths: COUNTS,
        },
      ],
      stops: [{ sessionId: "ours", reason: "call" }],
      reflectionsWithoutSession: [],
      pathsWithoutSession: [],
      isShort: false,
    })
  })

  it("has one set of a session it lists by both its ids", async () => {
    listed.ids = ["ours", "s1"]
    const receipt = { ours: [{ remoteId: "s1", complete: true }] }
    localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
    reflections.answer("ours", "difficulty", "too-easy", null)
    const said = JSON.stringify(await exported())
    expect(said.match(/"kind":"answers"/g)).toHaveLength(1)
    expect(said).toContain('"difficulty":"too-easy"')
  })

  it("has the count this phone counted last, of a session it counted under two ids", async () => {
    listed.ids = ["ours"]
    const receipt = { ours: [{ remoteId: "s1", complete: true }] }
    localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
    storeEffect({ kind: "count", sessionId: "s1", path: "opens" })
    storeEffect({ kind: "count", sessionId: "ours", path: "opens" })
    storeEffect({ kind: "count", sessionId: "ours", path: "opens" })
    expect(await exported()).toMatchObject({
      sessions: [{ id: "ours", paths: { opens: 2 } }],
      pathsWithoutSession: [],
    })
  })

  it("asks home though the link holds its own asks after a silence, since the person asked", async () => {
    home.isHeld = true
    expect(await exported()).toMatchObject({
      isShort: false,
      fromHome: GAVE,
      stops: [{ sessionId: "s1" }],
    })
  })

  it("goes without a row of home's it can't read the session of, and still goes", async () => {
    home.notes.paths = { sessionId: "s1", ...COUNTS, homeSessionIds: null }
    expect(await exported()).toMatchObject({ sessions: [{ paths: null }] })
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
