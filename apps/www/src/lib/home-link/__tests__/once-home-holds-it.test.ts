/**
 * @vitest-environment jsdom
 *
 * LG1 (#4276): once home holds a recording, this phone lets it go. Over the
 * phone's own stores, their audio on shelves in memory: the whole backlog
 * leaves at the app's start, however full the phone and however many there
 * are, home asked nothing; one home doesn't hold, or that waits for its Send,
 * never does; and each row stays and plays from home.
 */
import { givesWay } from "@some-ui/core-utils"
import type { BlobShelf } from "@some-ui/voice-capture"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { dayTakesDesk } from "@/lib/day-takes"
import { tellWhereKept } from "@/lib/home-link/voice-held"
import { letGoHeld } from "@/lib/home-link/voice-let-go"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { fakePorts, WEEK } from "@/lib/interview-week/__tests__/fixture"
import { createInterviewWeek } from "@/lib/interview-week/runtime"
import { TAKES_KEY } from "@/lib/interview-week/store"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { reflectionsLeaving } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { sceneNotes } from "@/lib/scene-voice"
import { reflections } from "@/lib/session-reflection"
import type { PatternDesk, Take } from "@/lib/takes-desk"
import { deskList } from "@/lib/takes-desk"
import type { VoiceOf } from "@/lib/voice-home/model"
import { INITIAL_VOICE_HOME } from "@/lib/voice-home/model"

type Fakes = {
  /** Each shelf in memory, by its database. */
  readonly shelves: Map<string, BlobShelf>
  held: ReadonlyArray<string>
  readonly asked: Array<string>
}
const fakes = vi.hoisted((): Fakes => ({
  shelves: new Map(),
  held: [],
  asked: [],
}))

// Every store's shelf in memory: jsdom has no IndexedDB. The desks, the
// reflections and the scene notes each make their own as they are imported.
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
// The bites' own tests hold their leaving (`lib/game-bites`).
vi.mock("@/lib/game-bites", () => ({
  phoneGameBites: (): unknown => ({
    letGo: (): Promise<boolean> => Promise.resolve(true),
    ready: () => [],
    unread: () => null,
  }),
}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: (): unknown => ({ ...INITIAL_VOICE_HOME, held: fakes.held }),
    subscribe: () => (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link/voice-audio", () => ({
  askAudio: (id: string): Promise<Blob | null> => {
    fakes.asked.push(id)
    return Promise.resolve(null)
  },
}))

/** Every desk the lane carries: its kind, its list and how many it holds here. */
const DESKS: ReadonlyArray<{
  readonly of: VoiceOf
  readonly desk: Pick<PatternDesk, "kept" | "stored" | "sweep">
  readonly key: string
  readonly db: string
  readonly many: number
}> = [
  {
    of: "lens",
    desk: lensTakesDesk,
    key: "lens-takes",
    db: "lens-takes",
    many: 38,
  },
  {
    of: "hunch",
    desk: hunchTakesDesk,
    key: "hunch-takes",
    db: "hunch-takes",
    many: 38,
  },
  {
    of: "day",
    desk: dayTakesDesk,
    key: "day-takes",
    db: "day-takes",
    many: 38,
  },
  {
    of: "leetype",
    desk: leetypeTakesDesk,
    key: "leetype-takes",
    db: "leetype-takes",
    many: 38,
  },
  {
    of: "studio",
    desk: ideaTakesDesk,
    key: "idea-takes",
    db: "idea-takes",
    many: 38,
  },
  {
    of: "studio",
    desk: ideaBundleDesk,
    key: "idea-bundle-takes",
    db: "idea-bundle-takes",
    many: 20,
  },
  {
    of: "studio",
    desk: ideaRedoDesk,
    key: "idea-redo-takes",
    db: "idea-redo-takes",
    many: 20,
  },
  {
    of: "studio",
    desk: libraryTakesDesk,
    key: "library-takes",
    db: "library-takes",
    many: 38,
  },
  {
    of: "rust-round",
    desk: rustRoundsDesk,
    key: "rust-rounds.notes",
    db: "rust-rounds-notes",
    many: 60,
  },
  {
    of: "rust-round",
    desk: rustWeekDesk,
    key: "rust-rounds.week-takes",
    db: "rust-week-takes",
    many: 60,
  },
  {
    of: "interview",
    desk: interviewDesk,
    key: TAKES_KEY.slice("some-ui:".length),
    db: "interview-week-takes",
    many: 120,
  },
]

