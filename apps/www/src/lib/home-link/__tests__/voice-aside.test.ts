/**
 * @vitest-environment jsdom
 *
 * MIC2 (D3 on epic #2368): a voice note the owner let go on the phone gets
 * home's set-aside mark once home holds it, through one path over every
 * store that goes home (`../voice-candidates`), whatever store keeps
 * it. Home's 404 leaves the mark owed for the next run, a run after the mark
 * was taken sends nothing, a Redo's earlier take owes none, and a soundbite
 * home already holds that is then set aside gets its mark too (Codex on
 * #2441).
 */
import type { HomeCall } from "@some-ui/core-utils"
import type { Soundbite } from "@some-ui/soundbites"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { BlobShelf } from "@some-ui/voice-capture"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link/model"
import type { Serves } from "@/lib/home-link/serves-model"
import { goingNow, setAsidePath } from "@/lib/home-link/set-aside"
import { storesRead } from "@/lib/home-link/voice-candidates"
import { copyRunning, copySoon } from "@/lib/home-link/voice-copy"
import { landed, letGoAt } from "@/lib/home-link/voice-marks-owed"
import { asideAt, lensNote, soundbiteNote } from "@/lib/home-link/voice-out"
import { sendVoice } from "@/lib/home-link/voice-run"
import { watchVoiceNotes } from "@/lib/home-link/voice-watch"
import type { JobsState, VoiceNote } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"
import type { KeptSceneNote } from "@/lib/scene-voice"
import type { Reflection } from "@/lib/session-reflection/policy"
import type { Take } from "@/lib/takes-desk"
import { ASIDE_OWED_MAX, INITIAL_VOICE_HOME } from "@/lib/voice-home/model"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"
import { setAsideOwing, voiceMarks } from "@/lib/voice-marks"

/** The pairing a run goes under. */
const AT_PAIRING = { pairing: "pairing-1" }

/** A note's audio, and a takes desk over `takes`, as the voice lane reads them. */
const { AUDIO, desk } = vi.hoisted(() => {
  const audio = (): Promise<Blob | null> => Promise.resolve(new Blob(["a"]))
  return {
    AUDIO: audio,
    desk: (takes: () => ReadonlyArray<unknown>): unknown => ({
      kept: takes,
      audio,
      keptWhere: (): void => undefined,
      letGo: (): Promise<void> => Promise.resolve(),
      audioFrom: (): void => undefined,
      phone: () => ({
        subscribe: () => (): void => undefined,
        takes: { subscribe: () => (): void => undefined },
      }),
    }),
  }
})

/** What each store keeps, as the test sets it. */
const fakes = vi.hoisted(
  (): {
    home: VoiceHome | null
    reflections: Array<Reflection>
    jobs: JobsState | null
    bites: Array<Soundbite>
    lens: Array<Take>
    leetype: Array<Take>
    rust: Array<Take>
    week: Array<Take>
    /** What home last said of this build. */
    serves: Serves | null
    library: Array<Take>
    bundle: Array<Take>
    redo: Array<Take>
    scene: Array<KeptSceneNote>
    paired: boolean
    /** Who listens to the home link, told when the pairing moves (`pair`). */
    linked: Set<() => void>
    /** Whether the soundbites page has handed its store in this launch. */
    bitesHanded: boolean
    /** Whether their store takes some milliseconds to read, as a device's does. */
    bitesSlow: boolean
  } => ({
    home: null,
    reflections: [],
    jobs: null,
    bites: [],
    lens: [],
    leetype: [],
    rust: [],
    week: [],
    serves: "fits",
    library: [],
    bundle: [],
    redo: [],
    scene: [],
    paired: true,
    linked: new Set(),
    bitesHanded: true,
    bitesSlow: false,
  })
)

vi.mock("@/lib/home-link/serves-now", () => ({
  servesNow: (): Serves | null => fakes.serves,
  onServes: () => (): void => undefined,
  onHomeVersion: () => (): void => undefined,
}))
// The server this build knows takes a note with its mark.
vi.mock("@some-ui/server-routes", async (actual) => ({
  ...(await actual<object>()),
  SERVER_CONTRACT_EPOCH: 53,
}))
// The conveyor's moves (CONVEYOR1) are `../take-stations`' to test: none owed here.
vi.mock("@/lib/take-conveyor", () => ({
  takeConveyor: (): object => ({
    port: { due: (): ReadonlyArray<never> => [], answered: vi.fn() },
  }),
}))

