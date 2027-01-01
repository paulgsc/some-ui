/**
 * @vitest-environment jsdom
 *
 * The voice lane's run end to end over fake stores (LA14): a copy pass, then
 * the exchange. A note whose audio is gone fails no run and stops counting
 * as waiting; one with no room fails the run as the phone's lack of room,
 * still waits, and goes once there is room; one the phone fails to copy
 * fails the run as the phone's fault;
 * a Jobs note let go once its share arrived is never offered; a store
 * that can't be listed holds back none of the others; the soundbites hear
 * again what home holds once the voice lane holds a bite's audio (OS1); and
 * each note says where it is kept, and since when, as the lane holds it
 * (MIC3).
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { reportFailure } from "@some-ui/intent-kit"
import type { IdeaForHome, Soundbite, VideoForHome } from "@some-ui/soundbites"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { BlobShelf } from "@some-ui/voice-capture"
import { ON_PHONE, placeOfTake, ShelfFullError } from "@some-ui/voice-capture"
import { renderHook } from "@testing-library/react"
import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest"

import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import { episodeFeedback } from "@/lib/episode-feedback"
import { deletedHere, forgetDeleted } from "@/lib/home-link/deleted-here"
import { heardOfSound, lackedNow, pairedAs } from "@/lib/home-link/home-sound"
import type * as HomeTakes from "@/lib/home-link/home-takes"
import type { Pairing } from "@/lib/home-link/model"
import { readSent, rememberSent, SENT_KEY } from "@/lib/home-link/sent"
import {
  gameKept,
  retryVoiceNote,
  useUnsendable,
  voiceLane,
} from "@/lib/home-link/voice"
import type { ownAudio } from "@/lib/home-link/voice-candidates"
import { storesRead } from "@/lib/home-link/voice-candidates"
import { copyRunning, copySoon } from "@/lib/home-link/voice-copy"
import {
  heldIds,
  homeWord,
  tellWhereKept,
  voiceKept,
  voiceRefusal,
  whenPlacesKnown,
} from "@/lib/home-link/voice-held"
import { letGoDeleted, letGoDeletedHere } from "@/lib/home-link/voice-let-go"
import { linkPairing, sendVoice } from "@/lib/home-link/voice-run"
import { watchVoiceNotes } from "@/lib/home-link/voice-watch"
import { REFUSED } from "@/lib/home-link/words"
import { keepIdeas } from "@/lib/idea-keeping"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import type { JobEvent, JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"
import { libraryTakesDesk } from "@/lib/library-takes"
import { FRESH_MS } from "@/lib/pull-refresh/policy"
import { keepSoundbites } from "@/lib/soundbite-keeping"
import { saidAbout } from "@/lib/speak/said-about"
import { keepStudio } from "@/lib/studio-keeping"
import type { StationMove } from "@/lib/take-conveyor/model"
import type { VoiceOut } from "@/lib/voice-home/model"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"

const fakes = vi.hoisted(
  (): {
    jobs: { state: JobsState } | null
    audio: Map<string, Blob | Error>
    home: VoiceHome | null
    scene: Array<{
      id: string
      durationMs: number
      mimeType: string
      at: string
      onHome?: boolean
    }>
    /** Studio's choice and its waiting takes, as its route hands them in. */
    letGo: "home" | "drive" | null
    videos: ReadonlyArray<VideoForHome>
    waitingIds: ReadonlyArray<string>
    onDrive: Array<ReadonlyArray<string>>
    /** The takes Studio was told home deleted. */
    deleted: Array<ReadonlyArray<string>>
    /** Whether Studio's store fails to let a deleted take go. */
    deleteFails: boolean
    /** A project Studio can't read names a take home deleted. */
    projectUnread: boolean
    /** Whether the phone is paired with home, as its record was read. */
    paired: Pairing["kind"]
    /** Who listens to the link, to hear the pairing become known. */
    linkListeners: Set<() => void>
    /** The lanes asked for a run. */
    asked: Array<string>
  } => ({
    jobs: null,
    audio: new Map(),
    home: null,
    scene: [],
    letGo: null,
    videos: [],
    waitingIds: [],
    onDrive: [],
    deleted: [],
    deleteFails: false,
    projectUnread: false,
    paired: "paired",
    linkListeners: new Set(),
    asked: [],
  })
)

vi.mock("@/lib/jobs", () => ({
  phoneJobs: (): unknown => ({
    getSnapshot: () => fakes.jobs,
    subscribe: () => (): void => undefined,
    letGo: (): boolean => true,
    letGoDeleted: (named: ReadonlySet<string>): Promise<boolean> => {
      fakes.deleted.push([...named])
      return Promise.resolve(!fakes.deleteFails)
    },
  }),
  jobVoiceAudio: (): unknown => ({
    get: (id: string): Promise<Blob | null> => {
      const audio = fakes.audio.get(id)
      return audio instanceof Error
        ? Promise.reject(audio)
        : Promise.resolve(audio ?? null)
    },
  }),
}))
/** Whether home is as new as this build, as it says it is: only where a test says. */
const serves = vi.hoisted((): { fits: boolean } => ({ fits: false }))
vi.mock("@/lib/home-link/home-takes", async (original) => {
  const real = await original<typeof HomeTakes>()
  return {
    ...real,
    homeTakes: (epoch: number): boolean => serves.fits || real.homeTakes(epoch),
  }
})
/**
 * The conveyor's moves (CONVEYOR1): what `../take-stations` answers is its
 * own test's; here, only where a run sends them. None owed but where a test
 * says.
 */
const conveyor = vi.hoisted(
  (): {
    owed: Array<StationMove>
    answered: Array<string>
  } => ({ owed: [], answered: [] })
)

vi.mock("@/lib/take-conveyor", () => ({
  takeConveyor: (): object => ({
    port: {
      due: (): ReadonlyArray<StationMove> => conveyor.owed,
      answered: (move: string): void => {
        conveyor.answered.push(move)
        conveyor.owed = conveyor.owed.filter((owed) => owed.move !== move)
      },
    },
  }),
}))

vi.mock("@/lib/session-reflection", () => {
  const snapshot = { kept: [] }
  return {
    reflections: {
      getSnapshot: (): typeof snapshot => snapshot,
      subscribe: () => (): void => undefined,
    },
  }
})
vi.mock("@/lib/reflection-voice", () => ({
  reflectionAudio: (): unknown => ({ get: () => Promise.resolve(null) }),
  reflectionNotesKept: (): void => undefined,
  reflectionAudioFrom: (): void => undefined,
  reflectionsLeaving: {
    letGo: (): Promise<void> => Promise.resolve(),
    letGoDeleted: (): Promise<void> => Promise.resolve(),
  },
}))
vi.mock("@/lib/scene-voice", () => ({
  phoneSceneVoice: (): unknown => ({
    subscribe: () => (): void => undefined,
    letGo: (): Promise<void> => Promise.resolve(),
  }),
  sceneNotes: {
    read: (): unknown => fakes.scene,
    audio: (id: string): Promise<Blob | null> =>
      Promise.resolve(id === "s1" ? new Blob(["s"]) : null),
  },
  sceneNotesKept: (): void => undefined,
  sceneNotesFrom: (): void => undefined,
}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): VoiceHome | null => fakes.home,
}))
vi.mock("@/lib/home-link/lanes", () => ({
  useLaneHome: (): unknown => null,
  askLane: (lane: { readonly id: string }): void => {
    fakes.asked.push(lane.id)
  },
}))
vi.mock("@/lib/home-link", () => ({
  // Read as paired: the voice record follows its pairing (HP1).
  homeLink: (): unknown => ({
    subscribe: (listener: () => void): (() => void) => {
      fakes.linkListeners.add(listener)
      return (): void => {
        fakes.linkListeners.delete(listener)
      }
    },
    getSnapshot: () => ({ link: { kind: "paired" } }),
  }),
  pairing: (): Pairing =>
    fakes.paired === "paired"
      ? { kind: "paired", id: PAIRING }
      : { kind: fakes.paired },
}))
vi.mock("@some-ui/topik", () => ({}))

/** The pairing home's record is kept under, in this test's storage. */
const PAIRING = "pairing-1"

/** The pairing a run goes under. */
const AT_PAIRING = { pairing: PAIRING }
vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

/** Whether every shelf is full, whatever its room (VO3). */
const shelfRoom = { full: false }