const shelfOf = (db: string): BlobShelf => {
  const shelf = fakes.shelves.get(`some-ui.${db}`)
  if (shelf === undefined) throw new Error(`no store keeps ${db}`)
  return shelf
}

const take = (id: string, n: number, over: Partial<Take> = {}): Take => ({
  id,
  // An open interview week's answer, among others: no kind waits on more.
  line: "2027-w01:conflict",
  takenAt: Date.parse("2026-12-22T18:00:00.000Z") + n,
  durationMs: 40_000,
  mimeType: "audio/webm;codecs=opus",
  ...over,
})

/** Fills this device's storage to its last character. */
function fill(): void {
  for (let size = 4_000_000; size >= 1;) {
    try {
      const had = localStorage.getItem("filling") ?? ""
      localStorage.setItem("filling", had + "x".repeat(size))
    } catch {
      size = Math.floor(size / 2)
    }
  }
}

const SPOKEN = Array.from({ length: 20 }, (_, n) => `reflection-${String(n)}`)

/** A phone that kept everything: each desk full, reflections and a draft. */
async function backlog(): Promise<void> {
  const held: Array<string> = []
  for (const { key, db, many } of DESKS) {
    const shelf = shelfOf(db)
    await shelf.remove(await shelf.ids())
    const list = deskList(`some-ui:${key}`, Number.POSITIVE_INFINITY)
    for (let n = 0; n < many; n += 1) {
      const id = `${db}-${String(n)}`
      await shelf.put(id, new Blob([id]))
      list.add(take(id, n))
      held.push(id)
    }
    for (const [id, over] of [
      [`${db}-unheld`, {}],
      [`${db}-waits`, { waits: true }],
    ] as const) {
      await shelf.put(id, new Blob([id]))
      list.add(take(id, many, over))
    }
    // Were home to say it holds one waiting for its Send, it stays (ST26).
    held.push(`${db}-waits`)
  }
  const voices = shelfOf("reflection-audio")
  await voices.remove(await voices.ids())
  for (const id of [...SPOKEN, "reflection-unheld"]) {
    await voices.put(id, new Blob([id]))
    reflections.keep({
      id,
      sessionId: "s1",
      createdAt: "2026-12-22T18:00:00.000Z",
      atMs: null,
      body: { kind: "voice", durationMs: 1, mimeType: "audio/webm", bytes: 1 },
    })
  }
  const scene = shelfOf("scene-voice")
  await scene.remove(await scene.ids())
  for (const id of ["draft", "draft-unheld"])
    await scene.put(id, new Blob([id]))
  localStorage.setItem(
    "some-ui:scene-voice",
    JSON.stringify(
      ["draft", "draft-unheld"].map((id) => ({
        id,
        durationMs: 1,
        mimeType: "audio/webm",
      }))
    )
  )
  fakes.held = [...held, ...SPOKEN, "draft"]
}

/** What the phone still holds the audio of, that home does too. */
async function stillHere(): Promise<ReadonlyArray<string>> {
  const left = await Promise.all([
    ...DESKS.map(({ desk }) => desk.stored()),
    reflectionsLeaving.stored(),
    shelfOf("scene-voice").ids(),
  ])
  return left.flat().filter((id) => !id.startsWith("on-home:"))
}

const EXPECTED = [
  ...DESKS.flatMap(({ db }) => [`${db}-unheld`, `${db}-waits`]),
  "reflection-unheld",
  "draft-unheld",
].sort()