vi.mock("@/lib/session-reflection", () => ({
  reflections: {
    getSnapshot: (): unknown => ({ kept: fakes.reflections }),
    subscribe: () => (): void => undefined,
  },
}))
vi.mock("@/lib/reflection-voice", () => ({
  reflectionAudio: (): unknown => ({ get: AUDIO }),
  reflectionNotesKept: (): void => undefined,
  reflectionAudioFrom: (): void => undefined,
  reflectionsLeaving: {
    letGo: (): Promise<void> => Promise.resolve(),
    letGoDeleted: (): Promise<void> => Promise.resolve(),
  },
}))
vi.mock("@/lib/jobs", () => ({
  phoneJobs: (): unknown => ({
    getSnapshot: () => ({ state: fakes.jobs }),
    subscribe: () => (): void => undefined,
    letGo: (): void => undefined,
  }),
  jobVoiceAudio: (): unknown => ({ get: AUDIO }),
}))
vi.mock("@/lib/soundbite-keeping", () => ({
  soundbiteKeeping: (): unknown =>
    fakes.bitesHanded
      ? {
          store: {
            list: async (): Promise<Array<Soundbite>> => {
              if (fakes.bitesSlow)
                await new Promise((resolve) => setTimeout(resolve, 5))
              return fakes.bites
            },
            audio: AUDIO,
            subscribe: () => (): void => undefined,
            letGoOnHome: (): Promise<void> => Promise.resolve(),
          },
          atHome: (): void => undefined,
          keptWhere: (): void => undefined,
          audioFrom: (): void => undefined,
        }
      : null,
  onSoundbitesKept: () => (): void => undefined,
}))
vi.mock("@/lib/studio-keeping", () => ({
  studioKeeping: (): null => null,
  onStudioKept: () => (): void => undefined,
}))
vi.mock("@/lib/lens-takes", () => ({
  lensTakesDesk: desk(() => fakes.lens),
}))
vi.mock("@/lib/leetype-takes", () => ({
  leetypeTakesDesk: desk(() => fakes.leetype),
  leetypeNotesAtHome: (): void => undefined,
}))
vi.mock("@/lib/rust-rounds", () => ({
  rustWeekDesk: desk(() => fakes.week),
  waitsOnHome: (): boolean => false,
  rustRoundsDesk: desk(() => fakes.rust),
  rustRoundRef: () => (): string => "indexing-01:a",
}))
vi.mock("@/lib/idea-takes", () => ({
  ideaTakesDesk: desk(() => []),
  ideaBundleDesk: desk(() => fakes.bundle),
  ideaRedoDesk: desk(() => fakes.redo),
}))
vi.mock("@/lib/library-takes", () => ({
  libraryTakesDesk: desk(() => fakes.library),
}))
vi.mock("@/lib/game-bites", () => ({
  phoneGameBites: (): unknown => ({
    owed: (): Array<never> => [],
    ready: (): Array<never> => [],
    audio: AUDIO,
    subscribe: () => (): void => undefined,
    letGo: (): Promise<boolean> => Promise.resolve(true),
  }),
}))
vi.mock("@/lib/scene-voice", () => ({
  phoneSceneVoice: (): unknown => ({
    subscribe: () => (): void => undefined,
    // As the draft does: a note home holds leaves once out of the draft.
    letGo: (holds: ReadonlySet<string>): Promise<void> => {
      fakes.scene = fakes.scene.filter(
        (note) => !(holds.has(note.id) && note.standing !== undefined)
      )
      return Promise.resolve()
    },
  }),
  sceneNotes: { read: (): Array<KeptSceneNote> => fakes.scene, audio: AUDIO },
  sceneNotesKept: (): void => undefined,
  sceneNotesFrom: (): void => undefined,
}))
vi.mock("@some-ui/topik", () => ({}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): VoiceHome | null => fakes.home,
}))
vi.mock("@/lib/home-link", () => ({
  // Read as paired unless a test says not: the voice record follows its
  // pairing (HP1), told by the link when it moves.
  homeLink: (): unknown => ({
    subscribe: (listener: () => void) => {
      fakes.linked.add(listener)
      return (): void => {
        fakes.linked.delete(listener)
      }
    },
    getSnapshot: () => ({
      link: { kind: fakes.paired ? "paired" : "unpaired" },
    }),
  }),
  pairing: (): Pairing =>
    fakes.paired ? { kind: "paired", id: "pairing-1" } : { kind: "unpaired" },
}))
/** Pairs the phone with home, or not, and tells whoever listens to the link. */
function pair(to: boolean): void {
  fakes.paired = to
  for (const listener of [...fakes.linked]) listener()
}

vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

/** When the owner let a note go, as its store recorded it. */
const LET_GO = "2026-11-01T09:15:00.000Z"
const LET_GO_MS = Date.parse(LET_GO)

