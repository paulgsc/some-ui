/** @vitest-environment node */
import { inMemoryStorage } from "@some-ui/core-utils"
import type { Idea, Shot, ShotTime } from "@some-ui/video-render"
import { REVIEW_SCHEMA } from "@some-ui/video-render"
import type {
  HomeReach,
  Listened,
  Listening,
  Playback,
  StartRecording,
  Take,
  TakeDeadlines,
  TurnListener,
  StorageRoom,
} from "@some-ui/voice-capture"
import { setStorageRoom } from "@some-ui/voice-capture"
import {
  simulatedMicrophone,
  simulatedPage,
  simulatedPlayer,
  SPEAKING,
} from "@some-ui/voice-capture/testing"
import { episodeProjectOf } from "@soundbites/fixtures"
import { soundbiteAudioFrom } from "@soundbites/lib/home-held"
import {
  run,
  shot,
  started,
  take,
} from "@soundbites/lib/project/__tests__/fixture"
import { projectFile, readProjectFile } from "@soundbites/lib/project/file"
import { finishOf } from "@soundbites/lib/project/finish"
import { letGoHeldTakes } from "@soundbites/lib/project/home"
import { primerAt } from "@soundbites/lib/project/lookup"
import { memoryProjectStore } from "@soundbites/lib/project/memory-store"
import type { CutListShape, Project } from "@soundbites/lib/project/model"
import { latest, newProject } from "@soundbites/lib/project/model"
import { cutListOf, TAIL_MS } from "@soundbites/lib/project/script"
import { keptLetGo, LET_GO_KEY } from "@soundbites/lib/studio/let-go-store"
import { step } from "@soundbites/lib/studio/machine"
import type { StudioPorts, StudioRuntime } from "@soundbites/lib/studio/runtime"
import { createStudio } from "@soundbites/lib/studio/runtime"
import {
  projectOf,
  projectsOf,
  unpicked,
  waiting as waitingCount,
} from "@soundbites/lib/studio/selectors"
import type {
  OriginFix,
  Speaking,
  StudioOpening,
  StudioState,
} from "@soundbites/lib/studio/state"
import { initialStudioState } from "@soundbites/lib/studio/state"
import { keptTimeLog } from "@soundbites/lib/studio/time-store"
import {
  othersOnPhone,
  showsOnPhone,
  showView,
  startView,
  waitingView,
} from "@soundbites/lib/studio/view"
import { ideaAsking } from "@soundbites/lib/studio/watch"
import { STUDIO_WORDS } from "@soundbites/lib/studio/words"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AT, episodeText, primer, PRIMER_TEXT, speaking } from "./fixture"

const NOW = Date.UTC(2026, 9, 30, 10)

type Running = StudioRuntime & { readonly detach: () => void }

/** A runtime on `memory`, attached; its takes' ids are `prefix` and a count. */
function studio(
  memory: ReturnType<typeof memoryProjectStore>,
  mic: StartRecording = speaking(),
  prefix = "t",
  takeDeadlines?: TakeDeadlines,
  listener?: TurnListener,
  extra: Partial<StudioPorts> = {},
  open: StudioOpening | null = null
): Running {
  let tick = 0
  let ids = 0
  const runtime = createStudio(
    {
      store: memory.store,
      startRecording: mic,
      // Each reading of the clock a second on, so takes are in order.
      now: () => NOW + 1_000 * tick++,
      newId: () => `${prefix}${++ids}`,
      readText: (file) => file.text(),
      onVisibility: (listener) => {
        listener(false)
        return (): void => undefined
      },
      takeDeadlines,
      ...(listener === undefined ? {} : { listener }),
      player: {
        play: (): Playback => ({
          ended: new Promise(() => undefined),
          stop: vi.fn(),
        }),
      },
      ...extra,
    },
    open
  )
  const detach = runtime.attach()
  return { ...runtime, detach }
}

/** Waits until `ready` holds of the runtime's state. */
async function until(
  runtime: StudioRuntime,
  ready: (state: ReturnType<StudioRuntime["getSnapshot"]>) => boolean
): Promise<void> {
  await vi.waitFor(() => expect(ready(runtime.getSnapshot())).toBe(true))
}

function projectIn(runtime: StudioRuntime): Project {
  const project = projectOf(runtime.getSnapshot())
  if (project === null) throw new Error("no project")
  return project
}

function projectsOfState(
  state: ReturnType<StudioRuntime["getSnapshot"]>
): ReadonlyArray<Project> {
  return state.shelf.kind === "read" ? state.shelf.projects : []
}

const settledWrites = (
  state: ReturnType<StudioRuntime["getSnapshot"]>
): boolean =>
  state.inFlight === null && state.queue.length === 0 && state.held.length === 0

async function opened(
  memory = memoryProjectStore(),
  mic: StartRecording = speaking(),
  takeDeadlines?: TakeDeadlines,
  listener?: TurnListener
): Promise<Running> {
  const runtime = studio(memory, mic, "t", takeDeadlines, listener)
  await until(runtime, (state) => state.shelf.kind === "read")
  runtime.dispatch({
    type: "primerPicked",
    file: new Blob([PRIMER_TEXT], { type: "application/json" }),
  })
  await until(
    runtime,
    (state) => projectOf(state) !== null && settledWrites(state)
  )
  return runtime
}

async function recordOne(runtime: StudioRuntime): Promise<void> {
  runtime.dispatch({ type: "recordPressed" })
  await until(runtime, (state) => state.activity.kind === "recording")
  runtime.dispatch({ type: "recordPressed" })
  await until(
    runtime,
    (state) => state.activity.kind === "idle" && settledWrites(state)
  )
}

describe("a primer opened in Studio", () => {
  it("becomes a project whose scenes are the primer's cuts", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const project = projectIn(runtime)
    expect(memory.projects.get(project.id)).toEqual(project)
    const first = latest(project)
    expect(first.author).toBe("claude")
    expect(
      first.cutList.shots.map((shot) => [shot.id, shot.durationMs])
    ).toEqual([
      ["path", 20_000],
      ["miss", 15_000],
      ["next", 10_000],
    ])
    expect(primerAt(project, first.rev)?.title).toBe("Playoff Delta, week 8")
    // The project file reads back as written, primer and all.
    expect(readProjectFile(projectFile(project))).toEqual({
      ok: true,
      value: project,
    })
    expect(runtime.getSnapshot().notice).toBe(
      STUDIO_WORDS.start.opened("Playoff Delta, week 8")
    )
  })

  it("over a video already open, asks; the next version keeps every take", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "notYetPressed" })
    await until(runtime, settledWrites)
    runtime.dispatch({
      type: "primerPicked",
      file: new Blob([PRIMER_TEXT.replace("The one miss", "The miss, again")]),
    })
    await until(runtime, (state) => state.choosing !== null)
    runtime.dispatch({ type: "versionChosen", as: "next" })
    await until(runtime, () => latest(projectIn(runtime)).rev === 3)
    const project = projectIn(runtime)
    expect(project.revisions).toHaveLength(3)
    expect(project.takes).toHaveLength(1)
    // Scene "path" kept its fit to its take through the new primer.
    expect(latest(project).cutList.shots[0]?.take?.outMs).toBe(4_000)
    expect(primerAt(project, 3)?.cuts[1]?.point).toBe("The miss, again")
  })
})

describe("an episode a phone opened before home said episodes (SHOW SH3, FEED6)", () => {
  /** A stored episode of the show Weekly, as `episodeProjectOf` opened one. */
  const stored = (id: string, period = "week 3", second = "b"): Project =>
    episodeProjectOf(id, episodeText(period, second), AT).project

  it("is watched, never voiced or reshaped: no Record, no Shape, and Finish asks for no take", async () => {
    const runtime = studio(memoryProjectStore([stored("w3")]))
    await until(runtime, (state) => projectOf(state) !== null)
    const project = projectIn(runtime)
    expect(project.episode).toBeDefined()
    const view = startView(project)
    expect(view.sittings.map((row) => [row.kind, row.startHere])).toEqual([
      ["watch", true],
      ["finish", false],
    ])
    expect(view.made?.map((row) => row.name)).toEqual([
      STUDIO_WORDS.show.data,
      STUDIO_WORDS.show.clips(2),
      STUDIO_WORDS.show.says,
    ])
    runtime.dispatch({ type: "shapeChosen" })
    expect(runtime.getSnapshot().screen.kind).toBe("start")
    runtime.dispatch({ type: "recordChosen" })
    expect(runtime.getSnapshot().screen.kind).toBe("start")
    expect(finishOf(project)).toEqual({ kind: "unsaid", rev: 1 })
    runtime.dispatch({ type: "finishChosen" })
    await until(runtime, (state) => state.screen.kind === "finish")
    runtime.dispatch({ type: "finishGo" })
    expect(runtime.getSnapshot().screen.kind).toBe("finish")
  })

  it("opens no new one from an episode file: home says episodes now", async () => {
    const runtime = studio(memoryProjectStore())
    await until(runtime, (state) => state.shelf.kind === "read")
    for (const text of [
      episodeText(),
      episodeText().replace('"show":"Weekly",', ""),
    ]) {
      const seq = runtime.getSnapshot().pickSeq
      runtime.dispatch({ type: "primerPicked", file: new Blob([text]) })
      await until(
        runtime,
        (state) => state.pickSeq > seq && state.primerProblem !== null
      )
      expect(runtime.getSnapshot().primerProblem).toBe(
        STUDIO_WORDS.start.episodeSaid
      )
    }
    expect(projectsOfState(runtime.getSnapshot())).toEqual([])
  })

  it("names as newest the episode opened last, whatever was touched since", () => {
    const week3 = run(
      episodeProjectOf("w3", episodeText("week 3"), "2026-10-29T09:00:00.000Z"),
      { type: "takeStarted", shot: "open" },
      {
        type: "taken",
        take: {
          id: "t1",
          shot: "open",
          recordedAt: "2026-11-04T09:00:00.000Z",
          durationMs: 4_000,
          mimeType: "audio/webm",
        },
      }
    ).project
    const week4 = episodeProjectOf(
      "w4",
      episodeText("week 4", "b"),
      "2026-11-03T09:00:00.000Z"
    ).project
    expect(showsOnPhone([week3, week4])[0]?.line).toBe(
      STUDIO_WORDS.show.episodesHeld(2, "week 4")
    )
  })

  it("lists each show's episodes, and opens one from its show", async () => {
    const runtime = studio(
      memoryProjectStore([
        episodeProjectOf(
          "w3",
          episodeText("week 3"),
          "2026-10-29T09:00:00.000Z"
        ).project,
        episodeProjectOf(
          "w4",
          episodeText("week 4", "b"),
          "2026-11-03T09:00:00.000Z"
        ).project,
      ])
    )
    await until(runtime, (state) => state.shelf.kind === "read")
    const held = projectsOfState(runtime.getSnapshot())
    expect(showsOnPhone(held)).toEqual([
      {
        show: "Weekly",
        line: STUDIO_WORDS.show.episodesHeld(2, "week 4"),
        standing: STUDIO_WORDS.show.standing.waiting,
      },
    ])
    runtime.dispatch({ type: "showChosen", show: "Weekly" })
    expect(runtime.getSnapshot().screen).toEqual({
      kind: "show",
      show: "Weekly",
    })
    const view = showView(held, "Weekly")
    expect(view?.version).toBe(STUDIO_WORDS.show.version(1, 2))
    const week3 = view?.episodes.find((each) => each.period === "week 3")
    if (week3 === undefined) throw new Error("no week 3")
    runtime.dispatch({ type: "projectOpened", project: week3.id })
    const state = runtime.getSnapshot()
    expect(state.screen.kind).toBe("start")
    expect(projectOf(state)?.episode?.period).toBe("week 3")
  })
})

describe("recording a scene", () => {
  it("keeps the take and writes the scene's length as the take and a breath", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    const project = projectIn(runtime)
    expect(project.takes).toMatchObject([
      { id: "t1", shot: "path", durationMs: 4_000, onPhone: true },
    ])
    expect(project.chosen).toEqual({ path: "t1" })
    const revision = latest(project)
    expect(revision.author).toBe("owner")
    const scene = revision.cutList.shots[0]!
    expect(scene.durationMs).toBe(200 + 4_000 + TAIL_MS)
    expect(scene.take).toEqual({
      file: "path-t1.webm",
      inMs: 0,
      outMs: 4_000,
    })
    expect(memory.audio.has(`${project.id}:t1`)).toBe(true)
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.kept(4_000))
    // The project file still reads, at every revision.
    expect(readProjectFile(projectFile(project)).ok).toBe(true)
  })

  it("again keeps both takes and chooses the newer", async () => {
    const runtime = await opened()
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    await recordOne(runtime)
    const project = projectIn(runtime)
    expect(project.takes.map((take) => take.id)).toEqual(["t1", "t2"])
    expect(project.chosen).toEqual({ path: "t2" })
  })

  it("with no room left for a take, doesn't start one, and says what to do", async () => {
    const memory = memoryProjectStore([], 3)
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    runtime.dispatch({ type: "recordPressed" })
    expect(runtime.getSnapshot().activity.kind).toBe("idle")
    expect(runtime.getSnapshot().notice).toBe(
      STUDIO_WORDS.notice.noRoom(null, 0)
    )
  })

  it("lets a take go when its button is tapped while the microphone opens", async () => {
    const mic = simulatedMicrophone({ now: Date.now })
    mic.script({ ...SPEAKING, open: { kind: "cue" } })
    const runtime = await opened(memoryProjectStore(), mic.startRecording)
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    runtime.dispatch({ type: "recordPressed" })
    expect(runtime.getSnapshot().activity.kind).toBe("opening")
    runtime.dispatch({ type: "recordPressed" })
    expect(runtime.getSnapshot().activity.kind).toBe("idle")
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.early)
    // Opened after all: let go at once, never recording.
    mic.answer("open")
    await until(runtime, () => mic.open() === 0)
    expect(mic.discarded()).toBe(1)
    expect(runtime.getSnapshot().activity.kind).toBe("idle")
  })

  it("refused for room as it is kept keeps nothing of it, and says what to do", async () => {
    // Room for ten seconds as read, but this take came out larger.
    const memory = memoryProjectStore([], 40_000)
    const runtime = studio(memory, speaking(4_000, 50_000))
    await until(runtime, (state) => state.shelf.kind === "read")
    runtime.dispatch({ type: "primerPicked", file: new Blob([PRIMER_TEXT]) })
    await until(
      runtime,
      (state) => projectOf(state) !== null && settledWrites(state)
    )
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    const before = projectIn(runtime)
    await recordOne(runtime)
    expect(projectIn(runtime)).toEqual(before)
    expect(memory.projects.get(before.id)).toEqual(before)
    expect(memory.audio.size).toBe(0)
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.full(null, 0))
  })
})