/** A shelf with room for `room` copies. */
function shelf(room: number): BlobShelf {
  const held = new Map<string, Blob>()
  // Each set-up starts with the room it names.
  shelfRoom.full = false
  return {
    put: (id, blob): Promise<void> => {
      if (shelfRoom.full || held.size >= room)
        return Promise.reject(new ShelfFullError())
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
 * A Jobs record naming `ids`, each with its audio on this phone or not;
 * `arrived`, with a decisions share of them that arrived in Drive, so the
 * record let their audio go.
 */
function record(
  ids: ReadonlyArray<string>,
  arrived = false
): { state: JobsState } {
  const passed: JobEvent = {
    id: "e1",
    at: "2026-10-25T08:00:00.000Z",
    type: "passed",
    reasons: [],
    note: "",
    voice: ids,
    day: "2026-10-25",
    pickId: "acme-sre",
    fingerprint: "f",
  }
  const shared: ReadonlyArray<JobEvent> = [
    {
      id: "e2",
      at: "2026-10-25T09:00:00.000Z",
      type: "shared",
      kind: "decisions",
      day: "2026-10-25",
      file: "decisions-2026-10-25.json",
      through: 1,
      voice: ids,
    },
    {
      id: "e3",
      at: "2026-10-25T10:00:00.000Z",
      type: "arrived",
      shareId: "e2",
    },
  ]
  return {
    state: {
      ...EMPTY,
      log: arrived ? [passed, ...shared] : [passed],
      voice: ids.map((id) => ({
        id,
        mimeType: "audio/webm",
        durationMs: 1000,
        owner: "e1",
      })),
    },
  }
}

/** Home, holding each note it is sent, and listing none when asked (VO5). */
const send: HomeCall = (method, path) => {
  if (method === "GET") {
    return Promise.resolve({ status: 200, body: JSON.stringify({ notes: [] }) })
  }
  const id = decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? "")
  return Promise.resolve({
    status: 200,
    body: JSON.stringify({ note: { id, sha256: "s" } }),
  })
}

function setUp(
  room: number,
  audio: Record<string, Blob | Error | null>,
  { arrived = false, storage = memoryStorage(), now = Date.now } = {}
): void {
  fakes.paired = "paired"
  fakes.jobs = record(Object.keys(audio), arrived)
  fakes.scene = []
  fakes.audio = new Map(
    Object.entries(audio).flatMap(([id, a]) => (a === null ? [] : [[id, a]]))
  )
  fakes.home = createVoiceHome({
    storage,
    shelf: shelf(room),
    encode: () => Promise.resolve({ base64: "", sha256: "s" }),
    now,
  })
}

const waiting = (): number =>
  Object.values(
    renderHook(() => voiceLane.useCounts()).result.current.waiting
  ).reduce((sum, n) => sum + n, 0)
const refusedCount = (): number | undefined =>
  renderHook(() => voiceLane.useCounts()).result.current.refused.voice

describe("the voice lane's run, after its copy pass (LA14)", () => {
  it("HEARD4: home's deleted_for_good lets a Jobs note go while Studio's store isn't handed in", async () => {
    const deletedForGood: HomeCall = () =>
      Promise.resolve({
        status: 409,
        body: JSON.stringify({ error: { code: "deleted_for_good" } }),
      })
    // Jobs' let-go failing keeps the copy waiting: the exchange waited on it.
    setUp(5, { v1: new Blob(["a"]) })
    fakes.deleteFails = true
    try {
      await sendVoice(deletedForGood, AT_PAIRING)
    } finally {
      fakes.deleteFails = false
    }
    expect(fakes.home?.getSnapshot().waiting.map(({ id }) => id)).toEqual([
      "v1",
    ])
    setUp(5, { v1: new Blob(["a"]) })
    fakes.deleted = []
    await sendVoice(deletedForGood, AT_PAIRING)
    expect(fakes.deleted[0]).toEqual(["v1"])
    expect(fakes.home?.getSnapshot()).toMatchObject({
      waiting: [],
      refused: [],
    })
    // Studio's own kind still waits for its store.
    expect(await letGoDeleted("studio", ["t9"])).toBe(false)
  })

  it("VO3 (#3975): sends a note with no room for a copy straight from its store, so a full phone still sends home what frees it, and counts no note whose audio is gone", async () => {
    // No room for a single copy: the phone is full.
    setUp(0, { v1: new Blob(["a"]), gone: null, v3: new Blob(["c"]) })
    const sent: Array<string> = []
    const sending: HomeCall = (method, path, body) => {
      if (method !== "GET")
        sent.push(decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? ""))
      return send(method, path, body)
    }
    expect(voiceKept("v1")).toEqual(ON_PHONE)
    expect(await sendVoice(sending, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(sent).toEqual(["v1", "v3"])
    expect(fakes.home?.getSnapshot()).toMatchObject({
      held: ["v1", "v3"],
      roomless: [],
      waiting: [],
    })
    expect(voiceKept("v3")).toMatchObject({ place: "home" })
    // The note with no audio does not wait.
    expect(waiting()).toBe(0)
  })

  it("VO3: with room for some copies, copies those and sends the rest straight, and a refusal tried again on a full phone goes straight and is held", async () => {
    setUp(1, { v1: new Blob(["a"]), v2: new Blob(["b"]), v3: new Blob(["c"]) })
    const refuseV3: HomeCall = (method, path, body) =>
      path.includes("/v3?")
        ? Promise.resolve({
            status: 422,
            body: JSON.stringify({ error: { details: { how: "unknown" } } }),
          })
        : send(method, path, body)
    expect(await sendVoice(refuseV3, AT_PAIRING)).toEqual({ kind: "synced" })
    const home = fakes.home
    if (home === null) throw new Error("no home")
    expect(home.getSnapshot().held).toEqual(["v1", "v2"])
    expect(voiceKept("v3")).toEqual({ place: "refused" })
    // The phone fills again: Try again sends it straight from its store.
    // The phone full again: no room for any copy.
    shelfRoom.full = true
    home.retry("v3")
    expect(voiceKept("v3")).toEqual({ place: "going" })
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(home.getSnapshot()).toMatchObject({
      held: ["v1", "v2", "v3"],
      refused: [],
      roomless: [],
    })
  })

  it("VO3: a later pass that doesn't reach a note leaves the run its audio, and one whose store lost it stops reading as going", async () => {
    setUp(0, { v1: new Blob(["a"]), v2: new Blob(["b"]) })
    const unreachable: HomeCall = () => Promise.reject(new Error("offline"))
    await sendVoice(unreachable, AT_PAIRING).catch(() => undefined)
    const home = fakes.home
    if (home === null) throw new Error("no home")
    expect(voiceKept("v1")).toEqual({ place: "going" })
    // Going straight is something to send, as a copy waiting is: the lane
    // asks for a run when it moves.
    expect(voiceLane.revision()).toBe(2)
    expect(voiceLane.urgency()).toBe("losable")
    // A pass that reached only v2 (an unpairing, a store not read).
    home.goStraight([])
    expect(await home.keeping.audio("v1")).not.toBeNull()
    // v2's store lists it with no recording now: nothing to send straight.
    fakes.audio.delete("v2")
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(home.getSnapshot().held).toEqual(["v1"])
    expect(voiceKept("v2")).toEqual(ON_PHONE)
  })

  it("VO3: a note going straight that its store deleted meanwhile is not sent, and no refusal is kept for it", async () => {
    setUp(0, { v1: new Blob(["a"]), v2: new Blob(["b"]) })
    const unreachable: HomeCall = () => Promise.reject(new Error("offline"))
    await sendVoice(unreachable, AT_PAIRING).catch(() => undefined)
    const home = fakes.home
    if (home === null) throw new Error("no home")
    // v2 deleted where it was recorded: no store lists it, nor has it.
    fakes.jobs = record(["v1"])
    fakes.audio.delete("v2")
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(home.getSnapshot()).toMatchObject({
      held: ["v1"],
      refused: [],
      roomless: [],
    })
  })

  it("VO3: while home can't be reached, a note with no room for a copy reads as going home, and home's refusal of it says so on its row", async () => {
    setUp(0, { v1: new Blob(["a"]) })
    const busy: HomeCall = () => Promise.resolve({ status: 503, body: "" })
    expect((await sendVoice(busy, AT_PAIRING)).kind).toBe("failed")
    expect(voiceKept("v1")).toEqual({ place: "going" })
    const refuse: HomeCall = () =>
      Promise.resolve({
        status: 422,
        body: JSON.stringify({ error: { details: { how: "unknown" } } }),
      })
    await sendVoice(refuse, AT_PAIRING)
    expect(voiceKept("v1")).toEqual({ place: "refused" })
    expect(fakes.home?.getSnapshot().refused).toMatchObject([
      { id: "v1", because: "fields", note: { id: "v1", of: "jobs" } },
    ])
    expect(voiceKept("v1")).toEqual({ place: "refused" })
    // What My data says of it, and its Try again (#3975).
    expect(voiceRefusal("v1")).toEqual({
      why: REFUSED.because.fields,
      retry: true,
    })
    expect(voiceRefusal("v9")).toBeUndefined()
    expect([waiting(), refusedCount()]).toEqual([0, 1])
    retryVoiceNote("v1")
    expect(fakes.asked).toContain("voice")
    expect(voiceKept("v1")).toEqual({ place: "going" })
    // Tried again, it waits, and is told as refused no more (WOR1).
    expect([waiting(), refusedCount()]).toEqual([1, 0])
    expect(fakes.home?.getSnapshot().refused).toMatchObject([
      { id: "v1", retrying: true },
    ])
  })

  it("VO2: keeps a refused note listed while its store lists it not, and Try again sends it as its store offers it, or leaves it refused with no recording", async () => {
    setUp(5, { v1: new Blob(["a"]), v2: new Blob(["b"]), v3: new Blob(["c"]) })
    const refuseAll: HomeCall = () =>
      Promise.resolve({
        status: 422,
        body: JSON.stringify({ error: { code: "invalid", field: "ref" } }),
      })
    await sendVoice(refuseAll, AT_PAIRING)
    const home = fakes.home
    if (home === null) throw new Error("no home")
    const refused = (): ReadonlyArray<string> =>
      home.getSnapshot().refused.map(({ id }) => id)
    expect(refused()).toEqual(["v1", "v2", "v3"])
    // v2's store lists it no more (deleted, or not read yet): still listed.
    fakes.jobs = record(["v1", "v3"])
    // v3's recording is gone from its store.
    fakes.audio.delete("v3")
    home.retry("v1")
    home.retry("v2")
    home.retry("v3")
    await sendVoice(send, AT_PAIRING)
    expect(home.getSnapshot().held).toEqual(["v1"])
    expect(refused()).toEqual(["v2", "v3"])
    expect(home.getSnapshot().refused.some(({ retrying }) => retrying)).toBe(
      false
    )
    // A refusal is never named among the notes this phone can't send.
    expect(renderHook(() => useUnsendable()).result.current.gone).toBe(0)
  })

  it("DHG1: a copy home answers deleted for good before its store is handed in waits for no other home, isn't counted as waiting there, and reads as on this phone", async () => {
    setUp(5, {})
    const take = {
      id: "deleted-take",
      of: "studio",
      ref: "p1:s1:deleted-take",
      at: "2026-10-25T03:10:00.000Z",
      contentType: "audio/webm",
    } as const
    await fakes.home?.copy(take, new Blob(["x"]))
    expect(waiting()).toBe(1)
    const sent: Array<string> = []
    const deleted: HomeCall = (_method, path) => {
      sent.push(path)
      return Promise.resolve({
        status: 409,
        body: JSON.stringify({ error: { code: "deleted_for_good" } }),
      })
    }
    // Home A's word, heard with Studio's store not handed in yet.
    await sendVoice(deleted, { pairing: "home-a" })
    expect(sent).toHaveLength(1)
    // Another home: a launch later, nothing holds the copy back but the note.
    fakes.home?.deletedHeldBack.clear()
    expect(waiting()).toBe(0)
    expect(voiceLane.revision()).toBe(0)
    expect(voiceKept("deleted-take")).toEqual(ON_PHONE)
    await sendVoice(deleted, AT_PAIRING)
    expect(sent).toHaveLength(1)
    forgetDeleted(["deleted-take"])
  })

  it("VO5: a copy whose recording left on home's word, that word lost as the app closed, waits no more and is never said to be gone", async () => {
    setUp(5, { v1: new Blob(["a"]) })
    const home = fakes.home
    if (home === null) throw new Error("no home")
    // Its copy waits, and the audio of both is gone, as after the app closed
    // with storage too full to keep what home had answered.
    await home.copy(
      {
        id: "left",
        of: "jobs",
        ref: "2026-10-25:pick-1",
        at: "2026-10-25T03:10:00.000Z",
        contentType: "audio/webm",
      },
      new Blob(["x"])
    )
    const read = vi.spyOn(home.keeping, "audio").mockResolvedValueOnce(null)
    const asked: Array<string> = []
    const listing: HomeCall = (method, path, body) => {
      if (method !== "GET") return send(method, path, body)
      asked.push(path)
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ notes: [{ id: "left" }] }),
      })
    }
    expect(await sendVoice(listing, AT_PAIRING)).toEqual({ kind: "synced" })
    read.mockRestore()
    expect(asked).toEqual(["/voice-notes/kept?of=jobs&note=left"])
    const now = home.getSnapshot()
    expect(now.waiting).toEqual([])
    expect(now.refused).toEqual([])
    expect(now.held).toEqual(["v1"])
  })

  it.each([false, true])(
    "VO5: home is sent the set-aside mark of one it lists before its copy stops waiting (the app closed before home took it: %s, #4322)",
    async (closed) => {
      // Its own in each case: what home answers is kept for a launch.
      const id = `aside-${String(closed)}`
      const storage = memoryStorage()
      setUp(5, {}, { storage })
      const at = "2026-10-25T03:20:00.000Z"
      const note = {
        id,
        of: "jobs",
        ref: "2026-10-25:pick-1",
        at: "2026-10-25T03:10:00.000Z",
        contentType: "audio/webm",
      } as const
      await fakes.home?.copy(note, new Blob(["x"]))
      // Set aside, and its row went whole: no store lists it any more.
      fakes.home?.owe(id, at, "jobs")
      const marks: Array<string> = []
      const asked: Array<string> = []
      const answering =
        (takes: boolean): HomeCall =>
        (method, path, body) => {
          if (method === "GET") {
            asked.push(path)
            return Promise.resolve({
              status: 200,
              body: JSON.stringify({ notes: [{ id }] }),
            })
          }
          if (!path.includes("/set-aside")) return send(method, path, body)
          if (!takes) return Promise.reject(new Error("closed"))
          marks.push(path)
          return Promise.resolve({ status: 204, body: "" })
        }
      const noAudio = (): void => {
        if (fakes.home === null) throw new Error("no home")
        vi.spyOn(fakes.home.keeping, "audio").mockResolvedValue(null)
      }
      noAudio()
      let run = sendVoice
      if (closed) {
        await expect(sendVoice(answering(false), AT_PAIRING)).rejects.toThrow(
          "closed"
        )
        expect(asked.splice(0)).toHaveLength(1)
        // A new launch, which has heard nothing from home yet.
        vi.resetModules()
        run = (await import("@/lib/home-link/voice-run")).sendVoice
        setUp(5, {}, { storage })
        noAudio()
      }
      expect(await run(answering(true), AT_PAIRING)).toEqual({ kind: "synced" })
      expect(asked).toEqual([`/voice-notes/kept?of=jobs&note=${id}`])
      expect(marks).toEqual([
        `/voice-notes/${id}/set-aside?${new URLSearchParams({ at }).toString()}`,
      ])
      const now = fakes.home?.getSnapshot()
      expect(now?.aside.owed).toEqual([])
      expect(now?.waiting).toEqual([])
      expect(now?.refused).toEqual([])
    }
  )

  it.each([false, true])(
    "VO5: one home lists, copied anew before the run ends, waits to be sent (set aside meanwhile: %s)",
    async (aside) => {
      const note: VoiceOut = {
        id: "back",
        of: "jobs",
        ref: "2026-10-25:pick-1",
        at: "2026-10-25T03:10:00.000Z",
        contentType: "audio/webm",
      }
      const storage = memoryStorage()
      setUp(5, {}, { storage })
      await fakes.home?.copy(note, new Blob(["x"]))
      // The record keeps it waiting; the shelf has no copy of it any more.
      setUp(5, {}, { storage })
      // A launch of its own, since what hands the ideas in has no undo. They are
      // read between the notes' step and the marks': its audio is back by then.
      vi.resetModules()
      const { sendVoice: run } = await import("@/lib/home-link/voice-run")
      const ideas = await import("@/lib/idea-keeping")
      ideas.keepIdeas({
        forHome: () => {
          void fakes.home?.copy(note, new Blob(["x"])).then(() => {
            if (aside)
              fakes.home?.owe("back", "2026-10-25T03:20:00.000Z", "jobs")
          })
          return []
        },
      })
      const marks: Array<string> = []
      const listing: HomeCall = (method, path, body) => {
        if (path.includes("/set-aside")) {
          marks.push(path)
          return Promise.resolve({ status: 204, body: "" })
        }
        return method === "GET"
          ? Promise.resolve({
              status: 200,
              body: JSON.stringify({ notes: [{ id: "back" }] }),
            })
          : send(method, path, body)
      }
      await run(listing, AT_PAIRING)
      expect(fakes.home?.getSnapshot().waiting).toEqual([note])
      expect(marks).toHaveLength(aside ? 1 : 0)
    }
  )

  it("VO5: home is sent the mark of one it listed earlier, set aside since, though no copy of it waits", async () => {
    const id = "aside-since"
    const at = "2026-10-25T03:20:00.000Z"
    const storage = memoryStorage()
    setUp(5, {}, { storage })
    await fakes.home?.copy(
      {
        id,
        of: "jobs",
        ref: "2026-10-25:pick-1",
        at: "2026-10-25T03:10:00.000Z",
        contentType: "audio/webm",
      },
      new Blob(["x"])
    )
    setUp(5, {}, { storage })
    const marks: Array<string> = []
    const listing: HomeCall = (method, path, body) => {
      if (path.includes("/set-aside")) {
        marks.push(path)
        return Promise.resolve({ status: 204, body: "" })
      }
      return method === "GET"
        ? Promise.resolve({
            status: 200,
            body: JSON.stringify({ notes: [{ id }] }),
          })
        : send(method, path, body)
    }
    await sendVoice(listing, AT_PAIRING)
    expect(fakes.home?.getSnapshot().waiting).toEqual([])
    // Its row is still here, its audio lost, and is set aside.
    fakes.jobs = record([id], false)
    for (const kept of fakes.jobs.state.voice)
      Object.assign(kept, { standing: "set-aside", setAsideAt: at })
    fakes.home?.owe(id, at, "jobs")
    await sendVoice(listing, AT_PAIRING)
    expect(marks).toHaveLength(1)
    expect(fakes.home?.getSnapshot().aside.owed).toEqual([])
  })

  it("VO5: one home listed earlier in the launch, its copy on the shelf now, waits till it is sent, its mark with it", async () => {
    const noteOf = (id: string): VoiceOut => ({
      id,
      of: "jobs",
      ref: "2026-10-25:pick-1",
      at: "2026-10-25T03:10:00.000Z",
      contentType: "audio/webm",
    })
    const asked: Array<string> = []
    const failing: HomeCall = (method, path) => {
      asked.push(path)
      return Promise.resolve(
        method === "GET"
          ? { status: 200, body: JSON.stringify({ notes: [{ id: "again" }] }) }
          : { status: path.includes("/set-aside") ? 204 : 500, body: "" }
      )
    }
    const storage = memoryStorage()
    setUp(5, {}, { storage })
    await fakes.home?.copy(noteOf("again"), new Blob(["x"]))
    // The record keeps it waiting; the shelf has no copy of it any more.
    setUp(5, {}, { storage })
    await sendVoice(failing, AT_PAIRING)
    expect(asked).toEqual(["/voice-notes/kept?of=jobs&note=again"])
    expect(fakes.home?.getSnapshot().waiting).toEqual([])

    // Copied anew and set aside, behind two home fails at.
    for (const id of ["first", "second", "again"])
      await fakes.home?.copy(noteOf(id), new Blob(["x"]))
    fakes.home?.owe("again", "2026-10-25T03:20:00.000Z", "jobs")
    asked.length = 0
    expect((await sendVoice(failing, AT_PAIRING)).kind).toBe("failed")
    expect(asked).toHaveLength(2)
    const now = fakes.home?.getSnapshot()
    expect(now?.waiting.map(({ id }) => id)).toContain("again")
    expect(now?.aside.owed.map(({ id }) => id)).toEqual(["again"])
  })

  it("VO5, HLS1: one home lost the sound of, copied anew and that copy gone too, is said to be gone though home's list names it, as is one never copied", async () => {
    const storage = memoryStorage()
    setUp(5, { again: new Blob(["a"]), row: new Blob(["b"]) }, { storage })
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    for (const id of ["again", "row"])
      fakes.home?.heardSound(id, PAIRING, false)
    await fakes.home?.copy(
      {
        id: "again",
        of: "jobs",
        ref: "2026-10-25:pick-1",
        at: "2026-10-25T03:10:00.000Z",
        contentType: "audio/webm",
      },
      new Blob(["a"])
    )
    // The copy is gone from the shelf, and both from their own store.
    setUp(5, { again: null, row: null }, { storage })
    const asked: Array<string> = []
    const listing: HomeCall = (method, path, body) => {
      if (method !== "GET") return send(method, path, body)
      asked.push(path)
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ notes: [{ id: "again" }, { id: "row" }] }),
      })
    }
    expect(await sendVoice(listing, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(asked).toEqual([])
    const now = fakes.home?.getSnapshot()
    expect(now?.waiting).toEqual([])
    expect(now?.refused).toMatchObject([{ id: "again", because: "gone" }])
    expect(renderHook(() => useUnsendable()).result.current.gone).toBe(1)
  })

  it("VO5: the lane moves as a copy pass ends, so home is asked for one it found gone", async () => {
    setUp(5, {})
    // An empty pass first, whatever the tests before left.
    await sendVoice(send, AT_PAIRING)
    setUp(5, { lost: null })
    const moved = vi.fn()
    const stop = voiceLane.subscribe(moved)
    try {
      copySoon()
      expect(voiceLane.revision()).toBe(0)
      await copyRunning()
      expect(moved).toHaveBeenCalledTimes(1)
      expect(voiceLane.revision()).toBe(1)
    } finally {
      stop()
    }
  })

  it("fails as the phone's fault when a note's audio can't be read, and goes on to the next", async () => {
    setUp(5, { broken: new Error("read failed"), v2: new Blob(["b"]) })
    expect(await sendVoice(send, AT_PAIRING)).toEqual({
      kind: "failed",
      why: "fault",
    })
    expect(fakes.home?.getSnapshot().held).toEqual(["v2"])
    expect(waiting()).toBe(1)
  })

  it("VO3 (#4250): sends straight from its store a note whose copy storage won't note", async () => {
    const storage = {
      ...memoryStorage(),
      setItem: (): void => {
        throw new Error("quota")
      },
    }
    setUp(5, { v1: new Blob(["a"]) }, { storage })
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(fakes.home?.getSnapshot()).toMatchObject({
      held: ["v1"],
      roomless: [],
    })
    expect(waiting()).toBe(0)
  })

  it("MIC3: says a note is kept on this phone, going home while its copy waits and the phone is paired, then on home since this phone heard so; one no lane carries stays kept on this phone", async () => {
    const heard = "2026-11-01T09:15:00.000Z"
    setUp(5, { v1: new Blob(["a"]) }, { now: () => Date.parse(heard) })
    expect(voiceKept("v1")).toEqual(ON_PHONE)
    expect(homeWord("v1")).toEqual({ says: "not-yet", until: null })

    const busy: HomeCall = () => Promise.resolve({ status: 503, body: "" })
    expect((await sendVoice(busy, AT_PAIRING)).kind).toBe("failed")
    expect(homeWord("v1")).toEqual({ says: "going" })
    // Unpaired, its copy goes nowhere: kept here until paired again.
    fakes.paired = "unpaired"
    expect(homeWord("v1")).toEqual({ says: "not-yet", until: "paired" })
    // While the pairing record is read, on this phone, and nothing said of
    // home (PO1, #3157).
    fakes.paired = "reading"
    expect(voiceKept("v1")).toEqual({ place: "unknown" })
    expect(homeWord("v1")).toEqual({ says: "unread" })
    fakes.paired = "paired"
    expect(homeWord("v1")).toEqual({ says: "going" })

    // My data hears the pairing become known (#3152), once, and from
    // then on every take's place is known.
    fakes.paired = "reading"
    let heardKnown = 0
    const others = new Set(fakes.linkListeners)
    whenPlacesKnown(() => {
      heardKnown += 1
    })
    // Its own listener alone: the lane's watchers hear the link as well.
    const mine = (): Array<() => void> =>
      [...fakes.linkListeners].filter((listener) => !others.has(listener))
    for (const listener of mine()) listener()
    expect(heardKnown).toBe(0)
    fakes.paired = "unpaired"
    const [heard1] = mine()
    heard1()
    heard1()
    expect(heardKnown).toBe(1)
    expect(mine()).toEqual([])
    expect(voiceKept("v1")).toEqual(ON_PHONE)
    // Known already: heard at once, with nothing to wait on.
    whenPlacesKnown(() => {
      heardKnown += 1
    })
    expect(heardKnown).toBe(2)
    expect(mine()).toEqual([])
    fakes.paired = "paired"

    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(voiceKept("v1")).toEqual({ place: "home", since: heard })
    expect(homeWord("v1")).toEqual({ says: "has", since: heard })
    // Whose word that is waits for the pairing at each launch: checked, not
    // taken for another home's, whether its sound is still here or not.
    const at = (): ReadonlyArray<string | undefined> =>
      [true, false].map(
        (away) =>
          placeOfTake({
            id: "v1",
            answers: "x",
            durationMs: 1_000,
            recordedAt: heard,
            standing: "current",
            kept: voiceKept("v1"),
            ...(away ? { away } : {}),
          })?.at
      )
    fakes.paired = "reading"
    expect(at()).toEqual(["checking", "checking"])
    expect(homeWord("v1")).toEqual({ says: "unread" })
    // Unpaired, before the record follows it: another home's.
    fakes.paired = "unpaired"
    expect(at()).toEqual(["sent", "phone"])
    expect(homeWord("v1")).toEqual({ says: "not-yet", until: "paired" })
    fakes.paired = "paired"
    // Rust Rounds' notes go home in no lane yet (RR6, #2237).
    expect(voiceKept("rust-rounds-note")).toEqual(ON_PHONE)
  })

  it("offers a Jobs note whose share arrived like any other, and names it gone when its audio is (LG1)", async () => {
    setUp(5, { r1: null, r2: null }, { arrived: true })
    const gone = (): number =>
      renderHook(() => useUnsendable()).result.current.gone
    // Nothing is said while home gives no answer, and it is asked again (VO5).
    const answering =
      (status: number): HomeCall =>
      (method, path, body) =>
        method === "GET"
          ? Promise.resolve({
              status,
              body: JSON.stringify({ notes: [{ id: "r2" }] }),
            })
          : send(method, path, body)
    await sendVoice(answering(503), AT_PAIRING)
    expect(waiting()).toBe(0)
    expect(gone()).toBe(0)
    expect(voiceLane.revision()).toBe(2)
    // Nor by a game's row: whether home has it isn't known yet.
    const before = gameKept.getSnapshot()
    for (const id of ["r1", "r2"]) expect(before(id).here).toBeNull()
    const moved = vi.fn()
    const stop = gameKept.subscribe(moved)
    // Home has r2, and lacks r1.
    expect(await sendVoice(answering(200), AT_PAIRING)).toEqual({
      kind: "synced",
    })
    expect(gone()).toBe(1)
    expect(voiceLane.revision()).toBe(0)
    // On neither: a game's row says its sound is gone (#4348). r2 is on home.
    stop()
    expect(moved).toHaveBeenCalled()
    expect(gameKept.getSnapshot()("r1")).toEqual({
      kept: { place: "phone" },
      here: false,
    })
    expect(gameKept.getSnapshot()("r2")).toEqual({
      kept: { place: "home", since: null },
      here: false,
    })
  })
})