function shelf(): BlobShelf {
  const held = new Map<string, Blob>()
  return {
    put: (id, blob): Promise<void> => {
      held.set(id, blob)
      return Promise.resolve()
    },
    get: (id) => Promise.resolve(held.get(id) ?? null),
    remove: (ids): Promise<void> => {
      for (const id of ids) held.delete(id)
      return Promise.resolve()
    },
    ids: () => Promise.resolve([...held.keys()]),
  }
}

/**
 * Home: holds each note it is sent, and answers each mark with
 * `marks(id)`; every request it hears is kept in `heard`.
 */
function home(
  heard: Array<string>,
  marks: (id: string) => number = () => 204
): HomeCall {
  return (_method, path) => {
    heard.push(path)
    const id = decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? "")
    if (path.includes("/set-aside?")) {
      return Promise.resolve({ status: marks(id), body: "" })
    }
    return Promise.resolve({
      status: 200,
      body: JSON.stringify({ note: { id, sha256: "s" } }),
    })
  }
}

const marksIn = (heard: ReadonlyArray<string>): Array<string> =>
  heard.filter((path) => path.includes("/set-aside?"))

const take = (id: string, standing?: Take["standing"]): Take => ({
  id,
  line: "line-1",
  takenAt: Date.parse("2026-11-01T08:00:00.000Z"),
  durationMs: 2000,
  mimeType: "audio/webm",
  ...(standing === undefined ? {} : { standing }),
  ...(standing === "set-aside" ? { setAsideAt: LET_GO_MS } : {}),
})

const bite = (id: string, standing?: Soundbite["standing"]): Soundbite => ({
  id,
  recordedAt: "2026-11-01T08:00:00.000Z",
  durationMs: 5000,
  mimeType: "audio/webm",
  bytes: 4,
  context: {
    source: "reminder",
    lastSessionAt: null,
    openSessions: 0,
    timeZone: "UTC",
  },
  ...(standing === undefined ? {} : { standing }),
  ...(standing === "set-aside" ? { setAsideAt: LET_GO } : {}),
})

const reflection = (
  id: string,
  standing?: "earlier" | "set-aside"
): Reflection => ({
  id,
  sessionId: "session-1",
  createdAt: "2026-11-01T08:00:00.000Z",
  atMs: null,
  body: {
    kind: "voice",
    durationMs: 3000,
    mimeType: "audio/webm",
    bytes: 4,
    ...(standing === undefined ? {} : { standing }),
    ...(standing === "set-aside" ? { setAsideAt: LET_GO } : {}),
  },
})

/** A Jobs form's note out of its draft, filed home with the form's event. */
function jobs(id: string, standing?: "earlier" | "set-aside"): JobsState {
  const note: VoiceNote = {
    id,
    mimeType: "audio/webm",
    durationMs: 2000,
    owner: "form",
    filed: { ref: "2026-11-01:acme", at: "2026-11-01T08:30:00.000Z" },
    ...(standing === undefined ? {} : { standing }),
    ...(standing === "set-aside" ? { setAsideAt: LET_GO } : {}),
  }
  return { ...EMPTY, voice: [note] }
}

const sceneNote = (
  id: string,
  standing?: "earlier" | "set-aside"
): KeptSceneNote => ({
  id,
  durationMs: 4000,
  mimeType: "audio/mp4",
  at: "2026-11-01T08:00:00.000Z",
  ...(standing === undefined ? {} : { standing }),
  ...(standing === "set-aside" ? { setAsideAt: LET_GO } : {}),
})

/** Each store that goes home and lets a take be set aside, keeping `id` as `standing`. */
const STORES: ReadonlyArray<
  readonly [string, (id: string, standing?: "earlier" | "set-aside") => void]
> = [
  [
    "a spoken reflection",
    (id, standing): void => {
      fakes.reflections = [reflection(id, standing)]
    },
  ],
  [
    "a Jobs note",
    (id, standing): void => {
      fakes.jobs = jobs(id, standing)
    },
  ],
  [
    "a soundbite",
    (id, standing): void => {
      fakes.bites = [bite(id, standing)]
    },
  ],
  [
    "a grammar-lens take",
    (id, standing): void => {
      fakes.lens = [take(id, standing)]
    },
  ],
  [
    "a LeetType take",
    (id, standing): void => {
      fakes.leetype = [take(id, standing)]
    },
  ],
  [
    "a Rust Rounds note",
    (id, standing): void => {
      fakes.rust = [take(id, standing)]
    },
  ],
  [
    "a Rust week's take a start brought back (C2929)",
    (id, standing): void => {
      fakes.week = [take(id, standing)]
    },
  ],
  [
    "a take with no scene (ST32)",
    (id, standing): void => {
      fakes.library = [take(id, standing)]
    },
  ],
  [
    "a scene note",
    (id, standing): void => {
      fakes.scene = [sceneNote(id, standing)]
    },
  ],
  [
    "a new idea's take an answer said again replaced (#2579)",
    (id, standing): void => {
      fakes.bundle = [take(id, standing)]
    },
  ],
  [
    "an answer said again, replaced in turn (#2579)",
    (id, standing): void => {
      fakes.redo = [take(id, standing)]
    },
  ],
]