describe("a full phone (FP1)", () => {
  afterEach(() => setStorageRoom(null))

  it("records nothing, and says so, asking room for the scene's own time", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    const room = vi.fn<StorageRoom>(() => Promise.resolve(false))
    setStorageRoom(room)
    runtime.dispatch({ type: "recordPressed" })
    const { activity } = runtime.getSnapshot()
    const capMs = activity.kind === "opening" ? activity.capMs : 0
    await until(runtime, (state) => state.blocked !== null)
    expect(runtime.getSnapshot().blocked).toBe("full")
    expect(memory.audio.size).toBe(0)
    expect(capMs).toBeGreaterThan(0)
    expect(room).toHaveBeenCalledWith(
      Math.ceil((Math.min(capMs, 180_000) / 1_000) * 5_000),
      "start"
    )
  })
})

describe("whether this phone is paired with home (ST34)", () => {
  it("is heard from the home port on attach and on each change, never paired without one", () => {
    // With no home port, never paired.
    expect(studio(memoryProjectStore()).getSnapshot().paired).toBe("unpaired")
    // Before the phone has read whether it is paired, it says so: a take
    // says nothing of home then (PO1, #3157).
    let reach: HomeReach = "unknown"
    const listeners = new Set<() => void>()
    const runtime = studio(
      memoryProjectStore(),
      speaking(),
      "t",
      undefined,
      undefined,
      {
        home: {
          reach: () => reach,
          subscribe: (listener) => {
            listeners.add(listener)
            return (): void => {
              listeners.delete(listener)
            }
          },
        },
      }
    )
    expect(runtime.getSnapshot().paired).toBe("unknown")
    // Out of reach is still paired: a take is still going home.
    reach = "away"
    for (const listener of listeners) listener()
    expect(runtime.getSnapshot().paired).toBe("paired")
    reach = "unpaired"
    for (const listener of listeners) listener()
    expect(runtime.getSnapshot().paired).toBe("unpaired")
    runtime.detach()
    expect(listeners.size).toBe(0)
  })
})

describe("a pull down to check again (SH6)", () => {
  it("reads the phone's videos again, and answers once that read lands", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    // Kept on the phone by something that told no screen.
    const other = { ...projectIn(runtime), id: "other" }
    memory.projects.set(other.id, other)
    await runtime.checkAgain()
    expect(
      projectsOfState(runtime.getSnapshot()).map((each) => each.id)
    ).toContain("other")
    expect(runtime.getSnapshot().checking).toBeNull()
  })

  it("says it could not read when the phone's videos could not be read", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const list = vi
      .spyOn(memory.store, "list")
      .mockRejectedValueOnce(new Error("unreadable"))
    await expect(runtime.checkAgain()).rejects.toThrow()
    expect(list).toHaveBeenCalled()
    // What was on screen stays, and the next pull reads again.
    expect(runtime.getSnapshot().shelf.kind).toBe("read")
    await runtime.checkAgain()
  })

  // A pull while Studio's own write is in flight is answered by the read
  // after that write, never by one already out (SH6): each interleaving of
  // the earlier read, the write and the read after it.
  const INTERLEAVINGS = [
    "read before write",
    "write before read",
    "read after write fails",
  ] as const
  for (const order of INTERLEAVINGS) {
    it(`waits for its own write, and the read after it answers: ${order}`, async () => {
      const memory = memoryProjectStore()
      const runtime = await opened(memory)
      runtime.dispatch({ type: "recordChosen" })
      const list = vi.spyOn(memory.store, "list")
      // A read of another screen's write, still out when ours starts.
      let landEarlier: () => void = () => undefined
      if (order === "read before write") {
        list.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              landEarlier = (): void => resolve([...memory.projects.values()])
            })
        )
        const id = projectIn(runtime).id
        await memory.store.update(id, (held) =>
          held === null ? null : { ...held }
        )
        await until(runtime, (state) => state.readSeq > 1)
      }
      let release: () => void = () => undefined
      memory.gate.hold = (): Promise<void> =>
        new Promise<void>((resolve) => {
          release = resolve
        })
      runtime.dispatch({ type: "recordPressed" })
      await until(runtime, (state) => state.activity.kind === "recording")
      runtime.dispatch({ type: "recordPressed" })
      await until(runtime, (state) => state.inFlight !== null)
      let answer: "read" | "unread" | null = null
      const pull = runtime.checkAgain().then(
        () => {
          answer = "read"
        },
        () => {
          answer = "unread"
        }
      )
      // The read already out lands mid-write: it answers nothing.
      landEarlier()
      await vi.waitFor(() => expect(list).toHaveBeenCalled())
      // Every continuation of that read has run by the next task.
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(answer).toBeNull()
      expect(runtime.getSnapshot().checking).not.toBeNull()
      if (order === "read after write fails")
        list.mockRejectedValueOnce(new Error("unreadable"))
      memory.gate.hold = null
      release()
      await pull
      expect(answer).toBe(
        order === "read after write fails" ? "unread" : "read"
      )
      expect(runtime.getSnapshot().inFlight).toBeNull()
      expect(runtime.getSnapshot().checking).toBeNull()
    })
  }
})

describe("a swipe on Record (GES5)", () => {
  it("turns the scene as Previous and Keep and next do: on only once it has its take, never past the last, never mid-take", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    const shot = (): unknown => runtime.getSnapshot().screen
    // No take yet: no Keep and next, so a swipe on stays.
    runtime.dispatch({ type: "sceneSwiped", to: "next" })
    expect(shot()).toEqual({ kind: "record", shot: "path" })
    // Mid-take, nothing turns.
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    runtime.dispatch({ type: "sceneSwiped", to: "next" })
    expect(shot()).toEqual({ kind: "record", shot: "path" })
    runtime.dispatch({ type: "recordPressed" })
    await until(
      runtime,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    runtime.dispatch({ type: "sceneSwiped", to: "next" })
    expect(shot()).toEqual({ kind: "record", shot: "miss" })
    runtime.dispatch({ type: "sceneSwiped", to: "prev" })
    expect(shot()).toEqual({ kind: "record", shot: "path" })
    // Back from the first scene, and on from the last, stay where they are:
    // a swipe never ends the sitting.
    runtime.dispatch({ type: "sceneSwiped", to: "prev" })
    expect(shot()).toEqual({ kind: "record", shot: "path" })
    runtime.dispatch({ type: "keepNextPressed" })
    await recordOne(runtime)
    runtime.dispatch({ type: "keepNextPressed" })
    await recordOne(runtime)
    expect(shot()).toEqual({ kind: "record", shot: "next" })
    runtime.dispatch({ type: "sceneSwiped", to: "next" })
    expect(shot()).toEqual({ kind: "record", shot: "next" })
  })
})

describe("a sitting", () => {
  it("stopped after any take resumes on the same scene", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    first.dispatch({ type: "recordChosen" })
    await recordOne(first)
    first.dispatch({ type: "keepNextPressed" })
    await recordOne(first)
    // Stopped on scene 2, right after its take.
    first.dispatch({ type: "doneForNowPressed" })
    await until(first, (state) => state.closed === "saved")
    const sitting = projectIn(first).sittings.at(-1)
    expect(sitting).toMatchObject({
      shot: "miss",
      done: STUDIO_WORDS.sittingDone([1, 2]),
      next: STUDIO_WORDS.sittingNext({ n: 3, artifact: "End card" }),
    })
    expect(sitting?.closedAt).not.toBeNull()

    // A new page: the same store, a new runtime.
    const second = studio(memory)
    await until(second, (state) => state.shelf.kind === "read")
    second.dispatch({ type: "recordChosen" })
    expect(second.getSnapshot().screen).toEqual({
      kind: "record",
      shot: "miss",
    })
  })

  it("left without Done for now resumes on the last take's scene", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    first.dispatch({ type: "recordChosen" })
    await recordOne(first)
    first.dispatch({ type: "keepNextPressed" })
    await recordOne(first)

    const second = studio(memory)
    await until(second, (state) => state.shelf.kind === "read")
    second.dispatch({ type: "recordChosen" })
    expect(second.getSnapshot().screen).toEqual({
      kind: "record",
      shot: "miss",
    })
    await until(second, settledWrites)
    // The sitting left open goes on; no second one opens over it.
    expect(projectIn(second).sittings).toHaveLength(1)
  })

  it("done for now mid-take keeps the take, then closes counting it", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    runtime.dispatch({ type: "doneForNowPressed" })
    await until(runtime, (state) => state.closed === "saved")
    const project = projectIn(runtime)
    expect(project.takes).toHaveLength(1)
    expect(project.sittings.at(-1)).toMatchObject({
      shot: "path",
      done: STUDIO_WORDS.sittingDone([1]),
    })
    expect(memory.projects.get(project.id)).toEqual(project)
  })

  it("asks how it went, and what got in the way only when not smooth", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "wentChosen", went: "rough" })
    expect(runtime.getSnapshot().screen).toMatchObject({ step: "what" })
    runtime.dispatch({ type: "snagTold", text: "  The microphone  " })
    expect(runtime.getSnapshot().screen).toMatchObject({ step: "saved" })
    await vi.waitFor(() => expect(memory.friction).toHaveLength(1))
    expect(memory.friction[0]).toMatchObject({
      sitting: "s1",
      shot: "path",
      went: "rough",
      gotInTheWay: "The microphone",
    })
  })
})

describe("takes that arrived in Drive", () => {
  it("are marked as kept by Drive too, and stay on the phone until home holds them (LG1)", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    const { id } = projectIn(runtime)
    runtime.dispatch({ type: "takesArrived", project: id, takes: ["t1"] })
    await until(runtime, (s) => s.notice === STUDIO_WORDS.notice.arrived(1))
    expect(projectIn(runtime).takes[0]).toMatchObject({
      keptBy: ["drive"],
      onPhone: true,
    })
    expect(memory.audio.has(`${id}:t1`)).toBe(true)
  })
})

describe("a take home holds (HF11, LG1)", () => {
  it("waits while the owner's choice can't be read, which isn't none made", () => {
    const storage = inMemoryStorage()
    expect(keptLetGo(() => storage).unread()).toBe(false)
    const broken = {
      ...storage,
      getItem: (): string | null => {
        throw new Error("closed")
      },
    }
    expect(keptLetGo(() => broken).unread()).toBe(true)
    expect(keptLetGo(() => null).unread()).toBe(true)
    // Nor one another build wrote, or that is damaged: choosing again settles it.
    for (const raw of ["not json", '[{"letGo":"later","at":"x"}]', '{"a":1}']) {
      storage.setItem(LET_GO_KEY, raw)
      expect(keptLetGo(() => storage).unread()).toBe(true)
    }
    expect(keptLetGo(() => storage).choose("drive", "2026-12-23")).toBe(true)
    expect(keptLetGo(() => storage).unread()).toBe(false)
  })

  /** p1: home holds t1 (scene 1), and t2 (scene 2) only the phone has. */
  function held(): Project {
    return run(
      started(),
      { type: "takeStarted", shot: "a" },
      take("t1", "a"),
      { type: "takeStarted", shot: "b" },
      take("t2", "b"),
      { type: "keptBy", take: "t1", keeper: "home" }
    ).project
  }

  /** Studio on `memory`, read, with the choice kept in `storage`. */
  async function on(
    memory: ReturnType<typeof memoryProjectStore>,
    storage: Storage | null
  ): Promise<Running> {
    const runtime = studio(memory, speaking(), "t", undefined, undefined, {
      letGo: keptLetGo(() => storage),
    })
    await until(runtime, (state) => state.shelf.kind === "read")
    return runtime
  }

  const onPhone = (runtime: StudioRuntime, id: string): boolean | undefined =>
    projectIn(runtime).takes.find((each) => each.id === id)?.onPhone

  it("stays on the phone until the owner chooses, and nothing but the choice lets it go", async () => {
    const memory = memoryProjectStore([held()])
    const runtime = await on(memory, inMemoryStorage())
    expect(runtime.getSnapshot().letGo).toBeNull()
    runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t1" })
    await until(runtime, settledWrites)
    expect(onPhone(runtime, "t1")).toBe(true)
    expect(memory.audio.has("p1:t1")).toBe(true)
  })

  it("goes once the owner chooses home, takes home doesn't hold stay, and the choice is kept", async () => {
    const memory = memoryProjectStore([held()])
    const storage = inMemoryStorage()
    const runtime = await on(memory, storage)
    runtime.dispatch({ type: "letGoChosen", letGo: "home" })
    await until(runtime, (state) => state.notice === STUDIO_WORDS.letGo.left(1))
    expect(onPhone(runtime, "t1")).toBe(false)
    expect(memory.audio.has("p1:t1")).toBe(false)
    expect(onPhone(runtime, "t2")).toBe(true)
    expect(memory.audio.has("p1:t2")).toBe(true)
    expect(keptLetGo(() => storage).read()).toBe("home")
    // The next Studio opens with it.
    const next = await on(memoryProjectStore([held()]), storage)
    expect(next.getSnapshot().letGo).toBe("home")
  })

  it("under keep until Drive has it, stays until the owner says Drive has it, and that lets only it go", async () => {
    const memory = memoryProjectStore([held()])
    const runtime = await on(memory, inMemoryStorage())
    runtime.dispatch({ type: "letGoChosen", letGo: "drive" })
    await until(runtime, (state) => state.letGo === "drive")
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.letGo.chosen.drive)
    await until(runtime, settledWrites)
    expect(memory.audio.has("p1:t1")).toBe(true)
    // A take home doesn't hold stays, Drive or not.
    runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t2" })
    await until(runtime, settledWrites)
    expect(onPhone(runtime, "t2")).toBe(true)
    runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t1" })
    await until(
      runtime,
      (state) => state.notice === STUDIO_WORDS.letGo.driveLeft
    )
    expect(projectIn(runtime).takes[0]).toMatchObject({
      keptBy: ["home", "drive"],
      onPhone: false,
    })
    expect(memory.audio.has("p1:t1")).toBe(false)
    expect(memory.audio.has("p1:t2")).toBe(true)
  })

  describe("HP1: once the phone is paired with another home (#4300)", () => {
    /** Studio on a phone whose home now holds `now`, and a call to move it. */
    async function pairedAnew(now: Set<string>): Promise<{
      memory: ReturnType<typeof memoryProjectStore>
      runtime: Running
      moved: () => void
    }> {
      const memory = memoryProjectStore([held()])
      const storage = inMemoryStorage()
      keptLetGo(() => storage).choose("drive", "2026-12-23")
      let heard = (): void => undefined
      const runtime = studio(memory, speaking(), "t", undefined, undefined, {
        letGo: keptLetGo(() => storage),
        takesHome: {
          holds: (take) => now.has(take),
          subscribe: (listener) => {
            heard = listener
            return (): void => undefined
          },
        },
      })
      await until(runtime, (state) => state.shelf.kind === "read")
      return { memory, runtime, moved: () => heard() }
    }
    const waiting = (runtime: Running): ReadonlyArray<string> =>
      waitingView(projectIn(runtime), runtime.getSnapshot().homeHas).map(
        ({ id }) => id
      )

    it("a take only the home before held stays, whether the owner chooses home or says Drive has it, and goes once this one holds it", async () => {
      const now = new Set<string>()
      const { memory, runtime, moved } = await pairedAnew(now)
      expect(waiting(runtime)).toEqual([])
      expect(waitingCount(runtime.getSnapshot())).toBe(0)
      runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t1" })
      await until(runtime, settledWrites)
      expect(memory.audio.has("p1:t1")).toBe(true)
      expect(onPhone(runtime, "t1")).toBe(true)
      expect(runtime.getSnapshot().notice).not.toBe(
        STUDIO_WORDS.letGo.driveLeft
      )
      runtime.dispatch({ type: "letGoChosen", letGo: "home" })
      await until(runtime, (state) => state.letGo === "home")
      await until(runtime, settledWrites)
      expect(memory.audio.has("p1:t1")).toBe(true)

      runtime.dispatch({ type: "letGoChosen", letGo: "drive" })
      await until(runtime, (state) => state.letGo === "drive")
      now.add("t1")
      moved()
      expect(waiting(runtime)).toEqual(["t1"])
      expect(waitingCount(runtime.getSnapshot())).toBe(1)
      runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t1" })
      await until(
        runtime,
        (state) => state.notice === STUDIO_WORDS.letGo.driveLeft
      )
      expect(memory.audio.has("p1:t1")).toBe(false)
    })

    it("a take goes on no word the pairing has left behind by the time it is written", async () => {
      const now = new Set(["t1"])
      const { memory, runtime } = await pairedAnew(now)
      // Paired anew, and Studio not told yet.
      now.clear()
      runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t1" })
      await until(runtime, settledWrites)
      expect(memory.audio.has("p1:t1")).toBe(true)
    })
  })

  it("changed from Drive to home lets go what home holds", async () => {
    const memory = memoryProjectStore([held()])
    const runtime = await on(memory, inMemoryStorage())
    runtime.dispatch({ type: "letGoChosen", letGo: "drive" })
    await until(runtime, (state) => state.letGo === "drive")
    runtime.dispatch({ type: "letGoChosen", letGo: "home" })
    await until(runtime, (state) => state.notice === STUDIO_WORDS.letGo.left(1))
    expect(memory.audio.has("p1:t1")).toBe(false)
  })

  it.each([
    "not json",
    '[{"letGo":"home","at":"x"},{"letGo":"later","at":"y"}]',
  ])(
    "with a choice kept that can't be read (%s), stays, says so where room runs out, and goes as the owner chooses again (#4304)",
    async (raw) => {
      const memory = memoryProjectStore([held()], 3)
      const storage = inMemoryStorage()
      storage.setItem(LET_GO_KEY, raw)
      const runtime = await on(memory, storage)
      expect(runtime.getSnapshot().letGo).toBe("unread")
      runtime.dispatch({ type: "driveHasIt", project: "p1", take: "t1" })
      await until(runtime, settledWrites)
      expect(memory.audio.has("p1:t1")).toBe(true)
      expect(STUDIO_WORDS.notice.noRoom("unread", 1)).toMatch(
        /On Start, choose/
      )

      runtime.dispatch({ type: "letGoChosen", letGo: "home" })
      await until(
        runtime,
        (state) => state.notice === STUDIO_WORDS.letGo.left(1)
      )
      expect(runtime.getSnapshot().letGo).toBe("home")
      expect(memory.audio.has("p1:t1")).toBe(false)
    }
  )

  it("is not chosen when the phone can't keep the choice, and says so", async () => {
    const memory = memoryProjectStore([held()])
    const runtime = await on(memory, null)
    runtime.dispatch({ type: "letGoChosen", letGo: "home" })
    await until(runtime, (state) => state.notice === STUDIO_WORDS.letGo.notKept)
    // Nothing was kept, and what is kept can't be read.
    expect(runtime.getSnapshot().letGo).toBe("unread")
    await until(runtime, settledWrites)
    expect(memory.audio.has("p1:t1")).toBe(true)
  })

  it("filling the room, makes Record say it waits on the owner's choice and name it", async () => {
    const memory = memoryProjectStore([held()], 3)
    const runtime = await on(memory, inMemoryStorage())
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    runtime.dispatch({ type: "recordPressed" })
    expect(runtime.getSnapshot().activity.kind).toBe("idle")
    expect(runtime.getSnapshot().notice).toBe(
      STUDIO_WORDS.notice.noRoom(null, 1)
    )
  })
})

