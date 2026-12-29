/**
 * @vitest-environment jsdom
 */

import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import type { Soundbite } from "@some-ui/soundbites"
import type { Missing } from "@some-ui/voice-capture"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { AgentExportResult } from "@/lib/agent-export"
import { handOff, shareAgentExport } from "@/lib/agent-export"
import type { Reflection } from "@/lib/session-reflection"
import { reflections, SHARED_LIMIT } from "@/lib/session-reflection"
import { giveAnswers } from "@/lib/session-reflection/__tests__/give-answers"
import { storeEffect } from "@/lib/session-stop"

const written = vi.hoisted(() => new Map<string, string>())
const share = vi.hoisted(() =>
  vi.fn<(options: { files: Array<string> }) => Promise<unknown>>()
)
const removedAudio = vi.hoisted(() => vi.fn())
const audioRead = vi.hoisted(() => ({ fails: false }))

/** Home's audio by id; none for one it doesn't give. */
const fromHome = vi.hoisted(() => new Map<string, Blob>())
vi.mock("@/lib/home-link/voice-audio", () => ({
  askAudio: (id: string): Promise<Blob | null> =>
    Promise.resolve(fromHome.get(id) ?? null),
  homeHasNoSound: (): boolean => false,
}))
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: {
    rmdir: (): Promise<never> => Promise.reject(new Error("no such directory")),
    writeFile: ({
      path,
      data,
    }: {
      path: string
      data: string
    }): Promise<{ uri: string }> => {
      written.set(path, data)
      return Promise.resolve({ uri: `file:///cache/${path}` })
    },
  },
}))
vi.mock("@capacitor/share", () => ({ Share: { share } }))
const PRACTICE = vi.hoisted(() => ({
  version: 1,
  days: [{ day: "2026-10-10", reps: 30, sets: 3, practiceMs: 270_000 }],
  totals: { reps: 30, sets: 3, practiceMs: 270_000 },
}))
const FEEDBACK = vi.hoisted(() => ({
  tooEasy: null,
  tooManyRepeats: { at: "2026-10-10T09:00:00.000Z" },
}))
const LENS = vi.hoisted(() => ({
  entries: [{ session: "2026-10-10T08:00:00.000Z", line: "school-bus" }],
  sessions: [{ session: "2026-10-10T08:00:00.000Z", racing: false }],
}))
/** Which lens store each export read, in order. */
const lensReads = vi.hoisted((): Array<string> => [])
vi.mock("@some-ui/topik", () => ({
  readAloudPracticeRecord: (): typeof PRACTICE => PRACTICE,
  readAloudFeedbackForExport: (): typeof FEEDBACK => FEEDBACK,
  lensRecordForExport: (): typeof LENS => {
    lensReads.push("record")
    return LENS
  },
}))
const TAKE = {
  line: "school-bus",
  takenAt: 1_760_000_000_000,
  durationMs: 2_500,
  mimeType: "audio/webm",
}
vi.mock("@/lib/lens-takes", () => ({
  lensTakesForExport: (): Array<unknown> => {
    lensReads.push("takes")
    const here = (): Promise<Blob> => Promise.resolve(new Blob(["opus"]))
    return [
      { take: { ...TAKE, id: "take-one-aaaa" }, audio: here },
      {
        take: { ...TAKE, id: "take-two-bbbb" },
        audio: (): Promise<null> => Promise.resolve(null),
      },
      // The shelf failed: listed without a file.
      {
        take: { ...TAKE, id: "take-three-cc" },
        audio: (): Promise<never> => Promise.reject(new Error("idb")),
      },
      // A long line id: its file name is cut short, its entry keeps it whole.
      {
        take: { ...TAKE, line: "x".repeat(300), id: "take-four-dddd" },
        audio: here,
      },
    ]
  },
}))
const NOTE = {
  file: "t1-01",
  screen: "s15",
  prompt: "Tell it to a colleague.",
  rubric: ["one", "two"],
  ticks: ["one"],
  notedAt: 1_760_000_000_000,
}
vi.mock("@/lib/leetype-takes", () => ({
  leetypeTakesForExport: (): unknown => ({
    notes: [
      { ...NOTE, id: "note-aloud", take: "lt-take-1111", typed: null },
      { ...NOTE, id: "note-typed", take: null, typed: "on the bus" },
    ],
    takes: [
      {
        take: { ...TAKE, line: "t1-01#s15", id: "lt-take-1111" },
        audio: (): Promise<Blob> => Promise.resolve(new Blob(["opus"])),
      },
    ],
  }),
}))
/** Ids as `newSessionId` makes them: `session-`, then the random part. */
const S1 = vi.hoisted(() => "session-3f1c9a2e-8b7d-4e6f-a5c4-91d2e7b06a1f")
const S2 = vi.hoisted(() => "session-3f1c9a2e-8b7d-4e6f-a5c4-0c55d13a9b42")
/** Sessions listed after S1's, for a test that needs a second one. */
const moreSessions = vi.hoisted((): Array<unknown> => [])
// None has left this phone on its own.
vi.mock("@/lib/study-sessions/left", () => ({
  sessionsLeft: {
    every: (): Promise<Array<never>> => Promise.resolve([]),
  },
}))
vi.mock("@/lib/tenant/queries", () => ({
  sessionsKey: ["tenant", "sessions"],
  sessionKey: (id: string): ReadonlyArray<string> => ["tenant", "sessions", id],
  sessionsRepository: {
    list: (): Promise<Array<unknown>> =>
      Promise.resolve([
        sessionRecord({
          id: S1,
          name: "Morning Drama",
          status: "completed",
          completedAt: "2026-10-10T09:00:00.000Z",
          layout: undefined,
        }),
        ...moreSessions,
      ]),
  },
}))
vi.mock("@/lib/reflection-voice", async () => {
  const { reflections: store } = await import("@/lib/session-reflection")
  return {
    reflectionAudio: (): { get: (id: string) => Promise<Blob | null> } => ({
      get: (id: string): Promise<Blob | null> =>
        audioRead.fails
          ? Promise.reject(new Error("IndexedDB unavailable"))
          : Promise.resolve(id.startsWith("v") ? new Blob(["opus"]) : null),
    }),
    letGoReflections: (ids: ReadonlyArray<string>): boolean => {
      if (!store.letGo(ids)) return false
      removedAudio(ids)
      return true
    },
  }
})