beforeEach(() => {
  fakes.home = createVoiceHome({
    storage: memoryStorage(),
    shelf: shelf(),
    encode: () => Promise.resolve({ base64: "", sha256: "s" }),
    now: () => Date.parse("2026-11-01T10:00:00.000Z"),
  })
  fakes.reflections = []
  fakes.jobs = EMPTY
  fakes.bites = []
  fakes.lens = []
  fakes.leetype = []
  fakes.rust = []
  fakes.week = []
  fakes.serves = "fits"
  fakes.library = []
  fakes.bundle = []
  fakes.redo = []
  fakes.scene = []
  fakes.paired = true
  fakes.bitesHanded = true
  fakes.bitesSlow = false
})

describe("home's set-aside mark on a note let go on the phone (MIC2)", () => {
  it.each(STORES)(
    "marks %s set aside once home holds it, with when it was let go, and once only",
    async (_kind, keep) => {
      keep("n1", "set-aside")
      const heard: Array<string> = []
      expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      // It went with its mark, never without; then the mark, in the same run.
      const sent = new URL(heard.at(-2) ?? "", "https://home.test")
      expect(sent.pathname).toBe("/voice-notes/n1")
      expect(sent.searchParams.get("aside")).toBe(LET_GO)
      expect(marksIn(heard)).toEqual([setAsidePath({ id: "n1", at: LET_GO })])

      const again: Array<string> = []
      expect(await sendVoice(home(again), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      expect(again).toEqual([])
    }
  )

  it.each(STORES)(
    "keeps %s set aside before home had it here while home can't take it with its mark, and sends it once it can",
    async (_kind, keep) => {
      keep("n1", "set-aside")
      for (const serves of [null, "not-yet", "updating"] as const) {
        fakes.serves = serves
        const heard: Array<string> = []
        expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
          kind: "synced",
        })
        expect(heard).toEqual([])
        const state = fakes.home?.getSnapshot() ?? INITIAL_VOICE_HOME
        expect(state.waiting).toHaveLength(1)
        // Nor does it ask for a run, or hold the lane's place, until then.
        expect(
          goingNow(
            state.waiting.map(({ id }) => id),
            state.aside
          )
        ).toEqual([])
      }
      fakes.serves = "fits"
      const heard: Array<string> = []
      await sendVoice(home(heard), AT_PAIRING)
      expect(heard.at(0)).toContain(`aside=${encodeURIComponent(LET_GO)}`)
      expect(fakes.home?.getSnapshot().held).toEqual(["n1"])
    }
  )

  it("holds a soundbite let go until its store is read, which may never have kept that", async () => {
    fakes.bites = [bite("b1")]
    const busy: HomeCall = () => Promise.resolve({ status: 503, body: "" })
    await sendVoice(busy, AT_PAIRING)
    expect(fakes.home?.getSnapshot().waiting).toHaveLength(1)
    fakes.home?.owe("b1", LET_GO, "soundbite")
    // The app closed before the store's write, and opened elsewhere.
    fakes.bitesHanded = false
    fakes.bites = []
    vi.resetModules()
    const again = await import("@/lib/home-link/voice-run")
    const heard: Array<string> = []
    await again.sendVoice(home(heard), AT_PAIRING)
    expect(heard).toEqual([])
  })

  it("sends one another home had the mark of with it too", () => {
    fakes.home?.owe("n1", LET_GO, "lens")
    const { marks } = fakes.home ?? {}
    marks?.answered("marked", "n1")
    expect(letGoAt(lensNote(take("n1")))).toEqual({
      when: expect.any(String),
    })
    // Its row still here says when.
    fakes.lens = [take("n1", "set-aside")]
    expect(fakes.home?.getSnapshot().aside.owed).toEqual([])
    expect(letGoAt(lensNote(take("n1")))).toEqual({ when: LET_GO })
    // Nor does a run count it while home can't take the two together.
    fakes.serves = "not-yet"
    expect(
      goingNow(
        ["n1", "n2"],
        fakes.home?.getSnapshot().aside ?? INITIAL_VOICE_HOME.aside
      )
    ).toEqual(["n2"])
  })

  it("sends one in view to a home that can't take marks so, as before", async () => {
    fakes.serves = "not-yet"
    fakes.lens = [take("n1"), take("n2", "earlier")]
    const heard: Array<string> = []
    await sendVoice(home(heard), AT_PAIRING)
    expect(heard).toHaveLength(2)
    expect(heard.join()).not.toContain("aside")
  })

  it.each(STORES)(
    "sends no mark for %s a Redo recorded again, nor one in view",
    async (_kind, keep) => {
      keep("n1", "earlier")
      const heard: Array<string> = []
      expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      expect(fakes.home?.getSnapshot().held).toEqual(["n1"])
      keep("n1")
      expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      expect(marksIn(heard)).toEqual([])
    }
  )

  it("keeps a mark home found no note for owed, and sends it on a later run", async () => {
    fakes.lens = [take("n1", "set-aside")]
    const first: Array<string> = []
    expect(
      await sendVoice(
        home(first, () => 404),
        AT_PAIRING
      )
    ).toEqual({ kind: "synced" })
    expect(marksIn(first)).toHaveLength(1)
    expect(fakes.home?.getSnapshot().aside.owed).toMatchObject([
      { id: "n1", at: LET_GO },
    ])

    const second: Array<string> = []
    expect(await sendVoice(home(second), AT_PAIRING)).toEqual({
      kind: "synced",
    })
    expect(marksIn(second)).toEqual([setAsidePath({ id: "n1", at: LET_GO })])
    const third: Array<string> = []
    await sendVoice(home(third), AT_PAIRING)
    expect(marksIn(third)).toEqual([])
  })

  it("keeps asking for a mark home finds no note for, run after run, without giving it up", async () => {
    fakes.bites = [bite("n1", "set-aside")]
    for (let run = 0; run < 8; run += 1) {
      const heard: Array<string> = []
      expect(
        await sendVoice(
          home(heard, () => 404),
          AT_PAIRING
        )
      ).toEqual({
        kind: "synced",
      })
      expect(marksIn(heard)).toHaveLength(1)
    }
    expect(fakes.home?.getSnapshot().aside.owed).toMatchObject([
      { id: "n1", at: LET_GO },
    ])
  })

  it("keeps a mark owed when its request got no answer, and the run throws as the lane's other requests do", async () => {
    fakes.bites = [bite("n1", "set-aside")]
    const lost: HomeCall = (method, path, body) =>
      path.includes("/set-aside?")
        ? Promise.reject(new Error("no answer"))
        : home([])(method, path, body)
    await expect(sendVoice(lost, AT_PAIRING)).rejects.toThrow("no answer")
    expect(fakes.home?.getSnapshot().aside.owed).toMatchObject([
      { id: "n1", at: LET_GO },
    ])
  })

  it("marks a soundbite home already held once it is set aside (Codex on #2441)", async () => {
    fakes.bites = [bite("b1")]
    const sent: Array<string> = []
    expect(await sendVoice(home(sent), AT_PAIRING)).toEqual({ kind: "synced" })
    expect(fakes.home?.getSnapshot().held).toEqual(["b1"])
    expect(marksIn(sent)).toEqual([])

    fakes.bites = [bite("b1", "set-aside")]
    const later: Array<string> = []
    expect(await sendVoice(home(later), AT_PAIRING)).toEqual({ kind: "synced" })
    // Nothing to copy again: only the mark goes.
    expect(later).toEqual([setAsidePath({ id: "b1", at: LET_GO })])
  })

  it("owes the mark of a note set aside before Let go owed marks, before it leaves the phone on home's word", async () => {
    fakes.scene = [sceneNote("s1")]
    await sendVoice(home([]), AT_PAIRING)
    expect(fakes.home?.getSnapshot().held).toEqual(["s1"])
    // Let go once home held it: the draft lets it go on home's word, at
    // once, before any run could send its mark.
    fakes.scene = [sceneNote("s1", "set-aside")]
    watchVoiceNotes()()
    expect(fakes.scene).toEqual([])

    const heard: Array<string> = []
    expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({ kind: "synced" })
    expect(heard).toEqual([setAsidePath({ id: "s1", at: LET_GO })])
  })

  it("owes the mark at Let go through the lane it wires, so a note that leaves at once keeps it, and sets nothing aside when storage won't keep it (LA13)", async () => {
    const storage = memoryStorage()
    let full = false
    fakes.home = createVoiceHome({
      storage: {
        ...storage,
        setItem: (key: string, value: string): void => {
          if (full) throw new DOMException("full", "QuotaExceededError")
          storage.setItem(key, value)
        },
      },
      shelf: shelf(),
      encode: () => Promise.resolve({ base64: "", sha256: "s" }),
      now: Date.now,
    })
    fakes.scene = [sceneNote("s1"), sceneNote("s2")]
    await sendVoice(home([]), AT_PAIRING)
    const stop = watchVoiceNotes()
    const letGo = (id: string): boolean =>
      setAsideOwing(id, "scene", LET_GO, () => {
        fakes.scene = fakes.scene.map((note) =>
          note.id === id ? sceneNote(id, "set-aside") : note
        )
        return true
      })

    full = true
    expect(letGo("s1")).toBe(false)
    expect(fakes.scene.map(({ standing }) => standing)).toEqual([
      undefined,
      undefined,
    ])
    full = false
    expect(letGo("s2")).toBe(true)
    stop()
    // Unwired, Let go owes nothing: no lane, nothing goes home under a mark.
    expect(voiceMarks.owe("s9", LET_GO, "scene")).toBe(true)
    expect(fakes.home.getSnapshot().aside.owed).toEqual([
      { id: "s2", at: LET_GO, from: "scene" },
    ])

    // The draft lets s2 go on home's word; its mark goes all the same.
    watchVoiceNotes()()
    expect(fakes.scene.map(({ id }) => id)).toEqual(["s1"])
    const heard: Array<string> = []
    expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({ kind: "synced" })
    expect(heard).toEqual([setAsidePath({ id: "s2", at: LET_GO })])
  })

  it("sends the mark of a spoken reflection set aside, then let go with the session's hand-off before home held it", async () => {
    fakes.reflections = [reflection("r1")]
    const stop = watchVoiceNotes()
    expect(
      setAsideOwing("r1", "reflection", LET_GO, () => {
        fakes.reflections = [reflection("r1", "set-aside")]
        return true
      })
    ).toBe(true)
    stop()
    // Home busy: the copy waits on this phone.
    const busy: HomeCall = () => Promise.resolve({ status: 503, body: "" })
    expect((await sendVoice(busy, AT_PAIRING)).kind).toBe("failed")
    // The hand-off lets the reflection and its audio go (letGoReflections).
    fakes.reflections = []
    const heard: Array<string> = []
    expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({ kind: "synced" })
    expect(heard.at(0)).toMatch(/^\/voice-notes\/r1\?.*aside=/)
    expect(marksIn(heard)).toEqual([setAsidePath({ id: "r1", at: LET_GO })])
  })

  it.each(["held on home", "not on home yet"])(
    "keeps the mark of a soundbite %s while its set-aside write is pending, sending neither, and sends both once it lands (#4437)",
    async (where) => {
      fakes.bites = [bite("b1")]
      const isHeld = where === "held on home"
      const busy: HomeCall = () => Promise.resolve({ status: 503, body: "" })
      await sendVoice(isHeld ? home([]) : busy, AT_PAIRING)
      const stop = watchVoiceNotes()
      // Owed at Let go; the pass before its write lands reads it as current.
      expect(voiceMarks.owe("b1", LET_GO, "soundbite")).toBe(true)
      stop()
      const heard: Array<string> = []
      expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      expect(heard).toEqual([])
      expect(fakes.home?.getSnapshot().aside.owed).toHaveLength(1)

      fakes.bites = [bite("b1", "set-aside")]
      expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      expect(marksIn(heard)).toEqual([setAsidePath({ id: "b1", at: LET_GO })])
      const sent = heard.filter((path) => !path.includes("/set-aside?"))
      expect(sent).toHaveLength(isHeld ? 0 : 1)
      if (!isHeld)
        expect(sent.at(0)).toContain(`aside=${encodeURIComponent(LET_GO)}`)
    }
  )

  it("sends the mark of a soundbite whose let-go lands as a pass is under way, in the run that asks for (#4437)", async () => {
    fakes.bites = [bite("b1")]
    await sendVoice(home([]), AT_PAIRING)
    const stop = watchVoiceNotes()
    await vi.waitFor(() => {
      expect(copyRunning()).toBeNull()
    })
    expect(voiceMarks.owe("b1", LET_GO, "soundbite")).toBe(true)
    fakes.bites = [bite("b1", "set-aside")]
    fakes.bitesSlow = true
    // As its store tells of the write: a pass, and as it reads, the run.
    const heard: Array<string> = []
    const run = new Promise((resolve) => {
      const stopHearing = storesRead.subscribe(() => {
        if (landed(["b1"]).length > 0) {
          stopHearing()
          resolve(sendVoice(home(heard), AT_PAIRING))
        }
      })
    })
    copySoon()
    expect(await run).toEqual({ kind: "synced" })
    stop()
    expect(marksIn(heard)).toEqual([setAsidePath({ id: "b1", at: LET_GO })])
  })

  it.each(["the write failed", "the app closed before it landed"])(
    "takes back the mark of a soundbite its store lists as current: %s",
    async (how) => {
      fakes.bites = [bite("b1")]
      await sendVoice(home([]), AT_PAIRING)
      const stop = watchVoiceNotes()
      expect(voiceMarks.owe("b1", LET_GO, "soundbite")).toBe(true)
      const isFailed = how === "the write failed"
      if (isFailed) {
        voiceMarks.unowe("b1")
        // Owed once more by nothing under way, it is taken back all the same.
        fakes.home?.owe("b1", LET_GO, "soundbite")
      }
      stop()
      // Closed, the next launch knows of no write still to land.
      if (!isFailed) vi.resetModules()
      const run = isFailed
        ? sendVoice
        : (await import("@/lib/home-link/voice-run")).sendVoice
      const heard: Array<string> = []
      expect(await run(home(heard), AT_PAIRING)).toEqual({ kind: "synced" })
      expect(marksIn(heard)).toEqual([])
      expect(fakes.home?.getSnapshot().aside.owed).toEqual([])
    }
  )

  it("doesn't say when a soundbite was let go while its set-aside write is pending", async () => {
    fakes.bites = [bite("b1")]
    await sendVoice(home([]), AT_PAIRING)
    const note = soundbiteNote(bite("b1"))
    expect(letGoAt(note)).toBeNull()
    fakes.home?.owe("b1", LET_GO, "soundbite")
    expect(letGoAt(note)).toBe("pending")
    fakes.bites = [bite("b1", "set-aside")]
    await sendVoice(
      home([], () => 404),
      AT_PAIRING
    )
    expect(letGoAt(note)).toEqual({ when: LET_GO })
  })

  it("holds back a mark for a note that isn't listed while its store isn't read this launch, and sends it once it is", async () => {
    fakes.bites = [bite("b1")]
    await sendVoice(home([]), AT_PAIRING)
    const stop = watchVoiceNotes()
    expect(voiceMarks.owe("b1", LET_GO, "soundbite")).toBe(true)
    stop()
    // A new launch: the soundbites page hasn't handed its store in yet.
    fakes.bitesHanded = false
    const unread: Array<string> = []
    expect(await sendVoice(home(unread), AT_PAIRING)).toEqual({
      kind: "synced",
    })
    expect(marksIn(unread)).toEqual([])
    expect(fakes.home?.getSnapshot().aside.owed).toHaveLength(1)

    fakes.bitesHanded = true
    fakes.bites = [bite("b1", "set-aside")]
    const read: Array<string> = []
    expect(await sendVoice(home(read), AT_PAIRING)).toEqual({ kind: "synced" })
    expect(marksIn(read)).toEqual([setAsidePath({ id: "b1", at: LET_GO })])
  })

  it("forgets a mark whose note left the phone before home had it, once its store is read, and keeps one whose copy waits", async () => {
    pair(false)
    const stop = watchVoiceNotes()
    expect(voiceMarks.owe("r1", LET_GO, "reflection")).toBe(true)
    expect(voiceMarks.owe("b1", LET_GO, "soundbite")).toBe(true)
    stop()
    // Both let go from the phone before any copy was made.
    pair(true)
    fakes.bitesHanded = false
    await sendVoice(home([]), AT_PAIRING)
    // The reflections are read at each look; the soundbites aren't yet.
    expect(fakes.home?.getSnapshot().aside.owed.map(({ id }) => id)).toEqual([
      "b1",
    ])
    fakes.bitesHanded = true
    await sendVoice(home([]), AT_PAIRING)
    expect(fakes.home?.getSnapshot().aside.owed).toEqual([])
  })

  it("keeps at most ASIDE_OWED_MAX marks of notes that left the phone while home answers every one 404, dropping the oldest, and never one whose note is on the phone", async () => {
    const left = Array.from(
      { length: ASIDE_OWED_MAX + 20 },
      (_, n) => `gone-${String(n)}`
    )
    // An older home: it holds every note, and takes no mark. The oldest
    // mark of all is a note still on the phone, set aside in the draft.
    const held = ["s-kept", ...left]
    const storage = memoryStorage()
    storage.setItem(
      "some-ui:voice-home",
      JSON.stringify({
        ...INITIAL_VOICE_HOME,
        held,
        aside: {
          owed: held.map((id) => ({ id, at: LET_GO, from: "scene" })),
          answered: [],
        },
      })
    )
    fakes.home = createVoiceHome({
      storage,
      shelf: shelf(),
      encode: () => Promise.resolve({ base64: "", sha256: "s" }),
      now: Date.now,
    })
    fakes.scene = [sceneNote("s-kept", "set-aside")]
    const heard: Array<string> = []
    expect(
      await sendVoice(
        home(heard, () => 404),
        AT_PAIRING
      )
    ).toEqual({
      kind: "synced",
    })
    const owed = fakes.home.getSnapshot().aside.owed.map(({ id }) => id)
    expect(owed).toHaveLength(ASIDE_OWED_MAX)
    expect(owed[0]).toBe("s-kept")
    expect(owed.slice(1)).toEqual(left.slice(-(ASIDE_OWED_MAX - 1)))
    expect(marksIn(heard)).toHaveLength(ASIDE_OWED_MAX)
  })

  it("owes nothing, tells no one and steps no further when storage refuses every write, a note set aside before marks were owed listed (Codex on #2451)", async () => {
    const storage = memoryStorage()
    storage.setItem(
      "some-ui:voice-home",
      // Under the pairing the run goes under, so following it steps nothing.
      JSON.stringify({
        ...INITIAL_VOICE_HOME,
        pairing: AT_PAIRING.pairing,
        held: ["s1", "s2"],
      })
    )
    const refusing = {
      ...storage,
      setItem: (): void => {
        throw new DOMException("full", "QuotaExceededError")
      },
    }
    const voiceHome = createVoiceHome({
      storage: refusing,
      shelf: shelf(),
      encode: () => Promise.resolve({ base64: "", sha256: "s" }),
      now: Date.now,
    })
    fakes.home = voiceHome
    // Set aside before Let go owed marks: the lane owes it on its pass.
    fakes.scene = [sceneNote("s1", "set-aside"), sceneNote("s2")]
    let told = 0
    const stop = voiceHome.subscribe(() => {
      told += 1
    })
    const heard: Array<string> = []
    expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({ kind: "synced" })
    expect(() => {
      watchVoiceNotes()()
    }).not.toThrow()
    stop()
    expect(voiceHome.owe("s1", LET_GO, "scene")).toBe(false)
    expect(told).toBe(0)
    expect(voiceHome.getSnapshot().aside.owed).toEqual([])
    expect(marksIn(heard)).toEqual([])
  })

  it("reads when a note was set aside off any record, a time it can't read as none", () => {
    expect(asideAt({ standing: "set-aside", setAsideAt: LET_GO })).toBe(LET_GO)
    expect(asideAt({ standing: "set-aside", setAsideAt: LET_GO_MS })).toBe(
      LET_GO
    )
    for (const setAsideAt of [
      "soon",
      "",
      Number.NaN,
      Infinity,
      8.64e15 + 1,
      {},
    ]) {
      expect(asideAt({ standing: "set-aside", setAsideAt })).toBeNull()
    }
    expect(asideAt({ standing: "set-aside" })).toBeNull()
    expect(asideAt({ standing: "earlier", setAsideAt: LET_GO })).toBeUndefined()
    // A record with no standing at all, a game bite's say.
    expect(asideAt({ id: "g1" })).toBeUndefined()
    expect(asideAt(undefined)).toBeUndefined()
  })

  it("marks a Jobs note whose stored time is no time as of now, and copies and lets go as ever", async () => {
    fakes.jobs = {
      ...EMPTY,
      voice: jobs("n1", "set-aside").voice.map((note) => ({
        ...note,
        setAsideAt: "soon",
      })),
    }
    vi.useFakeTimers({ now: Date.parse("2026-11-01T11:00:00.000Z") })
    try {
      const heard: Array<string> = []
      expect(await sendVoice(home(heard), AT_PAIRING)).toEqual({
        kind: "synced",
      })
      expect(marksIn(heard)).toEqual([
        setAsidePath({ id: "n1", at: "2026-11-01T11:00:00.000Z" }),
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it("marks a take set aside before its store noted when as of when this phone first saw it", async () => {
    const { setAsideAt: _, ...untimed } = take("n1", "set-aside")
    fakes.leetype = [untimed]
    vi.useFakeTimers({ now: Date.parse("2026-11-01T11:00:00.000Z") })
    try {
      const heard: Array<string> = []
      await sendVoice(
        home(heard, () => 404),
        AT_PAIRING
      )
      vi.setSystemTime(Date.parse("2026-11-02T11:00:00.000Z"))
      const later: Array<string> = []
      await sendVoice(home(later), AT_PAIRING)
      expect(marksIn(later)).toEqual([
        setAsidePath({ id: "n1", at: "2026-11-01T11:00:00.000Z" }),
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})