describe("what Claude sent that doesn't read as scenes", () => {
  it("is refused in Start's words, never the reader's (SW1)", async () => {
    const runtime = await opened(memoryProjectStore())
    runtime.dispatch({
      type: "primerPicked",
      file: new Blob(['{"version":9,"title":"x","cuts":[]}']),
    })
    await until(runtime, (state) => state.primerProblem !== null)
    expect(runtime.getSnapshot().primerProblem).toBe(
      STUDIO_WORDS.start.sentProblem
    )
  })

  it.each([
    [
      "Claude's reply about an idea",
      '{"schema":"some-ui.studio-idea-reply/1","idea":"idea-1","ask":["?"]}',
    ],
    [
      "scenes naming an idea, citing its answers",
      PRIMER_TEXT.replace(/^\{/, '{"idea":"idea-1",'),
    ],
  ])(
    "points %s to the idea it belongs to, starting nothing (ST19)",
    async (_, text) => {
      const memory = memoryProjectStore()
      const runtime = studio(memory)
      await until(runtime, (state) => state.shelf.kind === "read")
      runtime.dispatch({ type: "primerPicked", file: new Blob([text]) })
      await until(runtime, (state) => state.primerProblem !== null)
      expect(runtime.getSnapshot().primerProblem).toBe(
        STUDIO_WORDS.start.ideaReply
      )
      expect(memory.projects.size).toBe(0)
    }
  )
})

describe("which video Studio opens on (OPN1)", () => {
  const made = (id: string, at: string): Project =>
    newProject(id, {
      author: "claude",
      message: "Primer",
      at,
      cutList: { ...cutListOf(primer()), title: `The ${id} one` },
      primer: primer(),
    }).project
  const both = [made("older", AT), made("newer", "2026-10-31T09:00:00.000Z")]
  const listed = (
    state: StudioState,
    projects: ReadonlyArray<Project>,
    notices: ReadonlyArray<{ key: number; text: string }> = []
  ): StudioState =>
    step(state, {
      type: "listed",
      seq: state.readSeq,
      projects: [...projects],
      notices: [...notices],
      roomBytes: 0,
      at: AT,
    }).state
  const opensOn = (
    open: string | undefined,
    projects: ReadonlyArray<Project>
  ): { current: string | null; notice: string } => {
    const { current, notice } = listed(
      initialStudioState(open === undefined ? null : { video: open }),
      projects
    )
    return { current, notice }
  }

  it("is the one asked for when it is on the phone, and the one touched last when none is (ST19)", () => {
    expect(opensOn("older", both)).toEqual({ current: "older", notice: "" })
    expect(opensOn(undefined, both)).toEqual({ current: "newer", notice: "" })
    expect(opensOn(undefined, [])).toEqual({ current: null, notice: "" })
    // The one asked for alone here, and none asked for on a later read.
    const alone = both.slice(0, 1)
    expect(opensOn("older", alone)).toEqual({ current: "older", notice: "" })
    const none = listed(initialStudioState(), [])
    expect(listed(none, both).current).toBe("newer")
  })

  it("opens none when the one asked for isn't on the phone, whatever later reads bring", () => {
    const gone = listed(initialStudioState({ video: "gone" }), both)
    expect(gone.current).toBeNull()
    expect(unpicked(gone)).toBe(true)
    expect(step(gone, { type: "recordChosen", at: AT }).state.screen).toEqual({
      kind: "start",
    })
    const next = listed(gone, both)
    expect(next.current).toBeNull()
    const picked = step(next, {
      type: "projectOpened",
      project: "older",
      at: AT,
    })
    expect(listed(picked.state, both).current).toBe("older")
  })

  it("goes on saying so whatever each later read holds, and opens none that comes", () => {
    const reads = [[], both, both.slice(1)]
    for (const first of reads)
      for (const second of reads)
        for (const third of reads) {
          const states = [first, second, third].reduce<Array<StudioState>>(
            (seen, read) => [
              ...seen,
              listed(
                seen.at(-1) ?? initialStudioState({ video: "gone" }),
                read
              ),
            ],
            []
          )
          for (const state of states) {
            expect(state.current).toBeNull()
            expect(unpicked(state)).toBe(true)
          }
        }
  })

  it.each([
    ["others left", both.slice(1)],
    ["none left", []],
  ])(
    "opens none when the one on screen is gone from a later read, %s",
    (_, left) => {
      const shown = listed(initialStudioState({ video: "older" }), both)
      const recording = step(shown, { type: "recordChosen", at: AT }).state
      const gone = listed({ ...recording, inFlight: null }, left)
      expect(gone.current).toBeNull()
      expect(gone.screen).toEqual({ kind: "start" })
      expect(unpicked(gone)).toBe(true)
    }
  )

  it.each([
    ["others left", both.slice(1)],
    ["none left", []],
  ])(
    "never leaves the microphone on, or a take playing, for a video gone from a later read, %s",
    (_, left) => {
      const read = (
        state: StudioState,
        projects: ReadonlyArray<Project>
      ): ReturnType<typeof step> =>
        step(state, {
          type: "listed",
          seq: state.readSeq,
          projects: [...projects],
          notices: [],
          roomBytes: 1_000_000_000,
          at: AT,
        })
      const shown = read(initialStudioState({ video: "older" }), both).state
      const record = step(shown, { type: "recordChosen", at: AT }).state
      const opening = step(
        { ...record, inFlight: null },
        { type: "recordPressed", at: AT }
      ).state
      expect(opening.activity.kind).toBe("opening")
      const recording = step(opening, { type: "micOpened", at: 0 }).state
      expect(recording.activity.kind).toBe("recording")

      // Under way: ended there, to be kept or said lost.
      const ended = read(recording, left)
      expect(ended.state.screen).toEqual({ kind: "start" })
      expect(ended.state.activity).toMatchObject({
        kind: "saving",
        project: "older",
      })
      expect(ended.effects).toContainEqual({ type: "finishTake" })
      // Still opening: let go at once.
      const early = read(opening, left)
      expect(early.state.activity.kind).toBe("idle")
      expect(early.effects).toContainEqual({ type: "discardTake" })
      // A note being said on Watch: no longer listened to.
      const watching: StudioState = {
        ...record,
        inFlight: null,
        screen: {
          kind: "watch",
          video: null,
          review: null,
          atMs: 0,
          answered: [],
          listen: "available",
          speaking: {
            seq: 1,
            atMs: 0,
            for: "note",
            phase: "listening",
            ready: true,
            words: "It drags",
          },
          origin: null,
          asking: null,
          startAt: null,
        },
      }
      const unheard = read(watching, left)
      expect(unheard.state.screen).toEqual({ kind: "start" })
      expect(unheard.effects).toContainEqual({ type: "cancelListening" })
      expect(read(watching, both).effects).toEqual([])
      // Playing: stopped.
      const playing = read(
        {
          ...record,
          inFlight: null,
          activity: { kind: "playing", take: "t1", seq: 1 },
        },
        left
      )
      expect(playing.state.activity.kind).toBe("idle")
      expect(playing.effects).toContainEqual({ type: "stopPlayback" })
      // One still here goes on.
      expect(read(recording, both).state.activity.kind).toBe("recording")
    }
  )

  // STP1: the write that lands × what is under way as it lands.
  describe("STP1: a write that lands never takes the Stop away", () => {
    const shown = step(initialStudioState({ video: "older" }), {
      type: "listed",
      seq: initialStudioState().readSeq,
      projects: [...both],
      notices: [],
      roomBytes: 1_000_000_000,
      at: AT,
    }).state
    const record = {
      ...step(shown, { type: "recordChosen", at: AT }).state,
      inFlight: null,
    }
    const opening = step(record, { type: "recordPressed", at: AT }).state
    const recording = step(opening, { type: "micOpened", at: 0 }).state
    const watch = (phase: "listening" | "finishing"): StudioState => ({
      ...record,
      screen: {
        kind: "watch",
        video: null,
        review: null,
        atMs: 0,
        answered: [],
        listen: "available",
        speaking: {
          seq: 1,
          atMs: 0,
          for: "note",
          phase,
          ready: true,
          words: "It drags",
        },
        origin: null,
        asking: null,
        startAt: null,
      },
    })
    const busy: ReadonlyArray<[string, StudioState]> = [
      ["a take opening", opening],
      ["a take recording", recording],
      [
        "a take being kept",
        step(recording, { type: "recordPressed", at: AT }).state,
      ],
      [
        "a take playing",
        { ...record, activity: { kind: "playing", take: "t1", seq: 1 } },
      ],
      ["a note being heard", watch("listening")],
      ["a note finishing", watch("finishing")],
    ]
    const lands = (
      state: StudioState,
      kind: "create" | "revise"
    ): ReturnType<typeof step> => {
      const id = kind === "create" ? "made" : "older"
      const project = made(id, AT)
      return step(
        {
          ...state,
          inFlight: { kind, project: id, primer: primer(), at: AT },
        },
        {
          type: "written",
          written: {
            before: kind === "create" ? null : project,
            project,
            changed: true,
          },
        }
      )
    }

    /** A next version of the video open, without the scene on Record. */
    const without = (state: StudioState): ReturnType<typeof step> => {
      const whole = made("older", AT)
      const shot = record.screen.kind === "record" ? record.screen.shot : ""
      const next = newProject("older", {
        author: "claude",
        message: "Shorter",
        at: AT,
        cutList: {
          ...cutListOf(primer()),
          shots: cutListOf(primer()).shots.filter(({ id }) => id !== shot),
        },
        primer: primer(),
      }).project
      return step(
        {
          ...state,
          inFlight: {
            kind: "revise",
            project: "older",
            primer: primer(),
            at: AT,
          },
        },
        {
          type: "written",
          written: { before: whole, project: next, changed: true },
        }
      )
    }

    it.each(busy.slice(0, 3))(
      "keeps %s on Record, for its own scene, when the version drops the scene",
      (_, state) => {
        const { state: landed } = without(state)
        expect(landed.activity).toEqual(state.activity)
        expect(landed.screen.kind).toBe("record")
        expect(landed.screen).not.toEqual(state.screen)
      }
    )

    it("ends one read from the phone's storage too, and only when its scene went", () => {
      const playing: StudioState = {
        ...record,
        activity: { kind: "playing", take: "t1", seq: 1 },
      }
      const read = (
        projects: ReadonlyArray<Project>
      ): ReturnType<typeof step> =>
        step(playing, {
          type: "listed",
          seq: playing.readSeq,
          projects: [...projects],
          notices: [],
          roomBytes: 1_000_000_000,
          at: AT,
        })
      const dropped = projectOf(without(playing).state)
      if (dropped === null) throw new Error("no video open")
      expect(read([dropped]).state.activity.kind).toBe("idle")
      expect(read([dropped]).effects).toContainEqual({ type: "stopPlayback" })
      expect(read(both).state.activity.kind).toBe("playing")
    })

    it("ends a playback whose scene the version drops", () => {
      const { state: landed, effects } = without({
        ...record,
        activity: { kind: "playing", take: "t1", seq: 1 },
      })
      expect(landed.activity.kind).toBe("idle")
      expect(effects).toContainEqual({ type: "stopPlayback" })
    })

    it.each([["nothing", record] as const, ...busy])(
      "with %s under way, a picked video's file opens it only if nothing is",
      (name, state) => {
        const [, newer] = both
        if (newer === undefined) throw new Error("no other video")
        const theirs = run(
          { project: newer, taking: null, closing: null },
          {
            type: "revised",
            author: "claude",
            message: "Slower",
            at: AT,
            cutList: latest(newer).cutList,
          }
        ).project
        const read = step(state, {
          type: "primerRead",
          seq: state.pickSeq,
          text: projectFile(theirs),
          at: AT,
        }).state
        expect(
          [read.inFlight, ...read.queue].map((each) => each?.kind)
        ).toContain("merge")
        expect(read.current).toBe(name === "nothing" ? "newer" : "older")
      }
    )

    it("is told apart by what is under way", () => {
      expect(busy.map(([, { activity }]) => activity.kind)).toEqual([
        "opening",
        "recording",
        "saving",
        "playing",
        "idle",
        "idle",
      ])
    })

    describe.each(["create", "revise"] as const)("%s", (kind) => {
      it.each(busy)("leaves %s on its screen and video", (_, state) => {
        const { state: landed, effects } = lands(state, kind)
        expect(landed.screen).toEqual(state.screen)
        expect(landed.activity).toEqual(state.activity)
        expect(landed.current).toBe("older")
        for (const type of ["finishTake", "discardTake", "stopPlayback"])
          expect(effects.map((each) => each.type)).not.toContain(type)
        if (kind === "create") {
          expect(othersOnPhone(projectsOf(landed), landed.current)).toEqual(
            expect.arrayContaining([expect.objectContaining({ id: "made" })])
          )
          expect(landed.notice).toBe(STUDIO_WORDS.start.listed(primer().title))
        }
      })

      it("brings Start up with nothing under way", () => {
        const { state: landed } = lands(record, kind)
        expect(landed.screen).toEqual({ kind: "start" })
        expect(landed.current).toBe(kind === "create" ? "made" : "older")
        if (kind === "create")
          expect(landed.notice).toBe(STUDIO_WORDS.start.opened(primer().title))
      })
    })
  })

  // STV1: where a video's takes are × whether a video is open.
  describe("STV1: Start lists every other video held", () => {
    const [bare] = both
    if (bare === undefined) throw new Error("no video to list")
    const take = {
      id: "t1",
      shot: "path",
      recordedAt: AT,
      durationMs: 4_000,
      mimeType: "audio/webm",
      keptBy: [],
      onPhone: true,
    } satisfies Project["takes"][number]
    const held = [
      { ...bare, id: "none", takes: [] },
      { ...bare, id: "home", takes: [{ ...take, onPhone: false }] },
      { ...bare, id: "phone", takes: [take] },
      // Reached from its show, so never listed here.
      {
        ...episodeProjectOf("episode", episodeText(), AT).project,
        takes: [take],
      },
    ]

    it.each([
      [null, ["home", "none", "phone"]],
      ["none", ["home", "phone"]],
      ["home", ["none", "phone"]],
      ["phone", ["home", "none"]],
    ])("with %s open", (open, listed) => {
      expect(
        othersOnPhone(held, open)
          .map(({ id }) => id)
          .sort()
      ).toEqual(listed)
    })

    it("puts one with takes still on the phone first", () => {
      expect(othersOnPhone(held, null)[0]?.id).toBe("phone")
    })

    it("says a video has none on the phone, not a count of nothing", () => {
      expect(STUDIO_WORDS.start.onPhone(0)).toBe("No takes on this phone")
      expect(STUDIO_WORDS.start.onPhone(1)).toBe("1 take on the phone")
    })
  })
})

describe("a link to a scene (#3402)", () => {
  /** Studio on `memory`, opened by a link to `scene` of `video`, once read. */
  const linked = async (
    memory: ReturnType<typeof memoryProjectStore>,
    video: string,
    scene: string
  ): Promise<Running> => {
    const next = studio(
      memory,
      speaking(),
      "u",
      undefined,
      undefined,
      {},
      {
        video,
        scene,
      }
    )
    await until(
      next,
      (state) => state.shelf.kind === "read" && settledWrites(state)
    )
    return next
  }

  it("opens Record on that scene, its sitting open, and not the one last sat at", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    expect(await resumedOn(memory)).toEqual({ kind: "record", shot: "path" })
    const next = await linked(memory, id, "miss")
    const { screen, notice } = next.getSnapshot()
    expect(screen).toEqual({ kind: "record", shot: "miss" })
    expect(notice).toBe("")
    expect(projectIn(next).sittings.at(-1)?.closedAt).toBeNull()
    await recordOne(next)
    expect(projectIn(next).takes.at(-1)?.shot).toBe("miss")
  })

  it("opens it once: a later read leaves the screen where it is", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    const next = await linked(memory, id, "miss")
    next.dispatch({ type: "doneForNowPressed" })
    await until(next, (state) => state.closed === "saved")
    const { screen } = next.getSnapshot()
    await next.checkAgain()
    expect(next.getSnapshot().screen).toEqual(screen)
  })

  it("says so on the video's Start when the scene is gone from it", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    const next = await linked(memory, id, "cut-since")
    const { current, screen, notice } = next.getSnapshot()
    expect(current).toBe(id)
    expect(screen).toEqual({ kind: "start" })
    expect(notice).toBe(STUDIO_WORDS.notice.sceneGone)
    expect(projectIn(next).sittings).toEqual([])
  })

  it("says the scene is gone beside what the phone had to say, which it forgets on that read", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    await memory.store.remember("A take wasn't kept.")
    const next = await linked(memory, id, "cut-since")
    expect(next.getSnapshot().notice).toBe(
      `${STUDIO_WORDS.notice.sceneGone} A take wasn't kept.`
    )
    await vi.waitFor(() => expect(memory.notices.size).toBe(0))
  })

  it("says so when the video isn't on this phone, and opens no scene of another", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    const next = await linked(memory, "gone", "path")
    const state = next.getSnapshot()
    expect(unpicked(state)).toBe(true)
    expect(state.screen).toEqual({ kind: "start" })
    // Nor once the video they pick has a scene of that name.
    next.dispatch({ type: "projectOpened", project: id })
    await next.checkAgain()
    expect(next.getSnapshot().screen).toEqual({ kind: "start" })
    expect(projectIn(next).sittings).toEqual([])
  })

  it("says an episode's scene is home's to say, and records nothing", async () => {
    const episode = episodeProjectOf("w3", episodeText(), AT).project
    const scene = latest(episode).cutList.shots[0]?.id ?? ""
    const next = await linked(memoryProjectStore([episode]), episode.id, scene)
    const { screen, notice } = next.getSnapshot()
    expect(screen).toEqual({ kind: "start" })
    expect(notice).toBe(STUDIO_WORDS.notice.sceneSaid)
    expect(projectIn(next).sittings).toEqual([])
  })

  it("keeps what the phone had to say when its sitting can't be opened", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    await memory.store.remember("A take wasn't kept.")
    const store = {
      ...memory.store,
      update: (): Promise<never> => Promise.reject(new Error("unwritable")),
    }
    const next = studio(
      { ...memory, store },
      speaking(),
      "u",
      undefined,
      undefined,
      {},
      { video: id, scene: "miss" }
    )
    const { notSaved } = STUDIO_WORDS.notice
    await until(next, ({ notice }) => notice.includes(notSaved))
    expect(next.getSnapshot().notice).toBe(`A take wasn't kept. ${notSaved}`)
  })

  it("keeps only its own refusal for the next Start, once the screen has gone", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    await memory.store.remember("A take wasn't kept.")
    const { store } = memory
    let refuse: (error: Error) => void = () => undefined
    const refused = new Promise<never>((_, reject) => {
      refuse = reject
    })
    const remember = vi.fn(store.remember)
    const held = {
      ...store,
      remember,
      update: (): Promise<never> => refused,
    }
    const next = studio(
      { ...memory, store: held },
      speaking(),
      "u",
      undefined,
      undefined,
      {},
      { video: id, scene: "miss" }
    )
    await until(next, ({ screen }) => screen.kind === "record")
    next.detach()
    refuse(new Error("unwritable"))
    await vi.waitFor(() =>
      expect(remember.mock.calls).toEqual([[STUDIO_WORDS.notice.notSaved]])
    )
  })

  it("opens nothing on a screen left before the read lands", async () => {
    const memory = memoryProjectStore()
    const { id } = projectIn(await opened(memory))
    const next = studio(
      memory,
      speaking(),
      "u",
      undefined,
      undefined,
      {},
      {
        video: id,
        scene: "miss",
      }
    )
    next.detach()
    await until(next, (state) => state.shelf.kind === "read")
    expect(next.getSnapshot().screen).toEqual({ kind: "start" })
    expect(projectIn(next).sittings).toEqual([])
  })
})