const bite: Soundbite = {
  id: "b1",
  recordedAt: "2026-10-01T08:00:00.000Z",
  durationMs: 4000,
  mimeType: "audio/webm;codecs=opus",
  bytes: 4,
  context: {
    source: "reminder",
    lastSessionAt: null,
    openSessions: 0,
    timeZone: "Asia/Seoul",
  },
}
const soundbites = {
  list: (): Promise<Array<typeof bite>> => Promise.resolve([bite]),
  audio: (): Promise<Blob> =>
    Promise.resolve(new Blob(["opus"], { type: bite.mimeType })),
}

function reflection(
  id: string,
  sessionId: string,
  body: Reflection["body"],
  atMs: number | null = 252_000,
  createdAt = "2026-10-10T09:00:00.000Z"
): Reflection {
  return { id, sessionId, createdAt, atMs, body }
}

/** One export, and what it said it goes without as its sheet opened. */
async function exported(
  reader: Parameters<typeof shareAgentExport>[0]
): Promise<AgentExportResult & { missing: Missing | null }> {
  let missing: Missing | null = null
  const result = await shareAgentExport(reader, NOW, undefined, (said) => {
    missing = said
  })
  return { ...result, missing }
}

const NOW = (): Date => new Date("2026-10-11T00:00:00Z")

beforeEach(() => {
  // A failure is reported (`reportFailure`); the console line is not under test.
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  localStorage.clear()
  moreSessions.length = 0
  reflections.letGo(reflections.getSnapshot().kept.map((r) => r.id))
  written.clear()
  removedAudio.mockReset()
  audioRead.fails = false
  share.mockReset().mockResolvedValue({})
  reflections.keep(
    reflection("v1", S1, {
      kind: "voice",
      durationMs: 18_000,
      mimeType: "audio/webm;codecs=opus",
      bytes: 4,
    })
  )
  reflections.keep(
    reflection(
      "t1",
      S1,
      { kind: "text", text: "particles" },
      null,
      "2026-10-10T09:30:00.000Z"
    )
  )
  reflections.keep(
    reflection("t2", "gone-session", { kind: "text", text: "orphan" })
  )
})