/** The takes Studio's store lists, as a test sets them. */
let studioLists: ReadonlyArray<string> = ["t1"]
/** What Studio is told the home paired with now holds. */
let studioHolds: (id: string) => boolean = () => false
/** Whether Studio's store fails to list its takes. */
let studioUnread = false

/**
 * Hands Studio's store in, as its route does: one take, t1, home doesn't hold
 * yet. `keepStudio` has no undo, so every test after sees it too.
 */
function handStudioIn(): void {
  // Studio's other desks, whose shelves nothing here opens, hold none of it.
  for (const desk of [
    ideaTakesDesk,
    ideaBundleDesk,
    ideaRedoDesk,
    libraryTakesDesk,
  ])
    vi.spyOn(desk, "letGoDeleted").mockResolvedValue(undefined)
  const take = new Blob(["take"])
  keepStudio({
    store: {
      list: () =>
        studioUnread
          ? Promise.reject(new Error("unread"))
          : Promise.resolve([]),
      audio: (project: string, asked: string) =>
        Promise.resolve(
          project === "p1" && studioLists.includes(asked) ? take : null
        ),
      friction: () => Promise.resolve([]),
      letGoFriction: () => Promise.resolve(),
      subscribe: () => (): void => undefined,
    },
    timeLog: () => [],
    notesForHome: () =>
      studioLists.map((id) => ({
        id,
        ref: `p1:s1:${id}`,
        at: "2026-10-29T08:00:00.000Z",
        contentType: "audio/webm",
        project: "p1",
      })),
    letGoHeldTakes: () => Promise.resolve(0),
    letGoDeletedTakes: (deleted) => {
      if (fakes.deleteFails) return Promise.reject(new Error("disk full"))
      fakes.deleted.push([...deleted])
      return Promise.resolve(!fakes.projectUnread)
    },
    letGo: () => fakes.letGo,
    keeps: () => (fakes.letGo === "drive" ? "drive" : undefined),
    atHome: (holds): void => {
      studioHolds = holds
    },
    waitingIds: () => fakes.waitingIds,
    letGoOnDrive: (onDrive) => {
      fakes.onDrive.push([...onDrive])
      return Promise.resolve(1)
    },
    sittingKey: () => "s",
    videosForHome: () => fakes.videos,
  })
}