describe("the Journal tab's episode", () => {
  it("is carried into Studio the first time it opens, and said so", async () => {
    const memory = memoryProjectStore()
    const carrying = await opened(memoryProjectStore())
    memory.journal.carried = {
      kind: "carried",
      project: projectIn(carrying),
      cleared: 0,
      gone: 0,
    }
    const runtime = studio(memory)
    await until(runtime, (state) => state.shelf.kind === "read")
    expect(runtime.getSnapshot().notice).toBe(
      STUDIO_WORDS.notice.carried("Playoff Delta, week 8", 0, 0)
    )
    expect(projectIn(runtime).id).toBe(projectIn(carrying).id)
  })

  it("lets go of an episode it can't read, and says so", async () => {
    const memory = memoryProjectStore()
    memory.journal.carried = { kind: "unread", cleared: 4 }
    const runtime = studio(memory)
    await until(runtime, (state) => state.shelf.kind === "read")
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.carryUnread)
  })

  it("leaves an episode it can't move as it was, and says so", async () => {
    const memory = memoryProjectStore()
    memory.journal.carried = { kind: "stays", bytes: 820_000 }
    const runtime = studio(memory)
    await until(runtime, (state) => state.shelf.kind === "read")
    expect(runtime.getSnapshot().notice).toBe(
      STUDIO_WORDS.notice.carryStays(820_000)
    )
  })

  it("says what it let go of an earlier carry's pieces", async () => {
    const memory = memoryProjectStore()
    memory.journal.carried = { kind: "nothing", cleared: 2 }
    const runtime = studio(memory)
    await until(runtime, (state) => state.shelf.kind === "read")
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.cleared(2))
  })
})

/** A new page on `memory`, opened on Record: the scene it resumes on. */
async function resumedOn(
  memory: ReturnType<typeof memoryProjectStore>
): Promise<unknown> {
  const next = studio(memory, speaking(), "u")
  await until(next, (state) => projectOf(state) !== null)
  next.dispatch({ type: "recordChosen" })
  return next.getSnapshot().screen
}

describe("a sitting stopped after any take resumes on the same scene", () => {
  it("after the first scene's take", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    first.dispatch({ type: "recordChosen" })
    await recordOne(first)
    first.dispatch({ type: "doneForNowPressed" })
    await until(first, (state) => state.closed === "saved")
    expect(await resumedOn(memory)).toEqual({ kind: "record", shot: "path" })
  })

  it("after the last scene's take, kept with that's every scene", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    first.dispatch({ type: "recordChosen" })
    for (const _ of ["path", "miss", "next"]) {
      await recordOne(first)
      first.dispatch({ type: "keepNextPressed" })
    }
    await until(first, (state) => state.closed === "saved")
    expect(projectIn(first).sittings.at(-1)).toMatchObject({
      shot: "next",
      next: STUDIO_WORDS.sittingNext(null),
    })
    expect(await resumedOn(memory)).toEqual({ kind: "record", shot: "next" })
  })

  it("when the page is hidden mid-take: the take is kept", async () => {
    const memory = memoryProjectStore()
    let hide: (hidden: boolean) => void = () => undefined
    const runtime = createStudio({
      store: memory.store,
      startRecording: speaking(),
      now: () => NOW,
      newId: () => "t1",
      readText: (file) => file.text(),
      onVisibility: (listener) => {
        hide = listener
        listener(false)
        return (): void => undefined
      },
      player: {
        play: (): Playback => ({
          ended: new Promise(() => undefined),
          stop: vi.fn(),
        }),
      },
    })
    runtime.attach()
    await until(runtime, (state) => state.shelf.kind === "read")
    runtime.dispatch({ type: "primerPicked", file: new Blob([PRIMER_TEXT]) })
    await until(
      runtime,
      (state) => projectOf(state) !== null && settledWrites(state)
    )
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "keepNextPressed" })
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    hide(true)
    await until(
      runtime,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    expect(projectIn(runtime).takes.map((take) => take.shot)).toEqual(["miss"])
    expect(await resumedOn(memory)).toEqual({ kind: "record", shot: "miss" })
  })

  it.each(["the page is hidden", "the screen goes away"] as const)(
    "when %s mid-play: the take stops playing (VC4)",
    async (how) => {
      const page = simulatedPage()
      const player = simulatedPlayer(page.watch)
      const memory = memoryProjectStore()
      const runtime = studio(memory, speaking(), "t", undefined, undefined, {
        onVisibility: page.watch,
        player,
      })
      await until(runtime, (state) => state.shelf.kind === "read")
      runtime.dispatch({ type: "primerPicked", file: new Blob([PRIMER_TEXT]) })
      await until(
        runtime,
        (state) => projectOf(state) !== null && settledWrites(state)
      )
      runtime.dispatch({ type: "recordChosen" })
      await recordOne(runtime)
      runtime.dispatch({ type: "playPressed" })
      await until(runtime, () => player.playing() === 1)
      if (how === "the page is hidden") page.hide()
      else runtime.detach()
      expect(player.playing()).toBe(0)
      await until(runtime, (state) => state.activity.kind === "idle")
    }
  )

  it("when a take has left for home: it plays from there, and says so when home gives none (LG1, #4276)", async () => {
    const player = simulatedPlayer()
    const memory = memoryProjectStore()
    const runtime = studio(memory, speaking(), "t", undefined, undefined, {
      player,
    })
    await until(runtime, (state) => state.shelf.kind === "read")
    runtime.dispatch({ type: "primerPicked", file: new Blob([PRIMER_TEXT]) })
    await until(
      runtime,
      (state) => projectOf(state) !== null && settledWrites(state)
    )
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    const ids = projectOf(runtime.getSnapshot())?.takes.map(({ id }) => id)
    await letGoHeldTakes(memory.store, new Set(ids), null)
    await until(
      runtime,
      (state) => projectOf(state)?.takes[0]?.onPhone === false
    )
    let heard: Blob | null = null
    soundbiteAudioFrom(() => Promise.resolve(heard))
    runtime.dispatch({ type: "playPressed" })
    await until(
      runtime,
      (state) => state.notice === STUDIO_WORDS.notice.audioAway
    )
    heard = new Blob(["home's"])
    runtime.dispatch({ type: "playPressed" })
    await until(runtime, () => player.playing() === 1)
    soundbiteAudioFrom(() => Promise.resolve(null))
  })

  it("when the page is hidden while a take's audio is read, and shown again before it answers: nothing plays (VC4)", async () => {
    const page = simulatedPage()
    const player = simulatedPlayer(page.watch)
    const memory = memoryProjectStore()
    const runtime = studio(memory, speaking(), "t", undefined, undefined, {
      onVisibility: page.watch,
      player,
    })
    await until(runtime, (state) => state.shelf.kind === "read")
    runtime.dispatch({ type: "primerPicked", file: new Blob([PRIMER_TEXT]) })
    await until(
      runtime,
      (state) => projectOf(state) !== null && settledWrites(state)
    )
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    runtime.dispatch({ type: "playPressed" })
    // Hidden and back within the same turn as Play: the read is still out.
    page.hide()
    page.show()
    expect(runtime.getSnapshot().activity.kind).toBe("idle")
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(player.playing()).toBe(0)
  })

  it("when the screen goes away mid-take: the take is kept after it", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    first.dispatch({ type: "recordChosen" })
    first.dispatch({ type: "keepNextPressed" })
    first.dispatch({ type: "keepNextPressed" })
    first.dispatch({ type: "recordPressed" })
    await until(first, (state) => state.activity.kind === "recording")
    first.detach()
    await until(
      first,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    const [kept] = [...memory.projects.values()]
    expect(kept?.takes.map((take) => take.shot)).toEqual(["next"])
    expect(await resumedOn(memory)).toEqual({ kind: "record", shot: "next" })
  })
})

