/**
 * @vitest-environment jsdom
 *
 * DLO1 (#4286): a recording home deleted for good whose copy here couldn't go
 * is tried again at each start, of every kind, until it has gone.
 */
import type { BlobShelf } from "@some-ui/voice-capture"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { letGoDeleted, letGoOwed } from "@/lib/home-link/voice-let-go"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import type { VoiceOf } from "@/lib/voice-home/model"
import { VOICE_OFS } from "@/lib/voice-home/model"

const fakes = vi.hoisted(
  (): {
    /** What every store but LeetType's was told to let go. */
    readonly told: Array<ReadonlyArray<string>>
    fails: boolean
    /** Whether Studio and the soundbites have handed their stores in. */
    ready: boolean
    readonly shelves: Map<string, BlobShelf>
  } => ({ told: [], fails: false, ready: true, shelves: new Map() })
)

const goes = vi.hoisted(() => (deleted: Iterable<string>): Promise<true> => {
  if (fakes.fails) return Promise.reject(new Error("the shelf is shut"))
  fakes.told.push([...deleted])
  return Promise.resolve(true)
})
const desk = vi.hoisted(() => ({ letGoDeleted: goes }))

// oxlint-disable-next-line one-owner/no-hand-written-microphone -- only `savingShelf` is replaced, by the kit's own shelf in memory; the microphone is the kit's
vi.mock("@some-ui/voice-capture", async (actual) => {
  const real = await actual<object>()
  const { memorySaving, memoryShelf } =
    await import("@some-ui/voice-capture/testing")
  return {
    ...real,
    savingShelf: ({ dbName }: { dbName: string }): unknown => {
      const shelf = memoryShelf()
      fakes.shelves.set(dbName, shelf)
      return memorySaving(shelf)
    },
  }
})
vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))
vi.mock("@/lib/day-takes", () => ({ dayTakesDesk: desk }))
vi.mock("@/lib/hunch-takes", () => ({ hunchTakesDesk: desk }))
vi.mock("@/lib/idea-takes", () => ({
  ideaBundleDesk: desk,
  ideaRedoDesk: desk,
  ideaTakesDesk: desk,
}))
vi.mock("@/lib/interview-week", () => ({ interviewDesk: desk }))
vi.mock("@/lib/lens-takes", () => ({ lensTakesDesk: desk }))
vi.mock("@/lib/library-takes", () => ({ libraryTakesDesk: desk }))
vi.mock("@/lib/rust-rounds", () => ({
  rustRoundsDesk: desk,
  rustWeekDesk: desk,
}))
vi.mock("@/lib/reflection-voice", () => ({ reflectionsLeaving: desk }))
vi.mock("@/lib/jobs", () => ({ phoneJobs: (): unknown => desk }))
vi.mock("@/lib/scene-voice", () => ({
  letGoDeletedScene: goes,
  phoneSceneVoice: (): unknown => ({}),
}))
vi.mock("@/lib/game-bites", () => ({
  phoneGameBites: (): unknown => ({ letGo: goes }),
}))
vi.mock("@/lib/studio-keeping", () => ({
  studioKeeping: (): unknown =>
    fakes.ready ? { letGoDeletedTakes: goes } : null,
}))
vi.mock("@/lib/soundbite-keeping", () => ({
  soundbiteKeeping: (): unknown => (fakes.ready ? { store: desk } : null),
}))
vi.mock("@/lib/home-link", () => ({
  pairing: (): unknown => ({ kind: "unpaired" }),
}))
vi.mock("@/lib/home-link/voice-candidates", () => ({
  candidates: (): Array<never> => [],
}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({ drop: (): void => undefined }),
}))

const pass = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

beforeEach(() => {
  localStorage.clear()
  fakes.told.length = 0
  fakes.fails = false
  fakes.ready = true
})

const ELSEWHERE = VOICE_OFS.filter((of) => of !== "leetype")

describe("a recording home deleted for good that couldn't go (DLO1)", () => {
  it.each(ELSEWHERE)(
    "of kind %s goes at the first start that can, and is asked for no more",
    async (of: VoiceOf) => {
      fakes.fails = true
      expect(await letGoDeleted(of, ["a", "b"])).toBe(false)
      letGoOwed()
      await pass()
      expect(fakes.told).toEqual([])
      fakes.fails = false
      letGoOwed()
      await pass()
      expect(fakes.told[0]).toEqual(["a", "b"])
      const told = fakes.told.length
      letGoOwed()
      await pass()
      expect(fakes.told).toHaveLength(told)
    }
  )

  it("waits for its store to be handed in, and holds back none beside it", async () => {
    fakes.ready = false
    expect(await letGoDeleted("studio", ["t"])).toBe(false)
    fakes.fails = true
    expect(await letGoDeleted("day", ["d"])).toBe(false)
    fakes.fails = false
    letGoOwed()
    await pass()
    expect(fakes.told).toEqual([["d"]])
    fakes.ready = true
    letGoOwed()
    await pass()
    expect(fakes.told[1]).toEqual(["t"])
  })

  it("leaves a real desk, said to be deleted, though its sound couldn't go at first", async () => {
    const shelf = fakes.shelves.get("some-ui.leetype-takes")
    if (shelf === undefined) throw new Error("no shelf")
    localStorage.setItem(
      "some-ui:leetype-takes",
      JSON.stringify([
        {
          id: "a",
          line: "card",
          takenAt: 1,
          durationMs: 1,
          mimeType: "audio/webm",
        },
      ])
    )
    await shelf.put("a", new Blob(["said"]))
    const { ids } = shelf
    shelf.ids = (): Promise<never> => Promise.reject(new Error("idb"))
    expect(await letGoDeleted("leetype", ["a"])).toBe(false)
    shelf.ids = ids
    letGoOwed()
    await pass()
    expect(await leetypeTakesDesk.stored()).toEqual([])
    expect(leetypeTakesDesk.kept()).toMatchObject([
      { id: "a", onHome: true, deletedAt: expect.any(Number) },
    ])
  })
})