describe("a run's notes, over several runs (VO1)", () => {
  it("VO1: sends the note behind two home fails at on the next run, before them", async () => {
    setUp(5, {
      f1: new Blob(["a"]),
      f2: new Blob(["b"]),
      f3: new Blob(["c"]),
    })
    const asked: Array<string> = []
    const failing: HomeCall = (method, path, init) => {
      const id = path.split("/")[2]?.split("?")[0] ?? ""
      asked.push(id)
      return id === "f1" || id === "f2"
        ? Promise.resolve({ status: 500, body: "" })
        : send(method, path, init)
    }
    await sendVoice(failing, AT_PAIRING)
    expect(asked).toEqual(["f1", "f2"])
    await sendVoice(failing, AT_PAIRING)
    expect(asked[2]).toBe("f3")
    expect(fakes.home?.getSnapshot().held).toContain("f3")
  })
})

describe("a recording's own store, as a new launch finds it (VO5)", () => {
  /** The lane of a launch no page has handed a store to yet. */
  async function launch(): Promise<{
    run: typeof sendVoice
    own: typeof ownAudio
  }> {
    vi.resetModules()
    return {
      run: (await import("@/lib/home-link/voice-run")).sendVoice,
      own: (await import("@/lib/home-link/voice-candidates")).ownAudio,
    }
  }
  const noteOf = (id: string, of: VoiceOut["of"]): VoiceOut => ({
    id,
    of,
    ref: "r",
    at: "2026-10-29T08:00:00.000Z",
    contentType: "audio/webm",
  })

  it("VO5: says a store has no recording only where it could say so", async () => {
    setUp(5, { v1: new Blob(["a"]), broken: new Error("read failed") })
    const { own } = await launch()
    // Not handed in, and a Rust Rounds take home may be too old to be sent.
    expect(await own(noteOf("b1", "soundbite"))).toBeUndefined()
    expect(await own(noteOf("t1", "studio"))).toBeUndefined()
    expect(await own(noteOf("w1", "rust-round"))).toBeUndefined()
    // Its read failed.
    expect(await own(noteOf("broken", "jobs"))).toBeUndefined()
    expect(await own(noteOf("v1", "jobs"))).toBeInstanceOf(Blob)
    expect(await own(noteOf("none", "jobs"))).toBeNull()
    // One that left once home held it is never sent again (LG1).
    fakes.scene = [
      { id: "s1", durationMs: 1, mimeType: "audio/webm", at: "", onHome: true },
    ]
    expect(await own(noteOf("s1", "scene"))).toBeNull()
  })

  it("VO5: a move of a take that waits for Studio's store waits with it", async () => {
    const storage = memoryStorage()
    setUp(5, {}, { storage })
    await fakes.home?.copy(noteOf("t5", "studio"), new Blob(["take"]))
    // The record keeps it waiting; the shelf has no copy of it any more.
    setUp(5, {}, { storage })
    conveyor.owed = [
      {
        move: "m-t5",
        take: "t5",
        from: "canned",
        to: "cooking",
        at: "2026-10-29T09:00:00.000Z",
        seq: 0,
        labels: null,
        comment: null,
      },
    ]
    const { run } = await launch()
    const asked: Array<string> = []
    const recording: HomeCall = (method, path, init) => {
      asked.push(path)
      return send(method, path, init)
    }
    try {
      expect(await run(recording, AT_PAIRING)).toEqual({ kind: "synced" })
      expect(asked).toEqual(["/voice-notes/kept?of=studio&note=t5"])
      expect(fakes.home?.getSnapshot()).toMatchObject({
        refused: [],
        waiting: [{ id: "t5" }],
      })
    } finally {
      conveyor.owed = []
      conveyor.answered = []
    }
  })
})