describe("two screens at once", () => {
  it("each sees the other's takes, and neither's is lost", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    const second = studio(memory, speaking(), "u")
    await until(second, (state) => projectOf(state) !== null)
    first.dispatch({ type: "recordChosen" })
    await until(first, settledWrites)
    await until(second, settledWrites)
    second.dispatch({ type: "recordChosen" })
    await recordOne(first)
    // The second screen read the first's take as it landed.
    await until(second, () => projectIn(second).takes.length === 1)
    await recordOne(second)
    const [kept] = [...memory.projects.values()]
    expect(kept?.takes.map((take) => take.id)).toEqual(["t1", "u1"])
    expect(memory.audio.size).toBe(2)
  })

  it("another screen writes, then Done for now while a take is kept: the take is kept", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const other = studio(memory, speaking(), "u")
    await until(other, (state) => projectOf(state) !== null)
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    // Hold the next write while the other screen writes the same video.
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    memory.gate.hold = (): Promise<void> => held
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.inFlight?.kind === "keep")
    memory.gate.hold = null
    other.dispatch({ type: "recordChosen" })
    await until(other, settledWrites)
    // Done for now while the take is still being kept: its close queues.
    runtime.dispatch({ type: "doneForNowPressed" })
    release()
    await until(runtime, (state) => state.closed === "saved")
    const [kept] = [...memory.projects.values()]
    expect(kept?.takes.map((take) => take.id)).toEqual(["t1"])
    expect(memory.audio.size).toBe(1)
    expect(kept?.sittings.at(-1)).toMatchObject({
      shot: "path",
      done: STUDIO_WORDS.sittingDone([1]),
    })
    expect(kept?.sittings.at(-1)?.closedAt).not.toBeNull()
  })

  it("a change from another screen while a write is pending is read after it", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const other = studio(memory, speaking(), "u")
    await until(other, (state) => projectOf(state) !== null)
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    memory.gate.hold = (): Promise<void> => held
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, (state) => state.inFlight?.kind === "open")
    memory.gate.hold = null
    // The other screen opens a new video while this screen's write waits.
    other.dispatch({
      type: "primerPicked",
      file: new Blob([PRIMER_TEXT.replace("Playoff Delta, week 8", "Week 9")]),
    })
    await until(other, (state) => state.choosing !== null)
    other.dispatch({ type: "versionChosen", as: "new" })
    await until(other, (state) => projectsOfState(state).length === 2)
    expect(runtime.getSnapshot().stale).toBe(true)
    release()
    await until(runtime, (state) => projectsOfState(state).length === 2)
    expect(runtime.getSnapshot().stale).toBe(false)
  })

  it.each([
    ["fails", "while it is said", false, { finish: { kind: "fail", ms: 20 } }],
    [
      "fails",
      "while it is finished",
      true,
      { finish: { kind: "fail", ms: 20 } },
    ],
    [
      "comes back empty",
      "while it is said",
      false,
      { bytes: 0, durationMs: 5_000 },
    ],
  ] as const)(
    "VC6: a take whose recording %s once the screen is left %s is said by the next Start (#4215)",
    async (_, __, stopped, how) => {
      const memory = memoryProjectStore()
      const mic = simulatedMicrophone({
        now: Date.now,
        fallback: { ...SPEAKING, ...how },
      })
      const first = await opened(memory, mic.startRecording)
      first.dispatch({ type: "recordChosen" })
      await until(first, settledWrites)
      first.dispatch({ type: "recordPressed" })
      await until(first, (state) => state.activity.kind === "recording")
      if (stopped) first.dispatch({ type: "recordPressed" })
      first.detach()
      await until(first, (state) => state.activity.kind === "idle")
      const { notKept } = STUDIO_WORDS.notice
      expect([...memory.notices.values()]).toEqual([notKept])
      const next = studio(memory, speaking(), "u")
      await until(next, (state) => state.shelf.kind === "read")
      expect(next.getSnapshot().notice).toBe(notKept)
      await vi.waitFor(() => expect(memory.notices.size).toBe(0))
    }
  )

  it("a take refused after the screen went away is said by the next Start", async () => {
    const memory = memoryProjectStore()
    const first = await opened(memory)
    first.dispatch({ type: "recordChosen" })
    await until(first, settledWrites)
    first.dispatch({ type: "recordPressed" })
    await until(first, (state) => state.activity.kind === "recording")
    memory.gate.hold = (): Promise<void> => Promise.reject(new Error("disk"))
    first.detach()
    await until(first, (state) => state.activity.kind === "idle")
    memory.gate.hold = null
    expect([...memory.notices.values()]).toEqual([STUDIO_WORDS.notice.notKept])
    const next = studio(memory, speaking(), "u")
    await until(next, (state) => state.shelf.kind === "read")
    expect(next.getSnapshot().notice).toBe(STUDIO_WORDS.notice.notKept)
    await vi.waitFor(() => expect(memory.notices.size).toBe(0))
  })
})

describe("every video with takes on the phone", () => {
  it("is listed on Start and can be opened, so its takes can be let go", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "notYetPressed" })
    await until(runtime, settledWrites)
    const older = projectIn(runtime).id
    runtime.dispatch({
      type: "primerPicked",
      file: new Blob([PRIMER_TEXT.replace("Playoff Delta, week 8", "Week 9")]),
    })
    await until(runtime, (state) => state.choosing !== null)
    runtime.dispatch({ type: "versionChosen", as: "new" })
    await until(runtime, () => projectIn(runtime).id !== older)
    const state = runtime.getSnapshot()
    expect(
      othersOnPhone(
        state.shelf.kind === "read" ? state.shelf.projects : [],
        state.current
      )
    ).toEqual([{ id: older, title: "Playoff Delta, week 8", onPhone: 1 }])
    runtime.dispatch({ type: "projectOpened", project: older })
    expect(projectIn(runtime).id).toBe(older)
    runtime.dispatch({ type: "takesArrived", project: older, takes: ["t1"] })
    await until(runtime, (s) => s.notice === STUDIO_WORDS.notice.arrived(1))
    expect(memory.audio.size).toBe(1)
  })
})

describe("writes don't wait on reads", () => {
  it("a read that fails mid-take leaves Record on screen, and the take is kept", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    // Every read fails from here on; another screen writes another video.
    memory.store.room = (): Promise<number> =>
      Promise.reject(new Error("unreadable"))
    await memory.store.update(
      "other",
      () =>
        newProject("other", {
          author: "claude",
          message: "Primer",
          at: AT,
          cutList: cutListOf(primer()),
          primer: primer(),
        }).project
    )
    await until(runtime, (state) => state.notice === STUDIO_WORDS.notice.behind)
    expect(runtime.getSnapshot().shelf.kind).toBe("read")
    expect(runtime.getSnapshot().screen).toMatchObject({ kind: "record" })
    runtime.dispatch({ type: "recordPressed" })
    await until(
      runtime,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    const kept = [...memory.projects.values()].find(
      (each) => each.id !== "other"
    )
    expect(kept?.takes.map((take) => take.id)).toEqual(["t1"])
    expect(memory.audio.size).toBe(1)
  })
})

describe("a notice kept for the next Start", () => {
  it("survives a read that fails, and is let go once shown", async () => {
    const memory = memoryProjectStore()
    await memory.store.remember(STUDIO_WORDS.notice.notKept)
    const room = memory.store.room
    memory.store.room = (): Promise<number> =>
      Promise.reject(new Error("unreadable"))
    const runtime = studio(memory)
    await until(runtime, (state) => state.shelf.kind === "unreadable")
    expect(memory.notices.size).toBe(1)
    memory.store.room = room
    runtime.dispatch({ type: "retryRead" })
    await until(runtime, (state) => state.shelf.kind === "read")
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.notKept)
    await vi.waitFor(() => expect(memory.notices.size).toBe(0))
  })
})

describe("how a sitting went", () => {
  it("is filed against the sitting the store closed, when Done comes before the sitting opens", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    memory.gate.hold = (): Promise<void> => held
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, (state) => state.inFlight?.kind === "open")
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "wentChosen", went: "smooth" })
    expect(runtime.getSnapshot().screen).toMatchObject({ step: "saved" })
    // The answer waits for the sitting the store will close.
    expect(runtime.getSnapshot().filings).toMatchObject([
      { sitting: null, answer: { went: "smooth" } },
    ])
    memory.gate.hold = null
    release()
    await until(runtime, (state) => state.closed === "saved")
    await vi.waitFor(() => expect(memory.friction).toHaveLength(1))
    expect(memory.friction[0]).toMatchObject({ sitting: "s1", went: "smooth" })
    const [kept] = [...memory.projects.values()]
    expect(kept?.sittings.map((each) => each.id)).toEqual(["s1"])
  })
})

describe("what the screen says reached Drive", () => {
  it("counts only takes newly marked as in Drive", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    runtime.dispatch({ type: "recordChosen" })
    await recordOne(runtime)
    const { id } = projectIn(runtime)
    runtime.dispatch({
      type: "takesArrived",
      project: id,
      takes: ["t1", "no-such-take"],
    })
    await until(runtime, (s) => s.notice === STUDIO_WORDS.notice.arrived(1))
  })

  it("a refused take's notice stays when the sitting closes after it", async () => {
    const memory = memoryProjectStore([], 40_000)
    const runtime = studio(memory, speaking(4_000, 50_000))
    await until(runtime, (state) => state.shelf.kind === "read")
    runtime.dispatch({ type: "primerPicked", file: new Blob([PRIMER_TEXT]) })
    await until(
      runtime,
      (state) => projectOf(state) !== null && settledWrites(state)
    )
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    runtime.dispatch({ type: "doneForNowPressed" })
    await until(runtime, (state) => state.closed !== "saving")
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.notice.full(null, 0))
  })
})

/** A gate the next writes wait on, opened (or refused) by the test. */
function holdWrites(memory: ReturnType<typeof memoryProjectStore>): {
  readonly open: () => void
  readonly refuse: () => void
} {
  let open: () => void = () => undefined
  let refuse: () => void = () => undefined
  const held = new Promise<void>((resolve, reject) => {
    open = resolve
    refuse = (): void => reject(new Error("disk"))
  })
  // A refused gate refuses every write behind it, once.
  held.catch(() => undefined)
  memory.gate.hold = (): Promise<void> => held
  return {
    open: (): void => {
      memory.gate.hold = null
      open()
    },
    refuse: (): void => {
      memory.gate.hold = null
      refuse()
    },
  }
}

/** Opened on Record with one take kept, then Done for now with its close held. */
async function doneHeld(
  memory: ReturnType<typeof memoryProjectStore>
): Promise<{
  readonly runtime: Running
  readonly gate: ReturnType<typeof holdWrites>
}> {
  const runtime = await opened(memory)
  runtime.dispatch({ type: "recordChosen" })
  await recordOne(runtime)
  const gate = holdWrites(memory)
  runtime.dispatch({ type: "doneForNowPressed" })
  await until(runtime, (state) => state.inFlight?.kind === "close")
  return { runtime, gate }
}

describe("an answer waiting on its sitting's close", () => {
  it("is filed when the close lands, after Not yet left the Done screen", async () => {
    const memory = memoryProjectStore()
    const { runtime, gate } = await doneHeld(memory)
    runtime.dispatch({ type: "wentChosen", went: "smooth" })
    runtime.dispatch({ type: "notYetPressed" })
    expect(runtime.getSnapshot().screen).toEqual({ kind: "start" })
    gate.open()
    await vi.waitFor(() => expect(memory.friction).toHaveLength(1))
    expect(memory.friction[0]).toMatchObject({ sitting: "s1", went: "smooth" })
    expect(runtime.getSnapshot().filings).toEqual([])
  })

  it("is filed when the close lands, after the screen went away", async () => {
    const memory = memoryProjectStore()
    const { runtime, gate } = await doneHeld(memory)
    runtime.dispatch({ type: "wentChosen", went: "rough" })
    runtime.dispatch({ type: "snagTold", text: "The microphone" })
    runtime.detach()
    gate.open()
    await vi.waitFor(() => expect(memory.friction).toHaveLength(1))
    expect(memory.friction[0]).toMatchObject({
      sitting: "s1",
      gotInTheWay: "The microphone",
    })
  })

  it("whose close is refused after the screen went away is said by the next Start", async () => {
    const memory = memoryProjectStore()
    const { runtime, gate } = await doneHeld(memory)
    runtime.dispatch({ type: "wentChosen", went: "smooth" })
    runtime.detach()
    gate.refuse()
    await vi.waitFor(() =>
      expect([...memory.notices.values()]).toEqual([
        STUDIO_WORDS.done.notSaved,
        STUDIO_WORDS.done.answerNotKept,
      ])
    )
    expect(memory.friction).toEqual([])
  })
})

