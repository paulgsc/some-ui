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
import type { PatternTake, TakeShelf } from "@some-ui/voice-capture"
import { isSoundless } from "@some-ui/voice-capture"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"

import { dayTakesDesk } from "@/lib/day-takes"
import { deletedHere } from "@/lib/home-link/deleted-here"
import { candidates } from "@/lib/home-link/voice-candidates"
import { tellWhereKept } from "@/lib/home-link/voice-held"
import {
  keptHereBy,
  letGoDeleted,
  letGoDeletedHere,
  letGoHeld,
} from "@/lib/home-link/voice-let-go"
import { watchVoiceNotes } from "@/lib/home-link/voice-watch"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { fakePorts, WEEK } from "@/lib/interview-week/__tests__/fixture"
import { createInterviewWeek } from "@/lib/interview-week/runtime"
import { TAKES_KEY } from "@/lib/interview-week/store"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { quickfireDesk } from "@/lib/quickfire"
import { phoneVoiceNote, reflectionsLeaving } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { phoneSceneVoice, sceneNotes } from "@/lib/scene-voice"
import { reflections } from "@/lib/session-reflection"
import { speakDesk } from "@/lib/speak"
import type { PatternDesk, Take } from "@/lib/takes-desk"
import { seededList } from "@/lib/takes-desk/__tests__/desk"
import type { VoiceOf } from "@/lib/voice-home/model"
import { INITIAL_VOICE_HOME } from "@/lib/voice-home/model"