beforeEach(() => {
  localStorage.clear()
  fakes.asked.length = 0
  window.dispatchEvent(new StorageEvent("storage", { key: null }))
})
afterEach(() => {
  localStorage.clear()
})

describe("LG1: the whole backlog home holds leaves at the app's start", () => {
  const CACHE = "once-home-holds-it-cache"
  it.each<{ what: string; full: () => void }>([
    { what: "room", full: (): void => undefined },
    {
      what: "storage full, a copy of home's to drop",
      full: (): void => {
        givesWay([CACHE])
        localStorage.setItem(CACHE, "x".repeat(20_000))
        fill()
      },
    },
    { what: "storage full, nothing to drop", full: fill },
  ])("with $what: over 500 recordings of nine kinds", async ({ full }) => {
    await backlog()
    expect(fakes.held.length).toBeGreaterThan(500)
    full()
    tellWhereKept()
    letGoHeld()
    await vi.waitFor(async () => {
      expect([...(await stillHere())].sort()).toEqual(EXPECTED)
    })

    // Every row stays, and none home holds reads as this phone's.
    const rowsSay = (): void => {
      for (const { desk, many, db } of DESKS) {
        const kept = desk.kept()
        expect(kept).toHaveLength(many + 1)
        expect(
          kept.filter(({ onHome }) => onHome !== true).map(({ id }) => id)
        ).toEqual([`${db}-unheld`])
      }
      expect(reflections.getSnapshot().kept).toHaveLength(SPOKEN.length + 1)
      expect(sceneNotes.read().map(({ id, onHome }) => [id, onHome])).toEqual(
        expect.arrayContaining([
          ["draft", true],
          ["draft-unheld", undefined],
        ])
      )
    }
    rowsSay()
    // A start later, none is taken for one whose audio never landed.
    for (const { desk } of DESKS) desk.sweep()
    await reflectionsLeaving.sweep()
    await new Promise((resolve) => setTimeout(resolve, 20))
    rowsSay()
    expect(fakes.asked).toEqual([])
  })
})

it("LG1: with nothing held under this pairing, nothing leaves", async () => {
  await backlog()
  const all = [...(await stillHere())].sort()
  fakes.held = []
  tellWhereKept()
  letGoHeld()
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect([...(await stillHere())].sort()).toEqual(all)
})

it("a take whose audio left is asked of home at each play, and says so when home gives none", async () => {
  await backlog()
  tellWhereKept()
  letGoHeld()
  await vi.waitFor(async () => {
    expect(await interviewDesk.stored()).toHaveLength(2)
  })
  const { pattern } = interviewDesk.phone()
  pattern.play("interview-week-takes-0")
  await vi.waitFor(() => {
    expect(pattern.getSnapshot().unplayable).toBe("interview-week-takes-0")
  })
  expect(fakes.asked).toEqual(["interview-week-takes-0"])
})

it("ends a week's Play all at a take home gives none of, so what its row says of it stands", async () => {
  const list = deskList(TAKES_KEY, Number.POSITIVE_INFINITY)
  for (const { id } of WEEK.cards) {
    list.add({
      id,
      durationMs: 9_000,
      mimeType: "audio/webm",
      line: `${WEEK.id}:read:${id}`,
      takenAt: 1,
      onHome: true,
    })
  }
  tellWhereKept()
  const desk = interviewDesk.phone()
  desk.recount()
  const run = createInterviewWeek(
    fakePorts({
      takes: desk,
      now: () => Date.parse(WEEK.opens) + 3_600_000,
    }).ports
  )
  const detach = run.attach()
  run.dispatch({ type: "review" })
  run.dispatch({ type: "playAll" })
  const [first] = WEEK.cards
  await vi.waitFor(() => {
    expect(desk.pattern.getSnapshot().unplayable).toBe(first.id)
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(fakes.asked).toEqual([first.id])
  expect(run.bundle.getSnapshot().playAll).toBeNull()
  detach()
})