describe("Done for now twice while a take is still saving", () => {
  it("records both sittings and files both answers", async () => {
    let finish: () => void = () => undefined
    const finished = new Promise<void>((resolve) => {
      finish = resolve
    })
    // oxlint-disable-next-line one-owner/no-hand-written-microphone -- Studio's tests move onto the simulated microphone with its machine (#2442)
    const held: StartRecording = async () => {
      const recording = await speaking()()
      return {
        ...recording,
        finish: async (): Promise<Take> => {
          await finished
          return recording.finish()
        },
      }
    }
    const memory = memoryProjectStore()
    const runtime = await opened(memory, held)
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "saving")
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "wentChosen", went: "smooth" })
    runtime.dispatch({ type: "notYetPressed" })
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "wentChosen", went: "rough" })
    runtime.dispatch({ type: "snagTold", text: "Twice" })
    // The second sitting's open waits behind the first close, not ahead of it.
    expect(runtime.getSnapshot().held.map((each) => each.kind)).toEqual([
      "close",
      "open",
      "close",
    ])
    finish()
    await until(
      runtime,
      (state) => settledWrites(state) && state.filings.length === 0
    )
    expect(memory.friction.map((f) => [f.sitting, f.went])).toEqual([
      ["s1", "smooth"],
      ["s2", "rough"],
    ])
    const { sittings, takes } = projectIn(runtime)
    expect(sittings).toHaveLength(2)
    expect(takes).toHaveLength(1)
  })
})

describe("an answer whose report fails after the screen went away", () => {
  it("is said by the next Start", async () => {
    const memory = memoryProjectStore()
    const { runtime, gate } = await doneHeld(memory)
    // An answer already filed for this sitting makes the store refuse the report.
    memory.friction.push({
      project: projectIn(runtime).id,
      sitting: "s1",
      shot: "path",
      at: AT,
      went: "rough",
      gotInTheWay: null,
    })
    runtime.dispatch({ type: "wentChosen", went: "smooth" })
    runtime.detach()
    gate.open()
    await vi.waitFor(() =>
      expect([...memory.notices.values()]).toContain(
        STUDIO_WORDS.done.answerNotKept
      )
    )
  })
})

describe("a close refused after Not yet", () => {
  it("is said on the screen that is up", async () => {
    const memory = memoryProjectStore()
    const { runtime, gate } = await doneHeld(memory)
    runtime.dispatch({ type: "notYetPressed" })
    gate.refuse()
    await until(runtime, (state) => state.notice === STUDIO_WORDS.done.notSaved)
    expect(runtime.getSnapshot().screen).toEqual({ kind: "start" })
  })
})

describe("a screen that has gone", () => {
  it("lets go of no notice the store keeps for the next Start", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const other = studio(memory, speaking(), "u")
    await until(other, (state) => projectOf(state) !== null)
    const gate = holdWrites(memory)
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, (state) => state.inFlight?.kind === "open")
    // Another screen writes, so this one reads once its write lands.
    memory.gate.hold = null
    await memory.store.update(
      "other",
      () =>
        newProject("other", {
          author: "claude",
          message: "Primer",
          at: AT,
          cutList: cutListOf(primer()),
          primer: primer(),
        }).project
    )
    await until(runtime, (state) => state.stale)
    // Neither screen is on view when the notice is kept.
    other.detach()
    runtime.detach()
    await memory.store.remember(STUDIO_WORDS.notice.notKept)
    gate.open()
    await until(runtime, (state) => !state.stale && state.inFlight === null)
    await until(runtime, (state) => projectsOfState(state).length === 2)
    expect([...memory.notices.values()]).toEqual([STUDIO_WORDS.notice.notKept])
  })
})

/**
 * VC1 (`@some-ui/voice-capture`'s `takeRunner`) as Studio meets it: every
 * write held behind Done for now is let through within a bounded time of
 * it, over each way the microphone can answer (open never or late, finish
 * never), and a take begun while the microphone opened never lands in the
 * sitting Done for now closed (#2304).
 */
describe("VC1: a microphone that is slow or silent holds nothing for good", () => {
  /** A microphone the test opens by hand, or never. */
  function heldMic(): {
    mic: StartRecording
    open: () => void
    discarded: () => number
  } {
    let open: () => void = () => undefined
    let discards = 0
    // oxlint-disable-next-line one-owner/no-hand-written-microphone -- Studio's tests move onto the simulated microphone with its machine (#2442)
    const mic: StartRecording = () =>
      new Promise((resolve) => {
        open = (): void => {
          void speaking()().then((recording) =>
            resolve({
              ...recording,
              discard: (): void => {
                discards++
              },
            })
          )
        }
      })
    return { mic, open: () => open(), discarded: () => discards }
  }

  it("closes the sitting when the microphone never opens", async () => {
    const memory = memoryProjectStore()
    const silent = heldMic()
    const runtime = await opened(memory, silent.mic, {
      openMs: 30,
      finishMs: 30,
    })
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "opening")
    runtime.dispatch({ type: "doneForNowPressed" })
    await until(
      runtime,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    const project = projectIn(runtime)
    expect(project.sittings.at(-1)?.closedAt).toBeDefined()
  })

  it("closes the sitting when Done for now waits on a recording that never gives back what it heard", async () => {
    const memory = memoryProjectStore()
    // oxlint-disable-next-line one-owner/no-hand-written-microphone -- Studio's tests move onto the simulated microphone with its machine (#2442)
    const silent: StartRecording = () =>
      Promise.resolve({
        level: (): number => 0.3,
        finish: (): Promise<Take> => new Promise<Take>(() => undefined),
        discard: (): void => undefined,
      })
    const runtime = await opened(memory, silent, { openMs: 30, finishMs: 30 })
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "recording")
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "saving")
    runtime.dispatch({ type: "doneForNowPressed" })
    await until(
      runtime,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    const project = projectIn(runtime)
    expect(project.takes).toEqual([])
    expect(project.sittings.at(-1)?.closedAt).toBeDefined()
  })

  it("lets go of a microphone that opens after Done for now, and starts no take", async () => {
    const memory = memoryProjectStore()
    const slow = heldMic()
    const runtime = await opened(memory, slow.mic)
    runtime.dispatch({ type: "recordChosen" })
    runtime.dispatch({ type: "recordPressed" })
    await until(runtime, (state) => state.activity.kind === "opening")
    runtime.dispatch({ type: "doneForNowPressed" })
    runtime.dispatch({ type: "notYetPressed" })
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, (state) => state.screen.kind === "record")
    slow.open()
    await until(
      runtime,
      (state) => state.activity.kind === "idle" && settledWrites(state)
    )
    expect(slow.discarded()).toBe(1)
    const project = projectIn(runtime)
    expect(project.takes).toEqual([])
    expect(project.sittings.at(-1)?.closedAt).toBeDefined()
  })
})

/** ST9: the runtime logs each screen of a sitting, and nothing outside one. */
describe("Studio's time log", () => {
  /** A video opened on a runtime that keeps its time log in `storage`. */
  async function logged(): Promise<{
    runtime: StudioRuntime
    storage: ReturnType<typeof inMemoryStorage>
  }> {
    const storage = inMemoryStorage()
    const memory = memoryProjectStore()
    let tick = 0
    let ids = 0
    const runtime = createStudio({
      store: memory.store,
      startRecording: speaking(),
      now: () => NOW + 1_000 * tick++,
      newId: () => `id${++ids}`,
      readText: (file) => file.text(),
      onVisibility: (listener) => {
        listener(false)
        return (): void => undefined
      },
      player: {
        play: (): Playback => ({
          ended: new Promise(() => undefined),
          stop: vi.fn(),
        }),
      },
      timeLog: keptTimeLog(() => storage),
    })
    runtime.attach()
    await until(runtime, (state) => state.shelf.kind === "read")
    runtime.dispatch({
      type: "primerPicked",
      file: new Blob([PRIMER_TEXT], { type: "application/json" }),
    })
    await until(
      runtime,
      (state) => projectOf(state) !== null && settledWrites(state)
    )
    return { runtime, storage }
  }

  it("logs a sitting's screens from Record to Done for now", async () => {
    const { runtime, storage } = await logged()
    expect(keptTimeLog(() => storage).read()).toEqual([])
    runtime.dispatch({ type: "recordChosen" })
    await until(runtime, settledWrites)
    await recordOne(runtime)
    runtime.dispatch({ type: "doneForNowPressed" })
    await until(runtime, settledWrites)
    const events = keptTimeLog(() => storage).read()
    expect(events.map((event) => [event.type, event.screen])).toEqual([
      ["sitting_opened", null],
      ["screen_entered", "record:path"],
      ["screen_left", "record:path"],
      ["screen_entered", "done"],
      ["screen_left", "done"],
      ["sitting_closed", null],
    ])
    expect(new Set(events.map((event) => event.sitting)).size).toBe(1)
  })

  it("opens a sitting for Shape, Watch and Finish too, logged as that kind", async () => {
    const { runtime, storage } = await logged()
    runtime.dispatch({ type: "shapeChosen" })
    await until(runtime, settledWrites)
    const events = keptTimeLog(() => storage).read()
    expect(
      events.map((event) => [event.type, event.kind, event.screen])
    ).toEqual([
      ["sitting_opened", "shape", null],
      ["screen_entered", "shape", "shape"],
    ])
  })
})

/** ST6: Shape writes the chosen plans as the owner's revision, and nothing more. */
describe("Shape", () => {
  it("keeps a Look and a Voice plan as a new version of the video", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const before = latest(projectIn(runtime)).cutList
    runtime.dispatch({ type: "shapeChosen" })
    expect(runtime.getSnapshot().screen).toEqual({
      kind: "shape",
      step: "look",
      look: before.look,
      voice: before.voice,
    })
    runtime.dispatch({ type: "lookPicked", look: "lively" })
    runtime.dispatch({ type: "shapeNext" })
    runtime.dispatch({ type: "voicePicked", voice: "read" })
    runtime.dispatch({ type: "shapeKept" })
    await until(runtime, settledWrites)
    const kept = latest(projectIn(runtime))
    expect(kept.author).toBe("owner")
    expect(kept.cutList).toEqual({ ...before, look: "lively", voice: "read" })
    expect(runtime.getSnapshot().screen).toEqual({ kind: "start" })
    expect(runtime.getSnapshot().notice).toBe(
      STUDIO_WORDS.shape.kept("lively", "read")
    )
  })

  it("writes nothing when the plans are the ones kept", async () => {
    const memory = memoryProjectStore()
    const runtime = await opened(memory)
    const revisions = projectIn(runtime).revisions.length
    runtime.dispatch({ type: "shapeChosen" })
    runtime.dispatch({ type: "shapeNext" })
    runtime.dispatch({ type: "shapeKept" })
    await until(runtime, settledWrites)
    expect(projectIn(runtime).revisions).toHaveLength(revisions)
  })

  it("goes back a step, then to Start, keeping nothing", async () => {
    const runtime = await opened()
    runtime.dispatch({ type: "shapeChosen" })
    runtime.dispatch({ type: "shapeNext" })
    runtime.dispatch({ type: "shapeBack" })
    expect(runtime.getSnapshot().screen).toMatchObject({ step: "look" })
    runtime.dispatch({ type: "shapeBack" })
    expect(runtime.getSnapshot().screen).toEqual({ kind: "start" })
  })
})

/** ST7: Finish names the one thing missing, then keeps the mark and the link. */
/** The latest version's review render picked on Watch, and read; its scene times. */
async function reviewPicked(
  runtime: StudioRuntime
): Promise<ReadonlyArray<ShotTime>> {
  const { rev, cutList } = latest(projectIn(runtime))
  let start = 0
  const shotTimes = cutList.shots.map((each) => {
    const at = start
    start += each.durationMs
    return {
      id: each.id,
      cut: null,
      startMs: at,
      durationMs: each.durationMs,
    }
  })
  runtime.dispatch({
    type: "reviewPicked",
    files: [
      new Blob(["v"], { type: "video/mp4" }),
      new Blob(
        [
          JSON.stringify({
            schema: REVIEW_SCHEMA,
            title: cutList.title,
            rev,
            shotTimes,
          }),
        ],
        {
          type: "application/json",
        }
      ),
    ],
  })
  await until(
    runtime,
    (state) => state.screen.kind === "watch" && state.screen.review !== null
  )
  return shotTimes
}

describe("Finish", () => {
  /** A video kept on the phone with every scene taken, and whose idea each is said of `said`. */
  async function taken(
    said: ReadonlyArray<string> = ["a", "b", "c"]
  ): Promise<Running> {
    const state = ["a", "b", "c"].reduce(
      (at, id) =>
        run(at, { type: "takeStarted", shot: id }, take(`t-${id}`, id)),
      started()
    )
    const confirmed = said.reduce(
      (at, id) =>
        run(at, {
          type: "originSaid",
          shot: id,
          idea: { origin: "agent" },
          at: AT,
        }),
      state
    )
    const runtime = studio(memoryProjectStore([confirmed.project]))
    await until(runtime, (each) => projectOf(each) !== null)
    runtime.dispatch({ type: "finishChosen" })
    return runtime
  }

  it("goes straight to the first scene with no take", async () => {
    const runtime = await opened()
    runtime.dispatch({ type: "finishChosen" })
    expect(runtime.getSnapshot().screen).toEqual({ kind: "finish" })
    runtime.dispatch({ type: "finishGo" })
    const [first] = latest(projectIn(runtime)).cutList.shots
    expect(runtime.getSnapshot().screen).toEqual({
      kind: "record",
      shot: first?.id,
    })
  })

  it("waits on whose idea each scene is, and opens Watch at the first scene asked", async () => {
    const runtime = await taken(["a"])
    expect(finishOf(projectIn(runtime))).toEqual({
      kind: "idea",
      rev: 1,
      shot: "b",
      n: 2,
      count: 2,
    })
    runtime.dispatch({ type: "readyMarked" })
    expect(runtime.getSnapshot().queue).toEqual([])
    runtime.dispatch({ type: "finishGo" })
    expect(runtime.getSnapshot().screen).toMatchObject({
      kind: "watch",
      startAt: "b",
    })
    const [, second] = await reviewPicked(runtime)
    const { screen } = runtime.getSnapshot()
    if (screen.kind !== "watch") throw new Error("watch")
    expect(screen.atMs).toBe(second?.startMs)
    expect(ideaAsking(projectIn(runtime), screen, [])).toBe("b")
  })

  it("keeps the owner's mark, then the YouTube link, on the latest version", async () => {
    const runtime = await taken()
    runtime.dispatch({
      type: "linkPasted",
      text: "https://youtu.be/dQw4w9WgXcQ",
    })
    expect(finishOf(projectIn(runtime)).kind).toBe("unmarked")
    runtime.dispatch({ type: "readyMarked" })
    await until(runtime, (state) => settledWrites(state))
    expect(finishOf(projectIn(runtime))).toEqual({ kind: "ready", rev: 1 })
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.finish.marked)
    runtime.dispatch({ type: "linkPasted", text: "https://example.com/v" })
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.finish.notALink)
    runtime.dispatch({
      type: "linkPasted",
      text: "https://youtu.be/dQw4w9WgXcQ",
    })
    await until(runtime, (state) => settledWrites(state))
    expect(finishOf(projectIn(runtime))).toEqual({
      kind: "released",
      rev: 1,
      url: "https://youtu.be/dQw4w9WgXcQ",
    })
  })
})