type Fakes = {
  /** Each shelf in memory, by its database. */
  readonly shelves: Map<string, TakeShelf>
  held: ReadonlyArray<string>
  /** The pairing the voice record's word is under, and the link's own now. */
  recorded: string | null
  link:
    | { readonly kind: "paired"; readonly id: string }
    | { readonly kind: "reading" }
    | { readonly kind: "unpaired" }
  readonly asked: Array<string>
  /** Those home answered it has no sound for. */
  lacked: ReadonlyArray<string>
  /** Tells whoever listens that home answered of a sound. */
  heard: () => void
}
const fakes = vi.hoisted((): Fakes => ({
  shelves: new Map(),
  held: [],
  recorded: "home-a",
  link: { kind: "paired", id: "home-a" },
  asked: [],
  lacked: [],
  heard: () => undefined,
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
      // The device's own, so it outlives an app started again.
      const shelf = fakes.shelves.get(dbName) ?? memoryShelf()
      fakes.shelves.set(dbName, shelf)
      return memorySaving(shelf)
    },
  }
})
// The bites' own tests hold their leaving (`lib/game-bites`).
vi.mock("@/lib/game-bites", () => ({
  phoneGameBites: (): unknown => ({
    letGo: (): Promise<boolean> => Promise.resolve(true),
    owed: (): Array<never> => [],
    ready: () => [],
    unread: () => null,
    subscribe: () => (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  pairing: (): unknown => fakes.link,
}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: (): unknown => ({
      ...INITIAL_VOICE_HOME,
      pairing: fakes.recorded,
      // One home lost the sound of is held no more (HLS1).
      held: fakes.held.filter((id) => !fakes.lacked.includes(id)),
      lost: Object.fromEntries(fakes.lacked.map((id) => [id, null])),
    }),
    owe: (): boolean => true,
    drop: (): void => undefined,
    keeping: { answered: (): void => undefined },
    follow: (): void => undefined,
    settled: (): boolean => true,
    goStraight: (): void => undefined,
    subscribe: () => (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link/voice-audio", () => ({
  askAudio: (id: string): Promise<Blob | null> => {
    fakes.asked.push(id)
    return Promise.resolve(null)
  },
  homeHasNoSound: (): boolean => false,
}))
vi.mock("@/lib/home-link/home-sound", () => ({
  onHomeSound: (listener: () => void): (() => void) => {
    fakes.heard = listener
    return () => undefined
  },
  homeLacksSound: (id: string): boolean => fakes.lacked.includes(id),
}))

/** Every desk the lane carries: its kind, its list and how many it holds here. */
const DESKS: ReadonlyArray<{
  readonly of: VoiceOf
  readonly desk: Pick<PatternDesk, "kept" | "stored" | "sweep">
  /** Its rows as the screen draws them; none for the idea answers, on the kit alone. */
  readonly rows?: () => ReadonlyArray<PatternTake>
  readonly key: string
  readonly db: string
  readonly many: number
}> = [
  {
    of: "lens",
    desk: lensTakesDesk,
    rows: () => lensTakesDesk.phone().takes.getSnapshot(),
    key: "lens-takes",
    db: "lens-takes",
    many: 38,
  },
  {
    of: "hunch",
    desk: hunchTakesDesk,
    rows: () => hunchTakesDesk.phone().takes.getSnapshot(),
    key: "hunch-takes",
    db: "hunch-takes",
    many: 38,
  },
  {
    of: "quickfire",
    desk: quickfireDesk,
    rows: () => quickfireDesk.phone().takes.getSnapshot(),
    key: "quickfire.takes",
    db: "quickfire-takes",
    many: 58,
  },
  {
    of: "soundbite",
    desk: speakDesk,
    rows: () => speakDesk.phone().takes.getSnapshot(),
    key: "spoken-notes",
    db: "spoken-notes",
    many: 38,
  },
  {
    of: "day",
    desk: dayTakesDesk,
    rows: () => dayTakesDesk.phone().takes.getSnapshot(),
    key: "day-takes",
    db: "day-takes",
    many: 38,
  },
  {
    of: "leetype",
    desk: leetypeTakesDesk,
    rows: () => leetypeTakesDesk.phone().takes.getSnapshot(),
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
    rows: () => ideaBundleDesk.phone().takes.getSnapshot(),
    key: "idea-bundle-takes",
    db: "idea-bundle-takes",
    many: 20,
  },
  {
    of: "studio",
    desk: ideaRedoDesk,
    rows: () => ideaRedoDesk.phone().takes.getSnapshot(),
    key: "idea-redo-takes",
    db: "idea-redo-takes",
    many: 20,
  },
  {
    of: "studio",
    desk: libraryTakesDesk,
    rows: () => libraryTakesDesk.phone().takes.getSnapshot(),
    key: "library-takes",
    db: "library-takes",
    many: 38,
  },
  {
    of: "rust-round",
    desk: rustRoundsDesk,
    rows: () => rustRoundsDesk.phone().takes.getSnapshot(),
    key: "rust-rounds.notes",
    db: "rust-rounds-notes",
    many: 60,
  },
  {
    of: "rust-round",
    desk: rustWeekDesk,
    rows: () => rustWeekDesk.phone().takes.getSnapshot(),
    key: "rust-rounds.week-takes",
    db: "rust-week-takes",
    many: 60,
  },
  {
    of: "interview",
    desk: interviewDesk,
    rows: () => interviewDesk.phone().takes.getSnapshot(),
    key: TAKES_KEY.slice("some-ui:".length),
    db: "interview-week-takes",
    many: 120,
  },
]

const shelfOf = (db: string): TakeShelf => {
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
    const list = seededList(`some-ui:${key}`, Number.POSITIVE_INFINITY)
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
  fakes.link = { kind: "paired", id: "home-a" }
  fakes.recorded = "home-a"
  fakes.asked.length = 0
  fakes.lacked = []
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

it.each([
  { what: "is still being read", link: { kind: "reading" } },
  { what: "is another home's", link: { kind: "paired", id: "home-b" } },
] as const)(
  "LG1: nothing leaves on what home A held while the pairing $what (HP1)",
  async ({ link }) => {
    await backlog()
    const all = [...(await stillHere())].sort()
    // Storage was full as the phone was paired with B: the record names A yet.
    fakes.link = link
    tellWhereKept()
    letGoHeld()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect([...(await stillHere())].sort()).toEqual(all)
    // Nor does a cap take A's word: none is known held.
    expect(lensTakesDesk.held()).toBe(40)
  }
)

it("HLS1: a let-go under way stops for one home answers it has no sound for, and starts again without it", async () => {
  await backlog()
  tellWhereKept()
  letGoHeld()
  // Home answers while each store is still reading its shelf.
  const lost = DESKS.map(({ db }) => `${db}-0`)
  fakes.lacked = lost
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(await stillHere()).toEqual(expect.arrayContaining(lost))
  letGoHeld()
  await vi.waitFor(async () => {
    expect([...(await stillHere())].sort()).toEqual(
      [...EXPECTED, ...lost].sort()
    )
  })
})

describe("LG1: a removal that fails (AUL1)", () => {
  it("tries a scene note's again only on home's next word, never in a loop", async () => {
    await backlog()
    const shelf = shelfOf("scene-voice")
    const removing = vi
      .spyOn(shelf, "remove")
      .mockRejectedValue(new Error("idb"))
    const stop = phoneSceneVoice().subscribe(letGoHeld)
    tellWhereKept()
    letGoHeld()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(removing.mock.calls.length).toBeLessThan(5)
    stop()
    removing.mockRestore()
  })

  it("leaves the recording owed to the home paired with next, and lost to no let-go before it has it", async () => {
    await backlog()
    const scene = vi
      .spyOn(shelfOf("scene-voice"), "remove")
      .mockRejectedValue(new Error("idb"))
    const lens = vi
      .spyOn(shelfOf("lens-takes"), "remove")
      .mockRejectedValue(new Error("idb"))
    tellWhereKept()
    letGoHeld()
    await new Promise((resolve) => setTimeout(resolve, 50))
    scene.mockRestore()
    lens.mockRestore()

    // Paired with another home, which holds none of them.
    fakes.link = { kind: "paired", id: "home-b" }
    fakes.recorded = "home-b"
    fakes.held = ["another"]
    phoneSceneVoice().letGoScene()
    letGoHeld()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(sceneNotes.read().map(({ id }) => id)).toContain("draft")
    expect(await sceneNotes.audio("draft")).not.toBeNull()
    expect(await lensTakesDesk.audio("lens-takes-0")).not.toBeNull()
    // Each is offered to it, none taken for one that has left.
    const offered = new Map(
      candidates().map(({ note, away }) => [note.id, away === true])
    )
    expect(offered.get("draft")).toBe(false)
    expect(offered.get("lens-takes-0")).toBe(false)
  })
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
  const list = seededList(TAKES_KEY, Number.POSITIVE_INFINITY)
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

it("OHS1: each kind's row says its sound is gone once home answered so, and that it is on home again once home gives it", async () => {
  await backlog()
  tellWhereKept()
  letGoHeld()
  await vi.waitFor(async () => {
    expect([...(await stillHere())].sort()).toEqual(EXPECTED)
  })
  const spoken = phoneVoiceNote("s1", () => Promise.reject(new Error("no mic")))
  const stop = spoken.subscribe(() => undefined)
  const rows = (): ReadonlyArray<PatternTake> => [
    ...DESKS.flatMap((desk) => desk.rows?.() ?? []),
    ...spoken.getSnapshot(),
    ...phoneSceneVoice().getSnapshot().takes,
  ]
  const lacked = [
    ...DESKS.flatMap(({ db, rows: own }) => (own ? [`${db}-0`] : [])),
    "reflection-0",
    "draft",
  ].sort()
  const saidGone = (): ReadonlyArray<string> =>
    rows()
      .filter(isSoundless)
      .map(({ id }) => id)
      .sort()
  expect(saidGone()).toEqual([])
  // As the app runs: home's answer reaches every row by itself.
  const unwatch = watchVoiceNotes()
  // One whose sound is still here is not: this phone plays it.
  fakes.lacked = [...lacked, "draft-unheld"]
  fakes.heard()
  expect(saidGone()).toEqual(lacked)
  fakes.lacked = []
  fakes.heard()
  expect(saidGone()).toEqual([])
  unwatch()
  stop()
})

/** Every kind's `nth`, deleted for good on home A, each store failing `fails`. */
async function deletedAtA(
  fails: "its audio stayed" | "its mark wasn't stored",
  nth: number
): Promise<{ all: ReadonlyArray<string>; mend: () => void }> {
  await backlog()
  const ids = new Map<VoiceOf, Array<string>>([
    ["reflection", [`reflection-${String(nth)}`]],
    // A project's take, whose store isn't handed in: not let go of yet.
    ["studio", ["project-take"]],
  ])
  for (const { of, db } of DESKS)
    ids.set(of, [...(ids.get(of) ?? []), `${db}-${String(nth)}`])
  const stuck =
    fails === "its audio stayed"
      ? [...DESKS.map(({ db }) => db), "reflection-audio"].map((db) =>
          vi.spyOn(shelfOf(db), "remove").mockRejectedValue(new Error("idb"))
        )
      : // Neither the list nor the mark beside the audio is stored.
        [
          ...[...DESKS.map(({ db }) => db), "reflection-audio"].map((db) =>
            vi.spyOn(shelfOf(db), "put").mockRejectedValue(new Error("full"))
          ),
          vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new DOMException("full", "QuotaExceededError")
          }),
        ]
  for (const [of, each] of ids) await letGoDeleted(of, each)
  return {
    all: [...ids.values()].flat(),
    mend: (): void => {
      for (const each of stuck) each.mockRestore()
    },
  }
}

describe("DHG1: a recording deleted for good that its store couldn't let go of", () => {
  // A take of its own each: a store keeps in memory what has left it.
  it.each([
    { fails: "its audio stayed", after: "home-b", again: false, nth: 0 },
    { fails: "its audio stayed", after: "home-b", again: true, nth: 1 },
    { fails: "its audio stayed", after: "none", again: false, nth: 2 },
    { fails: "its audio stayed", after: "none", again: true, nth: 3 },
    // Nothing is stored at all, so it holds for the launch (its Tolerance).
    { fails: "its mark wasn't stored", after: "home-b", again: false, nth: 4 },
    { fails: "its mark wasn't stored", after: "none", again: false, nth: 5 },
  ] as const)(
    "of any kind is offered to no other home, and goes once it can ($fails; paired after with $after; app started again: $again)",
    async ({ fails, after, again, nth }) => {
      const { all, mend } = await deletedAtA(fails, nth)
      onTestFinished(mend)
      // Paired with another home, which holds none of them; or with none.
      fakes.link =
        after === "none"
          ? { kind: "unpaired" }
          : { kind: "paired", id: "home-b" }
      fakes.recorded = after === "none" ? null : "home-b"
      fakes.held = []
      if (again) vi.resetModules()
      // Started again, the app has nothing it held in memory.
      const app = again
        ? {
            candidates: (await import("@/lib/home-link/voice-candidates"))
              .candidates,
            deletedHere: (await import("@/lib/home-link/deleted-here"))
              .deletedHere,
            letGoDeletedHere: (await import("@/lib/home-link/voice-let-go"))
              .letGoDeletedHere,
          }
        : { candidates, deletedHere, letGoDeletedHere }
      const offered = (): ReadonlyArray<string> =>
        app
          .candidates()
          .filter(({ note, away }) => away !== true && all.includes(note.id))
          .map(({ note }) => note.id)
      expect(offered()).toEqual([])
      expect(app.deletedHere().map(({ id }) => id)).toEqual(
        expect.arrayContaining([...all])
      )
      // The rest go to that home as before.
      expect(app.candidates().map(({ note }) => note.id)).toContain(
        "lens-takes-9"
      )

      mend()
      await app.letGoDeletedHere()
      // Studio's kind, and the soundbites', wait for a store not handed in here.
      for (const { of, db } of DESKS)
        if (of !== "studio" && of !== "soundbite")
          expect(await shelfOf(db).get(`${db}-${String(nth)}`)).toBeNull()
      // Unpaired, each stays noted until the next pairing.
      if (after === "none") {
        expect(app.deletedHere().map(({ id }) => id)).toContain(
          `lens-takes-${String(nth)}`
        )
        fakes.link = { kind: "paired", id: "home-b" }
        fakes.recorded = "home-b"
        expect(offered()).toEqual([])
        await app.letGoDeletedHere()
      }
      expect(new Set(app.deletedHere().map(({ of }) => of))).toEqual(
        new Set(["studio", "soundbite"])
      )
    }
  )
})

describe("a copy still here of what home has (#4348)", () => {
  it("leaves soon until a let-go that knew home has it ended, and has no rule after", async () => {
    fakes.held = ["stuck"]
    const before = keptHereBy()
    letGoHeld()
    await vi.waitFor(() => {
      expect(keptHereBy()({ of: "lens", id: "stuck" })).toBeNull()
    })
    // One read before that let-go ended isn't said to have stayed.
    expect(before({ of: "lens", id: "stuck" })).toBe("leaving")
    expect(keptHereBy()({ of: "lens", id: "newer" })).toBe("leaving")
    // Their stores aren't handed in here, so their copies weren't tried.
    expect(keptHereBy()({ of: "studio", id: "stuck" })).toBe("leaving")
    // One whose record home doesn't have yet stays for that (SBP1).
    expect(keptHereBy()({ of: "soundbite", id: "stuck" })).toBe("noted")
    // One said on a screen has no record to wait for (#4724).
    const spoken = vi
      .spyOn(speakDesk, "kept")
      .mockReturnValue([
        { id: "said", line: "jobs", takenAt: 1, durationMs: 1, mimeType: "" },
      ])
    expect(keptHereBy()({ of: "soundbite", id: "said" })).toBe("leaving")
    spoken.mockRestore()
    expect(keptHereBy()({ of: "lens", id: "stuck", keeps: "drive" })).toBe(
      "drive"
    )
  })
})