describe("Studio's takes, once its route hands them in (ST12)", () => {
  it("are counted waiting once read, copied for home as studio notes, and not counted once held", async () => {
    setUp(5, {})
    expect(waiting()).toBe(0)
    handStudioIn()
    const sent: Array<string> = []
    const recording: HomeCall = (method, path, init) => {
      sent.push(path)
      return send(method, path, init)
    }
    expect(await sendVoice(recording, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(fakes.home?.getSnapshot().held).toEqual(["t1"])
    expect(sent.some((path) => path.includes("of=studio"))).toBe(true)
    expect(waiting()).toBe(0)
    // No choice yet: home is not asked which takes Drive has.
    expect(sent.some((path) => path.includes("on-drive"))).toBe(false)
  })

  it("VO2: a Studio take tried again is judged by Studio's store as this pass reads it, never by an earlier list", async () => {
    setUp(5, {})
    const home = fakes.home
    if (home === null) throw new Error("no home")
    // t7, refused and tried again, before Studio's store lists it.
    const t7 = {
      id: "t7",
      of: "studio" as const,
      ref: "p1:s1:t7",
      at: "2026-10-29T08:00:00.000Z",
      contentType: "audio/webm",
    }
    await home.copy(t7, new Blob(["take"]))
    home.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "t7",
      why: "x",
      because: "fields",
    })
    home.retry("t7")
    handStudioIn()
    studioLists = ["t7"]
    try {
      await sendVoice(send, AT_PAIRING)
    } finally {
      studioLists = ["t1"]
    }
    expect(home.getSnapshot()).toMatchObject({ refused: [], held: ["t7"] })
  })

  it.each([
    { read: true, held: ["t5"], waiting: [] },
    { read: false, held: [], waiting: ["t5"] },
  ])(
    "VO5: a take whose copy is gone goes from Studio's own store, and is never said gone while that can't be read (read: $read)",
    async ({ read, held, waiting: still }) => {
      const storage = memoryStorage()
      setUp(5, {}, { storage })
      handStudioIn()
      await fakes.home?.copy(
        {
          id: "t5",
          of: "studio",
          ref: "p1:s1:t5",
          at: "2026-10-29T08:00:00.000Z",
          contentType: "audio/webm",
        },
        new Blob(["take"])
      )
      // The record keeps it waiting; the shelf has no copy of it any more.
      setUp(5, {}, { storage })
      studioUnread = !read
      if (read) studioLists = ["t5"]
      try {
        const run = sendVoice(send, AT_PAIRING)
        // The videos' step reads the same list, and ends the run on it.
        if (read) await run
        else await expect(run).rejects.toThrow("unread")
      } finally {
        studioUnread = false
        studioLists = ["t1"]
      }
      const now = fakes.home?.getSnapshot()
      expect(now?.refused).toEqual([])
      expect(now?.held).toEqual(held)
      expect(now?.waiting.map(({ id }) => id)).toEqual(still)
    }
  )

  it("MD3: home's receipt retires a copy still waiting for an answer this phone never heard, and lets Studio's take go", async () => {
    setUp(5, {})
    handStudioIn()
    const unanswered: HomeCall = () => Promise.reject(new Error("no answer"))
    // Home stored the upload, and its answer never came back.
    await expect(sendVoice(unanswered, AT_PAIRING)).rejects.toThrow()
    expect(fakes.home?.getSnapshot().waiting.map((note) => note.id)).toEqual([
      "t1",
    ])
    fakes.deleted = []
    expect(await letGoDeleted("studio", ["t1"])).toBe(true)
    expect(fakes.home?.getSnapshot().waiting).toEqual([])
    expect(await fakes.home?.keeping.audio("t1")).toBeNull()
    expect(fakes.deleted).toEqual([["t1"]])
  })

  it("DHG1: a take home deleted, named by a project this build can't read, stays noted until one can let it go (#4422)", async () => {
    setUp(5, {})
    handStudioIn()
    fakes.projectUnread = true
    onTestFinished(() => {
      fakes.projectUnread = false
    })
    expect(await letGoDeleted("studio", ["t8"], "home-a")).toBe(false)
    expect(deletedHere().map(({ id }) => id)).toContain("t8")
    fakes.projectUnread = false
    await letGoDeletedHere()
    expect(deletedHere().map(({ id }) => id)).not.toContain("t8")
  })

  it("LA23: a copy whose take Studio couldn't let go stays waiting, held back for the launch, and the next launch's deleted_for_good lets it go", async () => {
    setUp(5, {})
    handStudioIn()
    const deletedForGood: HomeCall = () =>
      Promise.resolve({
        status: 409,
        body: JSON.stringify({ error: { code: "deleted_for_good" } }),
      })
    fakes.deleted = []
    fakes.deleteFails = true
    try {
      await sendVoice(deletedForGood, AT_PAIRING)
      expect(fakes.home?.getSnapshot()).toMatchObject({
        waiting: [{ id: "t1" }],
        refused: [],
      })
    } finally {
      fakes.deleteFails = false
    }
    const sent: Array<string> = []
    const counting: HomeCall = (method, path, init) => {
      sent.push(path)
      return deletedForGood(method, path, init)
    }
    await sendVoice(counting, AT_PAIRING)
    expect(sent.filter((path) => path.startsWith("/voice-notes/t1"))).toEqual(
      []
    )
    // Home said it was deleted: no recording it lacks (RGF1).
    expect(voiceLane.urgency()).toBe("awaited")
    // The next launch's runtime holds nothing back.
    fakes.home?.deletedHeldBack.clear()
    await sendVoice(counting, AT_PAIRING)
    expect(fakes.home?.getSnapshot()).toMatchObject({
      waiting: [],
      refused: [],
    })
    expect(fakes.deleted).toEqual([["t1"]])
  })

  /**
   * LG1 (HF11): home's word that Drive has a take is asked for only under
   * "Keep each until Drive has it too", after the notes synced, and lets go
   * only what home named; a read that fails lets nothing go.
   */
  describe("home's word on which takes Drive has (LG1, HF11)", () => {
    beforeAll(handStudioIn)

    it.each([
      ["home", false],
      [null, false],
      ["drive", true],
    ] as const)(
      "LG1: with the choice %s, home is asked which takes Drive has: %s",
      async (letGo, asked) => {
        setUp(5, {})
        fakes.letGo = letGo
        fakes.waitingIds = ["t1", "t:9"]
        fakes.onDrive = []
        const sent: Array<string> = []
        const answering: HomeCall = (method, path, init) => {
          sent.push(path)
          if (path.startsWith("/voice-notes/on-drive"))
            return Promise.resolve({
              status: 200,
              body: JSON.stringify({
                onDrive: [{ note: "t1", listedAt: "2026-11-01T09:15:00.000Z" }],
              }),
            })
          return send(method, path, init)
        }
        expect(await sendVoice(answering, AT_PAIRING)).toEqual({
          kind: "synced",
        })
        expect(sent.includes("/voice-notes/on-drive?ids=t1,t%3A9")).toBe(asked)
        expect(fakes.onDrive).toEqual(asked ? [["t1"]] : [])
      }
    )

    it("asks which takes Drive has once for runs moments apart, and again after a while, of other takes, or where home couldn't say (#4572)", async () => {
      setUp(5, {})
      fakes.letGo = "drive"
      let now = Date.now()
      const clock = vi.spyOn(Date, "now").mockImplementation(() => now)
      let status = 404
      const asked: Array<string> = []
      const answering: HomeCall = (method, path, init) => {
        if (!path.startsWith("/voice-notes/on-drive"))
          return send(method, path, init)
        asked.push(path)
        return Promise.resolve({
          status,
          body: JSON.stringify({ onDrive: [] }),
        })
      }
      const run = async (ids: ReadonlyArray<string>): Promise<number> => {
        asked.length = 0
        fakes.waitingIds = ids
        await sendVoice(answering, AT_PAIRING)
        return asked.length
      }
      expect(await run(["d1"])).toBe(1)
      status = 200
      expect(await run(["d1"])).toBe(1)
      expect(await run(["d1"])).toBe(0)
      expect(await run(["d1", "d2"])).toBe(1)
      now += FRESH_MS
      expect(await run(["d1", "d2"])).toBe(1)
      clock.mockRestore()
      fakes.letGo = null
    })

    it("LG1: a home that can't say which takes Drive has lets none go, and the run still ends as its notes did", async () => {
      setUp(5, {})
      fakes.letGo = "drive"
      fakes.waitingIds = ["t1"]
      fakes.onDrive = []
      const old: HomeCall = (method, path, init) =>
        path.startsWith("/voice-notes/on-drive")
          ? Promise.resolve({ status: 404, body: "{}" })
          : send(method, path, init)
      expect(await sendVoice(old, AT_PAIRING)).toEqual({ kind: "synced" })
      expect(fakes.onDrive).toEqual([])
      fakes.letGo = null
    })

    it("CBU1: a run that steps aside as it asks reports no failure, and lets none go", async () => {
      setUp(5, {})
      fakes.letGo = "drive"
      fakes.waitingIds = ["t1"]
      fakes.onDrive = []
      vi.mocked(reportFailure).mockClear()
      const steppingAside: HomeCall = (method, path, init) =>
        path.startsWith("/voice-notes/on-drive")
          ? Promise.reject(new SyncStoppedError())
          : send(method, path, init)
      await sendVoice(steppingAside, AT_PAIRING)
      expect(vi.mocked(reportFailure)).not.toHaveBeenCalled()
      expect(fakes.onDrive).toEqual([])
      fakes.letGo = null
    })
  })

  it("HLS1: one home has no sound for is held no more, so nothing lets it go, and is sent again", async () => {
    setUp(5, {})
    studioLists = ["t1", "t2"]
    const sent: Array<string> = []
    const sending: HomeCall = (method, path, body) => {
      sent.push(decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? ""))
      return send(method, path, body)
    }
    expect(await sendVoice(sending, AT_PAIRING)).toEqual({ kind: "synced" })
    tellWhereKept()
    expect([...heldIds()]).toEqual(expect.arrayContaining(["t1", "t2"]))
    expect([studioHolds("t1"), studioHolds("t2")]).toEqual([true, true])

    sent.length = 0
    heardOfSound(pairedAs(), "t1", false)
    // What `letGoHeld` lets go of, every kind; and what Studio asks before
    // its choice, its change or Drive's word lets a take go.
    expect(heldIds().has("t1")).toBe(false)
    expect(heldIds().has("t2")).toBe(true)
    // Its rows say so, wherever they are (#4348).
    expect(homeWord("t1")).toEqual({ says: "lost" })
    expect([...lackedNow()]).toEqual(["t1"])
    expect(lackedNow()).toBe(lackedNow())
    const kept = gameKept.getSnapshot()
    expect(kept("t1").kept).toEqual({ place: "phone", soundless: true })
    expect(kept("t2").kept).toMatchObject({ place: "home" })
    expect(gameKept.getSnapshot()).toBe(kept)
    expect([studioHolds("t1"), studioHolds("t2")]).toEqual([false, true])

    expect(await sendVoice(sending, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(sent).toEqual(["t1"])
    expect(heldIds().has("t1")).toBe(true)
    expect(studioHolds("t1")).toBe(true)
    expect(voiceKept("t1")).toMatchObject({ place: "home" })
    expect(homeWord("t1")).toMatchObject({ says: "has" })
    expect([...lackedNow()]).toEqual([])
    expect(gameKept.getSnapshot()).not.toBe(kept)
    expect(gameKept.getSnapshot()("t1").kept).toMatchObject({ place: "home" })
    studioLists = ["t1"]
  })
})

describe("the drama's scene notes (HF2)", () => {
  it("sends one recorded and never shared, as the next scene's", async () => {
    setUp(5, {})
    fakes.scene = [
      {
        id: "s1",
        durationMs: 4000,
        mimeType: "audio/mp4",
        at: "2026-10-31T08:00:00.000Z",
      },
    ]
    const sent: Array<string> = []
    const recording: HomeCall = (method, path, init) => {
      sent.push(path)
      return send(method, path, init)
    }
    expect(await sendVoice(recording, AT_PAIRING)).toEqual({ kind: "synced" })
    // `toContain`, not `toEqual`: Studio's take, once its test has handed it
    // in, stays handed in for the module (`keepStudio` has no undo), so it
    // goes too.
    expect(fakes.home?.getSnapshot().held).toContain("s1")
    expect(sent).toContain(
      "/voice-notes/s1?of=scene&ref=next-scene&at=2026-10-31T08%3A00%3A00.000Z"
    )
  })
})

describe("the soundbites, once the app's start hands them in (HF5)", () => {
  /** What the soundbites' store answers its next list with. */
  let listed: () => Promise<Array<Soundbite>> = () => Promise.resolve([])
  /** How they ask whether home has no sound for one (OHS1). */
  let lacksSound: ((id: string) => boolean) | undefined
  /** The bites whose audio their store was asked to let go. */
  const left: Array<string> = []
  const bite: Soundbite = {
    id: "b1",
    recordedAt: "2026-10-31T08:30:00.000Z",
    durationMs: 5000,
    mimeType: "audio/webm",
    bytes: 4,
    context: {
      source: "reminder",
      lastSessionAt: null,
      openSessions: 0,
      timeZone: "UTC",
    },
  }
  // Last: `keepSoundbites` has no undo, so every test after would list them.
  beforeAll(() => {
    keepSoundbites({
      store: {
        list: () => listed(),
        audio: (id: string) =>
          Promise.resolve(id === "b1" ? new Blob(["bite"]) : null),
        subscribe: () => (): void => undefined,
        letGoDeleted: () => Promise.resolve(),
        letGoOnHome: (ids): Promise<void> => {
          left.push(...ids)
          return Promise.resolve()
        },
      },
      audioFrom: (_next, _none, lacks): void => {
        lacksSound = lacks
      },
    })
  })

  it("are copied as soundbites, and each read tells the lane's count", async () => {
    setUp(5, {})
    listed = (): Promise<Array<Soundbite>> => Promise.resolve([bite])
    const heard = vi.fn()
    const stop = storesRead.subscribe(heard)
    const sent: Array<string> = []
    const recording: HomeCall = (method, path, init) => {
      sent.push(path)
      return send(method, path, init)
    }
    expect(await sendVoice(recording, AT_PAIRING)).toEqual({ kind: "synced" })
    stop()
    expect(heard).toHaveBeenCalled()
    expect(fakes.home?.getSnapshot().held).toContain("b1")
    expect(sent.some((path) => path.includes("of=soundbite"))).toBe(true)
  })

  it("OHS1: have each told of when home answers it has no sound for it", async () => {
    setUp(5, {})
    listed = (): Promise<Array<Soundbite>> => Promise.resolve([bite])
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    tellWhereKept()
    expect(lacksSound?.("b1")).toBe(false)
    heardOfSound(pairedAs(), "b1", false)
    expect(lacksSound?.("b1")).toBe(true)
    heardOfSound(pairedAs(), "b1", true)
    expect(lacksSound?.("b1")).toBe(false)
  })

  it("that can't be listed are reported, fail the run as the phone's fault, and hold back none of the others", async () => {
    setUp(5, { v1: new Blob(["a"]) })
    fakes.scene = [
      {
        id: "s1",
        durationMs: 4000,
        mimeType: "audio/mp4",
        at: "2026-10-31T09:00:00.000Z",
      },
    ]
    listed = (): Promise<Array<Soundbite>> =>
      Promise.reject(new Error("metadata unreadable"))
    vi.mocked(reportFailure).mockClear()
    expect(await sendVoice(send, AT_PAIRING)).toEqual({
      kind: "failed",
      why: "fault",
    })
    // The Jobs note and the scene note after it went all the same.
    expect(fakes.home?.getSnapshot().held).toEqual(
      expect.arrayContaining(["v1", "s1"])
    )
    expect(vi.mocked(reportFailure)).toHaveBeenCalledWith(
      expect.objectContaining({ port: "voice notes (list soundbites)" })
    )
  })

  it("stay until home holds their record too, not their audio alone (LG1)", async () => {
    setUp(5, {})
    listed = (): Promise<Array<Soundbite>> => Promise.resolve([bite])
    localStorage.removeItem(SENT_KEY)
    left.length = 0
    const stop = watchVoiceNotes()
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(fakes.home?.getSnapshot().held).toContain("b1")
    expect(left).toEqual([])
    stop()
  })

  it("leave once the pairing is read, though home held them when the app started (LG1, #4276)", async () => {
    setUp(5, {})
    listed = (): Promise<Array<Soundbite>> => Promise.resolve([bite])
    rememberSent(localStorage, readSent(localStorage, PAIRING), {
      notes: { "soundbite:b1": "sha" },
    })
    expect(await sendVoice(send, AT_PAIRING)).toEqual({ kind: "synced" })
    left.length = 0
    fakes.paired = "reading"
    const stop = watchVoiceNotes()
    expect(left).toEqual([])
    fakes.paired = "paired"
    for (const listener of [...fakes.linkListeners]) listener()
    await vi.waitFor(() => {
      expect(left).toContain("b1")
    })
    stop()
  })
})

/** The ideas handed in: the first reading handed in is the one kept. */
const handed: Array<IdeaForHome> = []

describe("Studio's ideas, sent whole (ST26 b)", () => {
  it("go home after the run's notes, are counted waiting until home holds them, and go once", async () => {
    setUp(5, { v1: new Blob(["a"]) })
    const idea = {
      id: "i1",
      createdAt: "2026-11-01T09:00:00.000Z",
      sentAt: "2026-11-01T09:10:00.000Z",
      title: "Why the mic clips",
      topic: "Studio",
      format: "short" as const,
      keywords: [],
      questions: 1,
      answers: [{ question: "what" as const, note: "v1" }],
    }
    const held = (): number | undefined =>
      renderHook(() => voiceLane.useCounts()).result.current.held.ideas
    const before = waiting()
    handed.push(idea)
    keepIdeas({ forHome: () => handed })
    expect(waiting()).toBe(before + 1)
    expect(held()).toBe(0)
    const sent: Array<string> = []
    const recording: HomeCall = (method, path, init) => {
      sent.push(`${method} ${path}`)
      return path.startsWith("/ideas/")
        ? Promise.resolve({
            status: 200,
            body: JSON.stringify({ change: "added", idea }),
          })
        : send(method, path, init)
    }
    expect(await sendVoice(recording, AT_PAIRING)).toEqual({ kind: "synced" })
    const put = sent.indexOf("PUT /ideas/i1")
    expect(put).toBeGreaterThan(-1)
    expect(
      sent.slice(0, put).some((line) => line.includes("/voice-notes/v1"))
    ).toBe(true)
    expect(waiting()).toBe(0)
    expect(held()).toBe(1)

    sent.length = 0
    await sendVoice(recording, AT_PAIRING)
    expect(sent.filter((line) => line.startsWith("PUT /ideas/"))).toEqual([])
  })
})

describe("Studio's takes on the conveyor (CONVEYOR1)", () => {
  it("go home last in a run, after what the lane carried before them", async () => {
    setUp(5, { v1: new Blob(["a"]) })
    conveyor.owed = [
      {
        move: "m1",
        take: "t1",
        from: "in-the-oven",
        to: "cooking",
        at: "2026-11-13T10:00:00.000Z",
        seq: 0,
        labels: null,
        comment: null,
      },
    ]
    conveyor.answered = []
    const sent: Array<string> = []
    const recording: HomeCall = (method, path, init) => {
      sent.push(`${method} ${path}`)
      return path === "/voice-notes/t1/station"
        ? Promise.resolve({
            status: 200,
            body: JSON.stringify({
              change: "moved",
              take: { id: "t1", station: "cooking", seq: 1 },
            }),
          })
        : send(method, path, init)
    }
    expect(await sendVoice(recording, AT_PAIRING)).toEqual({ kind: "synced" })
    expect(sent.at(-1)).toBe("POST /voice-notes/t1/station")
    expect(
      sent.slice(0, -1).some((line) => line.includes("/voice-notes/v1"))
    ).toBe(true)
    expect(conveyor.answered).toEqual(["m1"])
  })

  /** The note, idea, episode note and mark a run carries, each home may fail at. */
  it.each([
    { step: "a note", fails: "/voice-notes/v1?", behind: "v1" },
    { step: "an idea", fails: "/ideas/", behind: null },
    { step: "an episode note", fails: "/feeds/", behind: null },
    {
      step: "a set-aside mark",
      fails: "/voice-notes/v9/set-aside",
      behind: "v9",
    },
    { step: "a video", fails: "/studio/videos/", behind: null },
  ])(
    "STEP1: home failing at $step holds back no other step, but the moves of the take it left behind, and lets none go for a note",
    async ({ step, fails, behind }) => {
      setUp(5, { v1: new Blob(["a"]) })
      handStudioIn()
      fakes.letGo = "drive"
      fakes.waitingIds = ["t1"]
      const home = fakes.home
      if (home === null) throw new Error("no home")
      // v9 left this phone once home held it, and was set aside since.
      home.follow(linkPairing)
      await home.copy(
        {
          id: "v9",
          of: "jobs",
          ref: "e9",
          at: "2026-10-25T08:00:00.000Z",
          contentType: "audio/webm",
        },
        new Blob(["b"])
      )
      home.keeping.answered({ kind: "held", id: "v9", pairing: PAIRING })
      expect(home.getSnapshot().held).toContain("v9")
      home.owe("v9", "2026-10-26T08:00:00.000Z", "jobs")
      const moves = ["t1", "v1", "v9"]
      conveyor.owed = moves.map((take) => ({
        move: `m-${take}`,
        take,
        from: "in-the-oven" as const,
        to: "cooking" as const,
        at: "2026-11-13T10:00:00.000Z",
        seq: 0,
        labels: null,
        comment: null,
      }))
      conveyor.answered = []
      const idea = {
        id: `idea of ${step}`,
        createdAt: "2026-11-01T09:00:00.000Z",
        sentAt: "2026-11-01T09:10:00.000Z",
        title: "Why the mic clips",
        topic: "Studio",
        format: "short" as const,
        keywords: [],
        questions: 1,
        answers: [{ question: "what" as const, note: "v1" }],
      }
      handed.push(idea)
      keepIdeas({ forHome: () => handed })
      const note = {
        id: `note of ${step}`,
        feed: "call" as const,
        episode: "2026-11-13",
        atMs: 1,
        categories: ["shallow" as const],
        writtenAt: "2026-11-14T03:00:00.000Z",
      }
      episodeFeedback.keep(note)
      fakes.videos = [
        {
          key: "w1/1",
          video: "w1",
          rev: 1,
          queuedAt: "2026-11-05T17:02:11.123Z",
          // Another each row: home holds the one before.
          body: JSON.stringify(step),
          gone: [],
        },
      ]
      const asked: Array<string> = []
      const ok = (body: object): Promise<HomeAnswer> =>
        Promise.resolve({ status: 200, body: JSON.stringify(body) })
      const failing: HomeCall = (method, path, init) => {
        asked.push(path)
        if (path.startsWith(fails)) {
          return Promise.resolve({ status: 500, body: "" })
        }
        const moved = /^\/voice-notes\/(.+)\/station$/.exec(path)?.[1]
        if (moved !== undefined) {
          return ok({
            change: "moved",
            take: { id: moved, station: "cooking", seq: 1 },
          })
        }
        if (path.includes("/set-aside")) {
          return Promise.resolve({ status: 204, body: "" })
        }
        if (path.startsWith("/ideas/")) return ok({ change: "added", idea })
        if (path === "/studio/videos") return ok({ videos: [] })
        if (path.startsWith("/studio/videos/")) return ok({ change: "added" })
        if (path.startsWith("/feeds/")) {
          const sent: unknown = JSON.parse(String(init))
          return ok({ change: "added", note: sent })
        }
        return send(method, path, init)
      }
      const ended = await sendVoice(failing, AT_PAIRING)
      expect(ended).toMatchObject({
        kind: "failed",
        why: expect.stringContaining("home answered 500"),
      })
      for (const step of [
        "/voice-notes/v1?",
        "/ideas/",
        "/feeds/",
        "/studio/videos/w1/queued/1",
      ]) {
        expect(
          asked.some((path) => path.startsWith(step)),
          step
        ).toBe(true)
      }
      expect(asked.some((path) => path.includes("v9/set-aside"))).toBe(true)
      expect(conveyor.answered).toEqual(
        moves.filter((take) => take !== behind).map((take) => `m-${take}`)
      )
      // Home's word on Drive waits for every note to go (LG1).
      expect(asked.some((path) => path.includes("on-drive"))).toBe(
        step !== "a note"
      )
      handed.length = 0
      fakes.videos = []
      fakes.letGo = null
    }
  )
})

// Last: what is said here stays counted for the page's life.
describe("what a spoken note is about", () => {
  it("sends what a spoken note is about with the run it asks for, once the note itself has gone (#4724)", async () => {
    setUp(9, { v1: new Blob(["a"]), v2: new Blob(["b"]) })
    serves.fits = true
    onTestFinished(() => {
      serves.fits = false
      saidAbout.forget(["v1", "v2"])
    })
    const abouts: Array<string> = []
    const home: HomeCall = (method, path, body) => {
      if (path.includes("/about?")) {
        abouts.push(`${method} ${path}`)
        return Promise.resolve({ status: 204, body: "" })
      }
      return path.includes("/v2?")
        ? Promise.resolve({ status: 500, body: "" })
        : send(method, path, body)
    }
    let moves = 0
    onTestFinished(voiceLane.subscribe(() => (moves += 1)))
    const before = voiceLane.revision()
    const at = new Date("2027-01-04T10:00:00.000Z")
    expect(saidAbout.say("v1", "app", at)).toBe(true)
    expect(moves).toBe(1)
    expect(voiceLane.revision()).toBe(before + 1)
    // Said again while the first may be on its way: a run of its own.
    saidAbout.say("v1", "this", at)
    expect(voiceLane.revision()).toBe(before + 2)
    saidAbout.say("v2", "app", at)

    await sendVoice(home, AT_PAIRING)
    expect(abouts).toEqual([
      "PUT /voice-notes/v1/about?is=this&at=2027-01-04T10%3A00%3A00.000Z",
    ])
    expect(saidAbout.owed().map(({ id }) => id)).toEqual(["v2"])
    // One home deleted for good is owed nothing.
    await letGoDeleted("jobs", ["v2"])
    expect(saidAbout.owed()).toEqual([])
  })
})