/** ST8: Claude's version comes back as a file, picked as a primer is, and adds. */
describe("a version back from Claude", () => {
  const pick = (runtime: StudioRuntime, project: Project): void =>
    runtime.dispatch({
      type: "primerPicked",
      file: new Blob([projectFile(project)], { type: "application/json" }),
    })

  it("adds Claude's version to the video on the phone, and says so", async () => {
    const runtime = await opened()
    const kept = projectIn(runtime)
    const back = run(
      { project: kept, taking: null, closing: null },
      {
        type: "revised",
        author: "claude",
        message: "Scene 2 slower",
        at: AT,
        cutList: latest(kept).cutList,
      }
    ).project
    pick(runtime, back)
    await until(
      runtime,
      (state) =>
        settledWrites(state) &&
        state.notice === STUDIO_WORDS.merge.merged("Scene 2 slower")
    )
    expect(latest(projectIn(runtime)).message).toBe("Scene 2 slower")
    expect(projectIn(runtime).revisions).toHaveLength(kept.revisions.length + 1)
  })

  /** A Shape kept here after `kept` was shared: the look is now Lively. */
  async function shapedAfterSharing(runtime: StudioRuntime): Promise<void> {
    runtime.dispatch({ type: "shapeChosen" })
    runtime.dispatch({ type: "lookPicked", look: "lively" })
    runtime.dispatch({ type: "shapeNext" })
    runtime.dispatch({ type: "shapeKept" })
    await until(runtime, settledWrites)
  }

  const claudes = (kept: Project, cutList: CutListShape): Project =>
    run(
      { project: kept, taking: null, closing: null },
      {
        type: "revised",
        author: "claude",
        message: "Claude's cut",
        at: AT,
        cutList,
      }
    ).project

  it("comes in after a version made here, numbered after it (#2317)", async () => {
    const runtime = await opened()
    const kept = projectIn(runtime)
    await shapedAfterSharing(runtime)
    const revisions = projectIn(runtime).revisions.length
    const { cutList } = latest(kept)
    const [first, ...rest] = cutList.shots
    if (first === undefined) throw new Error("a video has a scene")
    pick(
      runtime,
      claudes(kept, {
        ...cutList,
        shots: [{ ...first, overrides: { transitionIn: "cut" } }, ...rest],
      })
    )
    await until(
      runtime,
      (state) =>
        settledWrites(state) &&
        state.notice === STUDIO_WORDS.merge.merged("Claude's cut")
    )
    const now = latest(projectIn(runtime))
    expect(now.rev).toBe(revisions + 1)
    expect(now.cutList.look).toBe("lively")
    expect(now.cutList.shots[0]?.overrides).toEqual({ transitionIn: "cut" })
  })

  it("keeps what this phone chose where Claude changed it too, and says so", async () => {
    const runtime = await opened()
    const kept = projectIn(runtime)
    await shapedAfterSharing(runtime)
    pick(runtime, claudes(kept, { ...latest(kept).cutList, look: "plain" }))
    const revisions = projectIn(runtime).revisions.length
    await until(
      runtime,
      (state) =>
        state.notice === STUDIO_WORDS.merge.kept({ scenes: [], plans: true })
    )
    expect(projectIn(runtime).revisions).toHaveLength(revisions)
    expect(latest(projectIn(runtime)).cutList.look).toBe("lively")
  })
})