describe("shareAgentExport", () => {
  it("carries a session's one-tap answers as given, without how home tells the session (C2928)", async () => {
    giveAnswers(S1, { worthwhile: "yes" }, null)
    reflections.nameAnswers(() => ({
      sessionCreatedAt: "2026-10-10T08:00:07.000Z",
      homeSessionIds: ["home-1"],
    }))
    await exported(soundbites)
    const said = written.get("agent-export/context.json")
    expect(said).toContain('"worthwhile"')
    expect(said).not.toContain("home-1")
    expect(said).not.toContain("2026-10-10T08:00:07")
  })

  it("shares context.json with each session's reflections nested, and every recording, keeping them once handed off (LG1)", async () => {
    seedStop(stopRecord(0, { reason: "focus", outcome: "done" }))
    storeEffect({ kind: "count", sessionId: S1, path: "opens" })
    storeEffect({ kind: "count", sessionId: "gone-session", path: "glances" })
    const { createSessionLogStore } = await import("@some-ui/leetype")
    const log = createSessionLogStore()
    const stamp = { session: "lt-1", at: "2026-10-10T10:00:00.000Z" }
    log.append({
      ...stamp,
      id: "lt-e1",
      type: "started",
      file: "t1-01",
      form: "full",
      declaredMinutes: 10,
    })
    log.append({
      ...stamp,
      id: "lt-e2",
      type: "picked",
      file: "t1-01",
      screen: "r1",
      option: "Reply only after fsync",
      ms: 8000,
      answer: { response: "correct", slow: false },
    })
    localStorage.setItem("leetype:ledger", '{"v":3,"rounds":[]}')

    const result = await shareAgentExport(soundbites, NOW)
    const { sent } = result

    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        files: [
          "file:///cache/agent-export/context.json",
          "file:///cache/agent-export/soundbite-b1.webm",
          "file:///cache/agent-export/lens-take-school-bus-take-one.webm",
          `file:///cache/agent-export/lens-take-${"x".repeat(48)}-take-fou.webm`,
          "file:///cache/agent-export/leetype-take-t1-01-s15-lt-take-.webm",
          "file:///cache/agent-export/2026-10-10_morning-drama_e7b06a1f_voice-04m12s-v1.webm",
        ],
      })
    )
    const context: unknown = JSON.parse(
      written.get("agent-export/context.json") ?? "null"
    )
    expect(context).toMatchObject({
      exportedAt: "2026-10-11T00:00:00.000Z",
      sessions: [
        {
          id: S1,
          reflections: [{ id: "v1" }, { id: "t1", text: "particles" }],
          paths: { opens: 1 },
        },
      ],
      // Paired with none.
      fromHome: null,
      reflectionsWithoutSession: [{ sessionId: "gone-session", id: "t2" }],
      pathsWithoutSession: [{ sessionId: "gone-session", glances: 1 }],
      stops: [{ sessionId: "session-1", reason: "focus" }],
      readAloudPractice: PRACTICE,
      readAloudFeedback: FEEDBACK,
      grammarLens: LENS,
      // A take whose audio could not be read is listed without a file.
      lensTakes: [
        { id: "take-one-aaaa", file: "lens-take-school-bus-take-one.webm" },
        { id: "take-two-bbbb", file: null },
        { id: "take-three-cc", file: null },
        {
          id: "take-four-dddd",
          line: "x".repeat(300),
          file: `lens-take-${"x".repeat(48)}-take-fou.webm`,
        },
      ],
      leetypeAnswers: [
        {
          id: "note-aloud",
          file: "t1-01",
          ticks: ["one"],
          audio: "leetype-take-t1-01-s15-lt-take-.webm",
        },
        { id: "note-typed", typed: "on the bus", audio: null },
      ],
      leetypeTakes: [
        { id: "lt-take-1111", audio: "leetype-take-t1-01-s15-lt-take-.webm" },
      ],
      // How each session went, and none of its events (#1923).
      leetypeSessions: [
        {
          session: "lt-1",
          file: "t1-01",
          ended: null,
          rounds: [{ screen: "r1", picked: "correct", solved: true }],
        },
      ],
      leetypeRoundLedger: { v: 3, rounds: [] },
      soundbites: [{ id: "b1", file: "soundbite-b1.webm" }],
    })
    expect(context).not.toHaveProperty(["leetypeSessions", 0, "events"])
    expect(context).not.toHaveProperty(["sessions", 0, "scenes"])
    expect(sent).toEqual(["t2", "v1", "t1"])
    expect(result.soundbites).toEqual(["b1"])
    expect(result.lens).toEqual(LENS.entries)
    expect(result.takes).toEqual(["take-one-aaaa", "take-four-dddd"])
    // The record first: a take kept in between stays with its rewritten entry.
    expect(lensReads.slice(-2)).toEqual(["record", "takes"])

    handOff(result.sent, NOW())
    expect(reflections.getSnapshot().kept.map((r) => r.id)).toEqual([
      "t2",
      "t1",
      "v1",
    ])
    expect(reflections.getSnapshot().shared.map((m) => m.sessionId)).toContain(
      S1
    )
  })

  it("marks a big share's newest sessions, whatever order it went in (SHM1)", () => {
    const ids = Array.from({ length: SHARED_LIMIT + 10 }, (_, n) => `big-${n}`)
    for (const id of ids)
      reflections.keep(reflection(id, `of-${id}`, { kind: "text", text: id }))
    // As the export lists them, the oldest first.
    handOff(ids, NOW())
    expect(reflections.getSnapshot().shared.map((m) => m.sessionId)).toEqual(
      ids
        .slice(-SHARED_LIMIT)
        .reverse()
        .map((id) => `of-${id}`)
    )
  })

  // AE1: a recording's file names its session apart from every other's.
  // Family: two sessions of one name finishing on one day, each id as
  // `newSessionId` makes it (`session-` and then its random part). The two
  // notes share their id's first 6 and their time, so only the base can
  // tell their files apart.
  it("names two same-named sessions' recordings of one day apart (AE1)", async () => {
    reflections.letGo(["v1", "t1", "t2"])
    moreSessions.push(
      sessionRecord({
        id: S2,
        name: "Morning Drama",
        status: "completed",
        completedAt: "2026-10-10T18:00:00.000Z",
        layout: undefined,
      })
    )
    const voice = {
      kind: "voice",
      durationMs: 9_000,
      mimeType: "audio/webm;codecs=opus",
      bytes: 4,
    } as const
    reflections.keep(reflection("voice-1", S1, voice))
    reflections.keep(reflection("voice-2", S2, voice))

    await shareAgentExport(soundbites, NOW)

    const files = share.mock.lastCall?.[0].files ?? []
    const bases = files
      .filter((f) => f.includes("_voice-"))
      .map((f) => f.slice(0, f.indexOf("_voice-")))
    expect(bases).toHaveLength(2)
    expect(new Set(bases).size).toBe(2)
  })

  it("shares soundbites alone when no reflection went out", async () => {
    reflections.letGo(["v1", "t1", "t2"])
    const result = await shareAgentExport(soundbites, NOW)
    expect(result).toMatchObject({ sent: [], soundbites: ["b1"] })
    expect(
      JSON.parse(written.get("agent-export/context.json") ?? "null")
    ).toMatchObject({ leetypeSessions: [], leetypeRoundLedger: null })
  })

  it("SHL1: counts a voice reflection neither this phone nor home gave, never as gone out", async () => {
    audioRead.fails = true

    const result = await exported(soundbites)

    expect(result.sent).not.toContain("v1")
    expect(result.sent).toEqual(expect.arrayContaining(["t1", "t2"]))
    // With the two lens takes this phone has no audio of.
    expect(result.missing).toEqual({ unreached: 3, none: 0, unread: 0 })

    for (const id of ["v1", "take-two-bbbb", "take-three-cc"])
      fromHome.set(id, new Blob(["home's"]))
    const whole = await exported(soundbites)
    expect(whole.sent).toContain("v1")
    fromHome.clear()
  })

  it("SHL1: marks a session shared only when each of its reflections went (#4321)", async () => {
    const markedShared = (): ReadonlyArray<string> =>
      reflections.getSnapshot().shared.map(({ sessionId }) => sessionId)
    const another = "written-since"
    // S1's spoken one goes with nothing: its written one alone went.
    audioRead.fails = true
    const partly = await exported(soundbites)
    expect(partly.sent).toContain("t1")
    handOff(partly.sent, NOW())
    expect(markedShared()).toEqual(["gone-session"])

    audioRead.fails = false
    const whole = await exported(soundbites)
    // Said after the copy was made: it didn't go.
    reflections.keep(reflection(another, S1, { kind: "text", text: "more" }))
    handOff(whole.sent, NOW())
    expect(markedShared()).toEqual(["gone-session"])
    // Gone, it holds its session back no more.
    reflections.letGo([another])
    handOff(whole.sent, NOW())
    expect(markedShared()).toContain(S1)
  })

  it("SHL1: marks a session shared whose spoken reflection was deleted for good: it has none to go", async () => {
    reflections.markOnHome(["v1"], NOW().toISOString())
    const { sent } = await exported(soundbites)
    handOff(sent, NOW())
    expect(reflections.getSnapshot().shared.map((m) => m.sessionId)).toContain(
      S1
    )
  })

  it("names no file for a recording whose audio is gone", async () => {
    await exported({
      ...soundbites,
      audio: (): Promise<null> => Promise.resolve(null),
    })

    expect(
      JSON.parse(written.get("agent-export/context.json") ?? "null")
    ).toMatchObject({ soundbites: [{ id: "b1", file: null }] })
  })

  it("fetches a recording that left this phone from home, and counts one home doesn't give, which didn't go (LG1, #4276)", async () => {
    const away = {
      ...soundbites,
      list: async (): Promise<Array<Soundbite>> =>
        (await soundbites.list()).map((bite) => ({
          ...bite,
          onHome: true as const,
        })),
      audio: (): Promise<null> => Promise.resolve(null),
    }
    const without = await exported(away)
    expect(without).toMatchObject({
      missing: { unreached: 3, none: 0, unread: 0 },
      soundbites: [],
    })

    fromHome.set("b1", new Blob(["home's"]))
    const whole = await exported(away)
    expect(whole).toMatchObject({
      missing: { unreached: 2, none: 0, unread: 0 },
      soundbites: ["b1"],
    })
    const files = share.mock.lastCall?.[0].files ?? []
    expect(files.some((f) => f.includes("soundbite-b1"))).toBe(true)
  })

  it("SHL1: asks home for a recording whose audio left once it was listed, and counts none it goes without as gone out", async () => {
    // Each row still reads as here: its audio left between the two reads.
    const leaving = {
      ...soundbites,
      audio: (): Promise<null> => Promise.resolve(null),
    }
    fromHome.clear()
    const without = await exported(leaving)
    expect(without.soundbites).toEqual([])
    // The bite, and the two lens takes this phone has no audio of.
    expect(without.missing).toEqual({ unreached: 3, none: 0, unread: 0 })

    for (const id of ["b1", "take-two-bbbb", "take-three-cc"])
      fromHome.set(id, new Blob(["home's"]))
    const whole = await exported(leaving)
    expect(whole.soundbites).toEqual(["b1"])
    expect(whole.takes).toHaveLength(4)
    expect(whole.missing).toEqual({ unreached: 0, none: 0, unread: 0 })
    fromHome.clear()
  })

  it("SHL1: shares the rest when a soundbite can't be read, and neither counts nor fetches one deleted for good", async () => {
    const broken = await exported({
      ...soundbites,
      audio: (): Promise<never> => Promise.reject(new Error("idb")),
    })
    expect(broken.outcome).toBe("shared")
    expect(broken.soundbites).toEqual([])
    expect(broken.missing).toEqual({ unreached: 3, none: 0, unread: 0 })

    const deleted = await exported({
      list: () =>
        Promise.resolve([{ ...bite, deletedAt: "2026-10-05T00:00:00.000Z" }]),
      audio: (): Promise<null> => Promise.resolve(null),
    })
    expect(deleted.soundbites).toEqual([])
    expect(deleted.missing).toEqual({ unreached: 2, none: 0, unread: 0 })
  })

  it("SHL1: says nothing of a share let go of before its sheet opened: no copy went", async () => {
    const said: Array<Missing> = []
    const going = new AbortController()
    const reader = {
      list: (): Promise<Array<Soundbite>> => {
        // Let go while it still gathers, as with home slow to answer.
        going.abort()
        return soundbites.list()
      },
      audio: soundbites.audio,
    }
    const shared = shareAgentExport(
      reader,
      NOW,
      { signal: going.signal, onSheet: () => undefined },
      (missing) => {
        said.push(missing)
      }
    )
    await expect(shared).rejects.toThrow()
    expect(said).toEqual([])
    expect(share).not.toHaveBeenCalled()
  })

  // Last: its sheet stays open, and holds the turn of any after it.
  it("SHL1: says what it goes without as the sheet opens, though the share is never heard back from", async () => {
    let opened: (() => void) | null = null
    share.mockImplementation(
      () =>
        new Promise(() => {
          opened?.()
        })
    )
    const said: Array<Missing> = []
    const sheet = new Promise<void>((resolve) => {
      opened = resolve
    })
    void shareAgentExport(soundbites, NOW, undefined, (missing) => {
      said.push(missing)
    })
    await sheet
    expect(said).toEqual([{ unreached: 2, none: 0, unread: 0 }])
  })
})