/** ST5: Watch pins a note to the moment of the review render on screen. */
describe("Watch", () => {
  /** Watch open on a review render of the latest version; its scenes' times. */
  async function watching(
    runtime: StudioRuntime
  ): Promise<ReadonlyArray<ShotTime>> {
    runtime.dispatch({ type: "watchChosen" })
    return reviewPicked(runtime)
  }

  it("pins a note to the scene and offset playing, from the render's own times", async () => {
    const runtime = await opened()
    const { rev } = latest(projectIn(runtime))
    const [, second] = await watching(runtime)
    if (second === undefined) throw new Error("scenes")
    runtime.dispatch({ type: "playheadAt", ms: second.startMs + 250 })
    runtime.dispatch({ type: "notedHere", text: "Hold the list longer" })
    await until(
      runtime,
      (state) =>
        settledWrites(state) && state.notice === STUDIO_WORDS.watch.noted
    )
    expect(projectIn(runtime).notes).toEqual([
      expect.objectContaining({
        rev,
        shot: second.id,
        offsetMs: 250,
        author: "owner",
        text: "Hold the list longer",
        status: "open",
      }),
    ])
  })

  it("on an episode, asks what a note is about before keeping it (SH4)", async () => {
    const runtime = studio(
      memoryProjectStore([episodeProjectOf("w3", episodeText(), AT).project])
    )
    await until(
      runtime,
      (state) => projectOf(state)?.episode !== undefined && settledWrites(state)
    )
    const [, second] = await watching(runtime)
    if (second === undefined) throw new Error("scenes")
    const noteAt = async (
      text: string,
      about: "take" | "show"
    ): Promise<void> => {
      runtime.dispatch({ type: "playheadAt", ms: second.startMs + 250 })
      runtime.dispatch({ type: "notedHere", text })
      const { screen } = runtime.getSnapshot()
      expect(screen.kind === "watch" && screen.asking?.text).toBe(text)
      // Nothing is kept, no other note is taken, and Back doesn't drop it,
      // until it is answered.
      runtime.dispatch({ type: "notedHere", text: "Another" })
      runtime.dispatch({ type: "watchBack" })
      expect(runtime.getSnapshot().screen.kind).toBe("watch")
      expect(projectIn(runtime).notes.some((n) => n.text === text)).toBe(false)
      runtime.dispatch({ type: "aboutChosen", about })
      await until(
        runtime,
        (state) =>
          settledWrites(state) && state.notice === STUDIO_WORDS.watch.noted
      )
    }
    await noteAt("Hold the close longer every week", "show")
    const project = projectIn(runtime)
    expect(project.notes).toEqual([
      expect.objectContaining({
        shot: second.id,
        offsetMs: 250,
        text: "Hold the close longer every week",
        about: "show",
        status: "open",
      }),
    ])
    // A change to the show is for its next episodes: it holds back no Finish.
    expect(finishOf(project).kind).not.toBe("note")
    expect(showView([project], "Weekly")?.proposed).toEqual([
      {
        id: `${project.id}/${project.notes[0]?.id ?? ""}`,
        text: "Hold the close longer every week",
        from: STUDIO_WORDS.show.proposedFrom("week 3", "The close", 250),
      },
    ])
    await noteAt("I rushed this one", "take")
    const after = projectIn(runtime)
    expect(after.notes.at(-1)).toMatchObject({ about: "take", status: "open" })
    expect(finishOf(after).kind).toBe("note")
  })

  /** A recognizer the test speaks through: ready, words as heard, then the end. */
  function fakeListener(available = true): {
    listener: TurnListener
    ready: () => void
    say: (words: string) => void
    end: (result: Listened) => void
    /** Settles the `n`th listening (from 1), however many came after it. */
    endOf: (n: number, result: Listened) => void
    listens: () => number
    stops: () => number
    cancels: () => number
  } {
    let onWords: (words: string) => void = () => undefined
    let onReady: () => void = () => undefined
    let settle: (result: Listened) => void = () => undefined
    const settles: Array<(result: Listened) => void> = []
    let count = 0
    let stopped = 0
    let cancelled = 0
    return {
      listener: {
        available: () => Promise.resolve(available),
        listen: (heard, ready): Listening => {
          count += 1
          onWords = heard
          onReady = ready
          return {
            done: new Promise<Listened>((resolve) => {
              settle = resolve
              settles.push(resolve)
            }),
            stop: (): void => {
              stopped += 1
            },
            cancel: (): void => {
              cancelled += 1
            },
          }
        },
      },
      ready: () => onReady(),
      say: (words) => onWords(words),
      end: (result) => settle(result),
      endOf: (n, result) => settles[n - 1]?.(result),
      listens: () => count,
      stops: () => stopped,
      cancels: () => cancelled,
    }
  }

  const speakingIn = (
    state: ReturnType<StudioRuntime["getSnapshot"]>
  ): Speaking | null =>
    state.screen.kind === "watch" ? state.screen.speaking : null

  it("pins a spoken note to the moment it was begun, once its words are kept (ST5)", async () => {
    const voice = fakeListener()
    const runtime = await opened(
      undefined,
      undefined,
      undefined,
      voice.listener
    )
    const { rev } = latest(projectIn(runtime))
    const [, second] = await watching(runtime)
    if (second === undefined) throw new Error("scenes")
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "available"
    )
    runtime.dispatch({ type: "playheadAt", ms: second.startMs + 400 })
    runtime.dispatch({ type: "speakPressed" })
    voice.say("Hold the")
    expect(speakingIn(runtime.getSnapshot())?.words).toBe("Hold the")
    // The render plays on while the note is said.
    runtime.dispatch({ type: "playheadAt", ms: second.startMs + 1_900 })
    voice.end({ kind: "heard", words: "Hold the list longer " })
    await until(runtime, (state) => speakingIn(state)?.phase === "heard")
    expect(projectIn(runtime).notes).toEqual([])
    runtime.dispatch({ type: "spokenKept" })
    await until(
      runtime,
      (state) =>
        settledWrites(state) && state.notice === STUDIO_WORDS.watch.noted
    )
    expect(projectIn(runtime).notes).toEqual([
      expect.objectContaining({
        rev,
        shot: second.id,
        offsetMs: 400,
        author: "owner",
        text: "Hold the list longer",
      }),
    ])
  })

  it("says it again, or lets it go, and keeps nothing it wasn't told to", async () => {
    const voice = fakeListener()
    const runtime = await opened(
      undefined,
      undefined,
      undefined,
      voice.listener
    )
    await watching(runtime)
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "available"
    )
    runtime.dispatch({ type: "speakPressed" })
    voice.end({ kind: "heard", words: "Too fast" })
    await until(runtime, (state) => speakingIn(state)?.phase === "heard")
    runtime.dispatch({ type: "spokenAgain" })
    expect(voice.listens()).toBe(2)
    voice.end({ kind: "heard", words: "" })
    await until(
      runtime,
      (state) => state.notice === STUDIO_WORDS.watch.heardNothing
    )
    expect(speakingIn(runtime.getSnapshot())).toBeNull()
    runtime.dispatch({ type: "speakPressed" })
    voice.end({ kind: "heard", words: "Slower" })
    await until(runtime, (state) => speakingIn(state)?.phase === "heard")
    runtime.dispatch({ type: "spokenDropped" })
    expect(speakingIn(runtime.getSnapshot())).toBeNull()
    expect(projectIn(runtime).notes).toEqual([])
  })

  it("is getting ready, then finishing, and says when the recognizer never started (LS1)", async () => {
    const voice = fakeListener()
    const runtime = await opened(
      undefined,
      undefined,
      undefined,
      voice.listener
    )
    await watching(runtime)
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "available"
    )
    runtime.dispatch({ type: "speakPressed" })
    expect(speakingIn(runtime.getSnapshot())).toMatchObject({
      phase: "listening",
      ready: false,
    })
    voice.ready()
    expect(speakingIn(runtime.getSnapshot())?.ready).toBe(true)
    voice.say("Hold")
    runtime.dispatch({ type: "speakStopped" })
    expect(speakingIn(runtime.getSnapshot())).toMatchObject({
      phase: "finishing",
      words: "Hold",
    })
    expect(voice.stops()).toBe(1)
    // Words still arriving while finishing count.
    voice.say("Hold the list")
    voice.end({ kind: "heard", words: "" })
    await until(runtime, (state) => speakingIn(state)?.phase === "heard")
    expect(speakingIn(runtime.getSnapshot())?.words).toBe("Hold the list")
    runtime.dispatch({ type: "spokenDropped" })

    runtime.dispatch({ type: "speakPressed" })
    voice.end({ kind: "notStarted" })
    await until(
      runtime,
      (state) => state.notice === STUDIO_WORDS.watch.notStarted
    )
    expect(speakingIn(runtime.getSnapshot())).toBeNull()
    // The phone can still listen; the next note may try the voice again.
    const { screen } = runtime.getSnapshot()
    expect(screen.kind === "watch" && screen.listen).toBe("available")
  })

  it("lets a finishing note go with the words heard so far, or says none came (WT1, #3972 row 18)", async () => {
    const voice = fakeListener()
    const runtime = await opened(
      undefined,
      undefined,
      undefined,
      voice.listener
    )
    await watching(runtime)
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "available"
    )
    runtime.dispatch({ type: "speakPressed" })
    voice.say("Hold the list ")
    runtime.dispatch({ type: "speakStopped" })
    runtime.dispatch({ type: "finishLetGo" })
    expect(speakingIn(runtime.getSnapshot())).toMatchObject({
      phase: "heard",
      words: "Hold the list",
    })
    expect(voice.cancels()).toBe(1)
    // The recognizer's late answer changes nothing, and nothing is kept
    // until the person says so.
    voice.end({ kind: "heard", words: "Hold the list longer" })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(speakingIn(runtime.getSnapshot())?.words).toBe("Hold the list")
    expect(projectIn(runtime).notes).toEqual([])
    runtime.dispatch({ type: "spokenDropped" })

    // Not now only ends a finishing: while listening it does nothing.
    runtime.dispatch({ type: "speakPressed" })
    runtime.dispatch({ type: "finishLetGo" })
    expect(speakingIn(runtime.getSnapshot())?.phase).toBe("listening")
    expect(voice.cancels()).toBe(1)
    runtime.dispatch({ type: "speakStopped" })
    runtime.dispatch({ type: "finishLetGo" })
    expect(speakingIn(runtime.getSnapshot())).toBeNull()
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.watch.finishLetGo)
    expect(voice.cancels()).toBe(2)
    expect(projectIn(runtime).notes).toEqual([])
  })

  it.each<Listened>([
    { kind: "heard", words: "Too fast here" },
    { kind: "notStarted" },
    { kind: "unavailable" },
  ])(
    "says a note again straight after Not now, and the let-go listening's late $kind changes nothing",
    async (late) => {
      const voice = fakeListener()
      const runtime = await opened(
        undefined,
        undefined,
        undefined,
        voice.listener
      )
      await watching(runtime)
      await until(
        runtime,
        (state) =>
          state.screen.kind === "watch" && state.screen.listen === "available"
      )
      runtime.dispatch({ type: "speakPressed" })
      voice.say("Too fast")
      runtime.dispatch({ type: "speakStopped" })
      runtime.dispatch({ type: "finishLetGo" })
      runtime.dispatch({ type: "spokenAgain" })
      expect(voice.listens()).toBe(2)
      expect(speakingIn(runtime.getSnapshot())).toMatchObject({
        phase: "listening",
        words: "",
      })
      // The first listening answers late, as a recognizer let go of may.
      voice.endOf(1, late)
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(speakingIn(runtime.getSnapshot())).toMatchObject({
        phase: "listening",
        words: "",
      })
      // No words of its own are said over the new listening, and the phone
      // still listens.
      expect(runtime.getSnapshot().notice).toBe("")
      const { screen } = runtime.getSnapshot()
      expect(screen.kind === "watch" && screen.listen).toBe("available")
      voice.say("Slower")
      runtime.dispatch({ type: "speakStopped" })
      voice.endOf(2, { kind: "heard", words: "Slower here" })
      await until(runtime, (state) => speakingIn(state)?.phase === "heard")
      expect(speakingIn(runtime.getSnapshot())?.words).toBe("Slower here")
      expect(projectIn(runtime).notes).toEqual([])
    }
  )

  it("takes typed notes only, on a phone that can't listen", async () => {
    const voice = fakeListener(false)
    const runtime = await opened(
      undefined,
      undefined,
      undefined,
      voice.listener
    )
    await watching(runtime)
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "unavailable"
    )
    runtime.dispatch({ type: "speakPressed" })
    expect(voice.listens()).toBe(0)
  })

  /**
   * A video with scene a taken, and scene b's idea Claude's version gave as
   * the owner's, from an answer of the idea it came from (ST19); each scene
   * runs 2 s.
   */
  function withIdeas(): Project {
    const taken = run(
      started(),
      { type: "takeStarted", shot: "a" },
      take("t-a", "a")
    )
    const { cutList } = latest(taken.project)
    return run(taken, {
      type: "revised",
      author: "claude",
      message: "From your idea",
      at: AT,
      cutList: {
        ...cutList,
        shots: cutList.shots.map((each) =>
          each.id === "b"
            ? {
                ...each,
                idea: { origin: "you", from: { kind: "idea", id: "i1/what" } },
              }
            : each
        ),
      },
    }).project
  }

  /** `project` with Claude's next version giving scene `id` `idea`. */
  function claudeGives(project: Project, id: string, idea: Idea): Project {
    const { cutList } = latest(project)
    return run(
      { project, taking: null, closing: null },
      {
        type: "revised",
        author: "claude",
        message: "Another idea",
        at: AT,
        cutList: {
          ...cutList,
          shots: cutList.shots.map((each) =>
            each.id === id ? { ...each, idea } : each
          ),
        },
      }
    ).project
  }

  async function watchingIdeas(
    listener?: TurnListener,
    memory = memoryProjectStore([withIdeas()])
  ): Promise<Running> {
    const runtime = studio(memory, speaking(), "t", undefined, listener)
    await until(runtime, (state) => projectOf(state) !== null)
    await watching(runtime)
    return runtime
  }

  const fixIn = (
    state: ReturnType<StudioRuntime["getSnapshot"]>
  ): OriginFix | null =>
    state.screen.kind === "watch" ? state.screen.origin : null

  const ideaKept = (state: ReturnType<StudioRuntime["getSnapshot"]>): boolean =>
    settledWrites(state) && state.notice === STUDIO_WORDS.origin.kept

  it("asks whose idea the scene playing is, and keeps That's right as the owner's word (ST5)", async () => {
    const runtime = await watchingIdeas()
    const before = projectIn(runtime)
    expect(
      startView(before).sittings.find((row) => row.kind === "watch")?.status
    ).toBe(STUDIO_WORDS.watch.status(0, 3))
    runtime.dispatch({ type: "playheadAt", ms: 500 })
    // Only the scene playing is asked about.
    runtime.dispatch({ type: "ideaRight", shot: "b" })
    expect(runtime.getSnapshot().queue).toEqual([])
    runtime.dispatch({ type: "ideaRight", shot: "a" })
    await until(runtime, ideaKept)
    const project = projectIn(runtime)
    expect(project.revisions).toEqual(before.revisions)
    expect(project.origins).toEqual([
      { shot: "a", rev: 2, at: expect.any(String), idea: { origin: "agent" } },
    ])
    const { screen } = runtime.getSnapshot()
    if (screen.kind !== "watch") throw new Error("watch")
    expect(ideaAsking(project, { ...screen, atMs: 500 }, [])).toBeNull()
    expect(ideaAsking(project, { ...screen, atMs: 2_500 }, [])).toBe("b")
  })

  it("puts a scene right as yours, in its take: a new version of yours carrying it", async () => {
    const runtime = await watchingIdeas()
    runtime.dispatch({ type: "playheadAt", ms: 600 })
    runtime.dispatch({ type: "ideaNotQuite", shot: "a" })
    // Claude's already: putting it right can only make it yours.
    expect(fixIn(runtime.getSnapshot())).toEqual({
      shot: "a",
      offsetMs: 600,
      step: "words",
      asked: { origin: "agent" },
    })
    runtime.dispatch({ type: "ideaInTake" })
    await until(runtime, ideaKept)
    const project = projectIn(runtime)
    const idea = { origin: "you", from: { kind: "take", id: "t-a" } } as const
    expect(latest(project)).toMatchObject({
      rev: 3,
      author: "owner",
      message: STUDIO_WORDS.origin.revised(1, { who: "you", from: "take" }),
    })
    expect(latest(project).cutList.shots[0]?.idea).toEqual(idea)
    expect(project.origins).toEqual([
      { shot: "a", rev: 3, at: expect.any(String), idea },
    ])
    expect(fixIn(runtime.getSnapshot())).toBeNull()
  })

  it("puts yours right as Claude's, and asks nothing more of that scene", async () => {
    const runtime = await watchingIdeas()
    runtime.dispatch({ type: "playheadAt", ms: 2_500 })
    runtime.dispatch({ type: "ideaNotQuite", shot: "b" })
    expect(fixIn(runtime.getSnapshot())?.step).toBe("who")
    runtime.dispatch({ type: "ideaWho", who: "agent" })
    await until(runtime, ideaKept)
    const project = projectIn(runtime)
    expect(latest(project).cutList.shots[1]?.idea).toEqual({ origin: "agent" })
    expect(latest(project).message).toBe(
      STUDIO_WORDS.origin.revised(2, { who: "agent" })
    )
    expect(project.origins?.at(-1)).toMatchObject({ shot: "b", rev: 3 })
  })

  it("keeps yours in words typed now as your note, which leaves nothing open for Finish", async () => {
    const runtime = await watchingIdeas()
    runtime.dispatch({ type: "playheadAt", ms: 4_300 })
    runtime.dispatch({ type: "ideaNotQuite", shot: "c" })
    runtime.dispatch({ type: "ideaInWords", text: "  " })
    expect(runtime.getSnapshot().queue).toEqual([])
    runtime.dispatch({ type: "ideaInWords", text: "From my notebook, week 8" })
    await until(runtime, ideaKept)
    const project = projectIn(runtime)
    const [note] = project.notes
    expect(note).toMatchObject({
      rev: 3,
      shot: "c",
      offsetMs: 300,
      author: "owner",
      text: "From my notebook, week 8",
      status: "confirmed",
    })
    expect(latest(project).cutList.shots[2]?.idea).toEqual({
      origin: "you",
      from: { kind: "note", id: note?.id },
    })
    expect(finishOf(project).kind).not.toBe("note")
    expect(readProjectFile(projectFile(project)).ok).toBe(true)
  })

  it("keeps yours in words said now, through the phone's recognizer", async () => {
    const voice = fakeListener()
    const runtime = await watchingIdeas(voice.listener)
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "available"
    )
    runtime.dispatch({ type: "playheadAt", ms: 4_300 })
    runtime.dispatch({ type: "ideaNotQuite", shot: "c" })
    runtime.dispatch({ type: "playheadAt", ms: 5_000 })
    runtime.dispatch({ type: "speakPressed" })
    expect(speakingIn(runtime.getSnapshot())?.for).toBe("idea")
    voice.end({ kind: "heard", words: "It came to me at the game" })
    await until(runtime, (state) => speakingIn(state)?.phase === "heard")
    runtime.dispatch({ type: "spokenKept" })
    await until(runtime, ideaKept)
    expect(projectIn(runtime).notes).toEqual([
      expect.objectContaining({
        shot: "c",
        offsetMs: 300,
        text: "It came to me at the game",
        status: "confirmed",
      }),
    ])
  })

  it("leaves a correction begun with nothing kept", async () => {
    const voice = fakeListener()
    const runtime = await watchingIdeas(voice.listener)
    await until(
      runtime,
      (state) =>
        state.screen.kind === "watch" && state.screen.listen === "available"
    )
    const before = projectIn(runtime)
    runtime.dispatch({ type: "playheadAt", ms: 4_300 })
    runtime.dispatch({ type: "ideaNotQuite", shot: "c" })
    runtime.dispatch({ type: "speakPressed" })
    runtime.dispatch({ type: "ideaBack" })
    expect(fixIn(runtime.getSnapshot())).toBeNull()
    expect(speakingIn(runtime.getSnapshot())).toBeNull()
    expect(projectIn(runtime)).toEqual(before)
  })

  it("never asks of a bare card, nor counts it on Start", async () => {
    const ideas = withIdeas()
    const { cutList } = latest(ideas)
    const end: Shot = { ...shot("end"), picture: { kind: "card" } }
    const carded = run(
      { project: ideas, taking: null, closing: null },
      {
        type: "revised",
        author: "claude",
        message: "The series' end card",
        at: AT,
        cutList: { ...cutList, shots: [...cutList.shots, end] },
      }
    ).project
    const runtime = await watchingIdeas(undefined, memoryProjectStore([carded]))
    expect(
      startView(carded).sittings.find((row) => row.kind === "watch")?.status
    ).toBe(STUDIO_WORDS.watch.status(0, 3))
    const { screen } = runtime.getSnapshot()
    if (screen.kind !== "watch") throw new Error("watch")
    expect(ideaAsking(carded, { ...screen, atMs: 4_300 }, [])).toBe("c")
    expect(ideaAsking(carded, { ...screen, atMs: 6_300 }, [])).toBeNull()
    runtime.dispatch({ type: "playheadAt", ms: 6_300 })
    runtime.dispatch({ type: "ideaRight", shot: "end" })
    expect(runtime.getSnapshot().queue).toEqual([])
  })

  it("keeps nothing of That's right once another screen changed that idea, and asks again", async () => {
    const memory = memoryProjectStore([withIdeas()])
    const runtime = await watchingIdeas(undefined, memory)
    runtime.dispatch({ type: "playheadAt", ms: 500 })
    const gate = holdWrites(memory)
    runtime.dispatch({ type: "ideaRight", shot: "a" })
    await until(runtime, (state) => state.inFlight?.kind === "idea")
    // Another screen keeps Claude's version giving scene a a source first.
    const moved = claudeGives(projectIn(runtime), "a", {
      origin: "source",
      from: { title: "Week 8 picks", ref: "w8" },
    })
    memory.projects.set(moved.id, moved)
    gate.open()
    await until(runtime, settledWrites)
    expect(memory.projects.get(moved.id)).toEqual(moved)
    const state = runtime.getSnapshot()
    expect(state.notice).toBe(STUDIO_WORDS.origin.moved(1))
    if (state.screen.kind !== "watch") throw new Error("watch")
    expect(ideaAsking(projectIn(runtime), state.screen, [])).toBe("a")
  })

  it("asks again after an answer that wasn't kept, with a correction's words back", async () => {
    const memory = memoryProjectStore([withIdeas()])
    const runtime = await watchingIdeas(undefined, memory)
    runtime.dispatch({ type: "playheadAt", ms: 500 })
    const gate = holdWrites(memory)
    runtime.dispatch({ type: "ideaRight", shot: "a" })
    await until(runtime, (state) => state.inFlight?.kind === "idea")
    // While it is on its way, the scene isn't asked again.
    runtime.dispatch({ type: "ideaRight", shot: "a" })
    expect(runtime.getSnapshot().queue).toEqual([])
    gate.refuse()
    await until(
      runtime,
      (state) =>
        settledWrites(state) && state.notice === STUDIO_WORDS.notice.notSaved
    )
    runtime.dispatch({ type: "ideaRight", shot: "a" })
    await until(runtime, ideaKept)
    expect(projectIn(runtime).origins).toHaveLength(1)

    runtime.dispatch({ type: "playheadAt", ms: 4_300 })
    runtime.dispatch({ type: "ideaNotQuite", shot: "c" })
    const again = holdWrites(memory)
    runtime.dispatch({ type: "ideaInWords", text: "From my notebook" })
    await until(runtime, (state) => state.inFlight?.kind === "idea")
    expect(fixIn(runtime.getSnapshot())).toBeNull()
    again.refuse()
    await until(runtime, settledWrites)
    expect(fixIn(runtime.getSnapshot())).toEqual({
      shot: "c",
      offsetMs: 300,
      step: "words",
      asked: { origin: "agent" },
      draft: "From my notebook",
    })
    runtime.dispatch({ type: "ideaInWords", text: "From my notebook" })
    await until(runtime, ideaKept)
    expect(projectIn(runtime).notes.map((note) => note.text)).toEqual([
      "From my notebook",
    ])
  })

  it("asks for the video and the notes beside it together", async () => {
    const runtime = await opened()
    runtime.dispatch({ type: "watchChosen" })
    runtime.dispatch({
      type: "reviewPicked",
      files: [new Blob(["v"], { type: "video/mp4" })],
    })
    expect(runtime.getSnapshot().notice).toBe(STUDIO_WORDS.watch.pickBoth)
  })
})

/** ST4's quiet links: History and Time spent, each back to Start. */
describe("Start's quiet links", () => {
  it("reads the time log for Time spent, and goes back to Start", async () => {
    const runtime = await opened()
    runtime.dispatch({ type: "timeChosen" })
    await until(
      runtime,
      (state) => state.screen.kind === "time" && state.screen.log !== null
    )
    runtime.dispatch({ type: "quietBack" })
    expect(runtime.getSnapshot().screen).toEqual({ kind: "start" })
    runtime.dispatch({ type: "historyChosen" })
    expect(runtime.getSnapshot().screen).toEqual({ kind: "history" })
  })
})

/** ST5: a review is checked against the video on screen before it plays. */
describe("a review of another video", () => {
  it("is refused when its title or scenes differ, whatever its revision", async () => {
    const runtime = await opened()
    const { rev, cutList } = latest(projectIn(runtime))
    runtime.dispatch({ type: "watchChosen" })
    runtime.dispatch({
      type: "reviewPicked",
      files: [
        new Blob(["v"], { type: "video/mp4" }),
        new Blob(
          [
            JSON.stringify({
              schema: REVIEW_SCHEMA,
              title: `${cutList.title}, another`,
              rev,
              shotTimes: cutList.shots.map((each, index) => ({
                id: each.id,
                cut: null,
                startMs: index * 1_000,
                durationMs: 1_000,
              })),
            }),
          ],
          { type: "application/json" }
        ),
      ],
    })
    await until(
      runtime,
      (state) => state.notice === STUDIO_WORDS.watch.notThisVideo
    )
    expect(runtime.getSnapshot().screen).toMatchObject({
      kind: "watch",
      review: null,
      video: null,
    })
  })
})
