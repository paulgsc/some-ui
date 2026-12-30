/**
 * @vitest-environment jsdom
 *
 * VO4 (#4250), through the voice lane's own watch and run: the owner's case
 * is a game bite said with an offer on screen, whose offer number the home
 * of the day refused. It goes again by itself once home says it runs
 * another version, at most once under each, and the app says home didn't
 * take it, once.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { addFailureSink } from "@some-ui/intent-kit"
import type { MemoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { ShelfFullError } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { MockInstance } from "vitest"
import { afterEach, expect, it, vi } from "vitest"

import { servesRun } from "@/lib/home-link/serves-now"
import { voiceLane } from "@/lib/home-link/voice"
import { copyRunning } from "@/lib/home-link/voice-copy"
import { voiceRefusal } from "@/lib/home-link/voice-held"
import { sendVoice } from "@/lib/home-link/voice-run"
import { watchVoiceNotes } from "@/lib/home-link/voice-watch"
import { rustWeekDesk } from "@/lib/rust-rounds"
import type { VoiceRefusal } from "@/lib/voice-home/model"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"
import { RefusedNotice } from "@/components/refused-notice"

const app = vi.hoisted(
  (): {
    home: VoiceHome | null
    bites: Array<object>
    /** The contract epoch home answers `/compat` with. */
    epoch: number
    /** Whether the voice lane is sending, as its run says. */
    run: { running: boolean }
    pairing: string
    /** Who listens to the link, to hear the pairing move. */
    readonly heard: Set<() => void>
  } => ({
    home: null,
    bites: [],
    epoch: 43,
    run: { running: false },
    pairing: "p1",
    heard: new Set(),
  })
)
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): VoiceHome | null => app.home,
}))
vi.mock("@/lib/game-bites", () => ({
  phoneGameBites: (): unknown => ({
    owed: (): Array<never> => [],
    ready: () => app.bites,
    getSnapshot: () => app.bites,
    subscribe: () => (): void => undefined,
    audio: () => Promise.resolve(new Blob(["said"])),
    letGo: () => Promise.resolve(true),
    isRead: () => true,
  }),
}))
vi.mock("@/lib/home-link/compat-read", () => ({
  askCompat: (): Promise<unknown> =>
    Promise.resolve({
      kind: "answered",
      answer: {
        status: 200,
        body: JSON.stringify({
          running: { epoch: app.epoch, version: "0.0.0" },
          supported: true,
          deploy: "none",
        }),
      },
    }),
}))
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  homeLink: (): unknown => ({
    subscribe: (listener: () => void): (() => void) => {
      app.heard.add(listener)
      return (): void => void app.heard.delete(listener)
    },
    getSnapshot: () => ({ link: { kind: "paired" } }),
  }),
  pairing: (): unknown => ({ kind: "paired", id: app.pairing }),
}))
vi.mock("@/lib/home-link/lanes", async (actual) => ({
  ...(await actual<object>()),
  laneRun: (): unknown => ({
    getSnapshot: () => app.run,
    subscribe: () => (): void => undefined,
  }),
}))
vi.mock("@/components/settings/device-recordings-link", () => ({
  RecordingsRoute: ({ children }: { children: string }): unknown => children,
}))
vi.mock("@some-ui/topik", () => ({}))

const SEQ = "1765669800001"
const bite = {
  id: "b1",
  gameId: "401772981",
  at: "2026-12-13T23:50:05.123Z",
  contentType: "audio/webm",
  durationMs: 4000,
  fields: { how: "offered", scenario: "in.third-long", seq: SEQ },
  holdUntil: 0,
}

/** Home, refusing an offer number past `max`, as `describe_bite` does. */
const homeTaking = (max: number): { send: HomeCall; asked: Array<string> } => {
  const asked: Array<string> = []
  return {
    asked,
    send: (_method, path): Promise<HomeAnswer> => {
      const url = new URL(path, "https://home.example")
      const id = url.pathname.split("/")[2] ?? ""
      asked.push(id)
      return Promise.resolve(
        Number(url.searchParams.get("seq")) > max
          ? {
              status: 422,
              body: JSON.stringify({
                error: { details: { seq: ["not an offer's number"] } },
              }),
            }
          : {
              status: 200,
              body: JSON.stringify({ note: { id, sha256: "s" } }),
            }
      )
    },
  }
}
const OLD = 4_294_967_295
const FIXED = Number.MAX_SAFE_INTEGER

const logged: Array<string> = []
addFailureSink(({ error }) => logged.push(error.summary))

let stop: () => void = () => undefined
/** The app opened over `storage`, its lane watching. */
function open(storage: MemoryStorage, shelf = memoryShelf()): void {
  stop()
  app.home = createVoiceHome({
    storage,
    shelf,
    encode: () => Promise.resolve({ base64: "", sha256: "s" }),
    now: () => 0,
  })
  stop = watchVoiceNotes()
}
/** The app asks which version home runs, as it does at start, or on a return a while after the last. */
const front = async (): Promise<void> => {
  await servesRun().ask("start")
  await copyRunning()
}
const run = (send: HomeCall): Promise<unknown> =>
  sendVoice(send, { pairing: app.pairing })

afterEach(() => {
  stop()
  stop = (): void => undefined
  cleanup()
  app.epoch = 43
  app.pairing = "p1"
  vi.restoreAllMocks()
})

it("sends again, once home is another version, what the last one refused, across a restart", async () => {
  const [storage, shelf] = [memoryStorage(), memoryShelf()]
  app.bites = [bite]
  open(storage, shelf)
  await front()
  const old = homeTaking(OLD)
  await run(old.send)
  expect(app.home?.getSnapshot().refused).toMatchObject([
    { id: "b1", because: "fields", by: "43" },
  ])
  // Its row says which part home couldn't read, and the log home's own words.
  expect(voiceRefusal("b1")?.why).toContain("the number of the offer")
  expect(logged.join()).toContain("seq not an offer's number")
  // The same version, however often it says so: nothing goes.
  for (let asks = 0; asks < 3; asks++) {
    await front()
    await run(old.send)
  }
  expect(old.asked).toEqual(["b1"])

  open(storage, shelf)
  app.epoch = 44
  await front()
  // Hearing it is enough: the copy waits, so the lane asks for a run.
  expect(app.home?.getSnapshot().waiting).toMatchObject([{ id: "b1" }])
  expect(voiceLane.revision()).toBe(1)
  const fixed = homeTaking(FIXED)
  await run(fixed.send)
  expect(fixed.asked).toEqual(["b1"])
  expect(app.home?.getSnapshot()).toMatchObject({ held: ["b1"], refused: [] })
})

it("goes after the app is opened again, when its new try got no answer", async () => {
  const [storage, shelf] = [memoryStorage(), memoryShelf()]
  app.bites = [bite]
  open(storage, shelf)
  await front()
  await run(homeTaking(OLD).send)
  app.epoch = 44
  await front()
  const silent: HomeCall = () => Promise.reject(new Error("no answer"))
  await expect(run(silent)).rejects.toThrow("no answer")
  expect(app.home?.getSnapshot().held).toEqual([])

  open(storage, shelf)
  await front()
  const fixed = homeTaking(FIXED)
  await run(fixed.send)
  await run(fixed.send)
  expect(fixed.asked).toEqual(["b1"])
  expect(app.home?.getSnapshot()).toMatchObject({
    held: ["b1"],
    refused: [],
    waiting: [],
  })
})

it("goes though storage takes no record of it going (VO3)", async () => {
  const storage = memoryStorage()
  app.bites = [bite, { ...bite, id: "b2" }]
  open(storage)
  await front()
  await run(homeTaking(OLD).send)
  storage.full = true
  app.epoch = 44
  await front()
  const fixed = homeTaking(FIXED)
  await run(fixed.send)
  expect(fixed.asked).toEqual(["b1", "b2"])
  expect(app.home?.getSnapshot()).toMatchObject({
    held: ["b1", "b2"],
    refused: [],
  })
})

it("tries once more under each version that still can't read it, and keeps it refused", async () => {
  app.bites = [bite]
  open(memoryStorage())
  const old = homeTaking(OLD)
  await run(old.send)
  // Refused before this phone had heard any version: tried under the first.
  for (const epoch of [43, 44, 45]) {
    app.epoch = epoch
    for (let asks = 0; asks < 2; asks++) {
      await front()
      await run(old.send)
    }
  }
  expect(old.asked).toHaveLength(4)
  expect(app.home?.getSnapshot().refused).toMatchObject([
    { id: "b1", by: "45" },
  ])
})

it("leaves refused one no store lists at that moment, and tries it at a later hearing", async () => {
  app.bites = [bite]
  open(memoryStorage())
  await front()
  await run(homeTaking(OLD).send)
  app.epoch = 44
  app.bites = []
  await front()
  expect(app.home?.getSnapshot().refused[0]?.retrying).toBeUndefined()
  app.bites = [bite]
  await front()
  await run(homeTaking(FIXED).send)
  expect(app.home?.getSnapshot().held).toEqual(["b1"])
})

it("goes straight from its store with no room for a copy, one an earlier build kept with no kind", async () => {
  app.bites = [bite]
  const [storage, full] = [memoryStorage(), memoryShelf()]
  full.put = (): Promise<void> => Promise.reject(new ShelfFullError())
  storage.setItem(
    "some-ui:voice-home",
    JSON.stringify({
      waiting: [],
      held: [],
      refused: [{ id: "b1", why: "seq not an offer's number" }],
      roomless: [],
      pairing: "p1",
    })
  )
  open(storage, full)
  await front()
  await run(homeTaking(FIXED).send)
  expect(app.home?.getSnapshot()).toMatchObject({ held: ["b1"], refused: [] })
})

it("says nothing while one goes again, nor of one whose recording is gone", () => {
  const settled = { waiting: [], held: [], roomless: [], pairing: "p1" }
  const said = (refused: ReadonlyArray<object>): string | null => {
    const storage = memoryStorage()
    storage.setItem(
      "some-ui:voice-home",
      JSON.stringify({ ...settled, refused })
    )
    app.bites = []
    open(storage)
    const { unmount } = render(<RefusedNotice />)
    const line = screen.queryByRole("status")?.textContent ?? null
    unmount()
    return line
  }
  const fields = { id: "b1", why: "x", because: "fields", to: "p1" }
  const gone = { id: "b2", why: "its recording is gone from this phone" }
  expect(said([fields])).toContain("1 recording")
  // One stuck going again silences itself alone.
  expect(said([{ ...fields, retrying: true }])).toBeNull()
  expect(said([fields, { ...fields, id: "b3", retrying: true }])).toContain(
    "1 recording"
  )
  // Nor while a batch is being sent: it is counted once that ends.
  app.run = { running: true }
  expect(said([fields])).toBeNull()
  app.run = { running: false }
  expect(said([fields, gone])).toContain("1 recording")
  expect(said([{ ...gone, because: "gone" }])).toBeNull()
})

it("says home didn't take it, once, though it is refused again later", async () => {
  app.bites = [bite]
  open(memoryStorage())
  await front()
  await run(homeTaking(OLD).send)
  const { rerender } = render(<RefusedNotice />)
  expect(screen.getByRole("status").textContent).toContain(
    "Home didn't take 1 recording. It stays on this phone."
  )
  fireEvent.click(screen.getByRole("button"))
  expect(screen.queryByRole("status")).toBeNull()
  app.epoch = 44
  await front()
  await run(homeTaking(OLD).send)
  rerender(<RefusedNotice />)
  expect(app.home?.getSnapshot().refused).toHaveLength(1)
  expect(screen.queryByRole("status")).toBeNull()
})

/** The Rust week holding one take, `w1`, on `line`. */
function weekHolds(line: string): MockInstance<(typeof rustWeekDesk)["kept"]> {
  vi.spyOn(rustWeekDesk, "audio").mockResolvedValue(new Blob(["said"]))
  return vi
    .spyOn(rustWeekDesk, "kept")
    .mockReturnValue([
      { id: "w1", line, takenAt: 0, mimeType: "audio/webm", durationMs: 1 },
    ])
}

it("HP1: one an earlier build kept refused, saying neither whose it is nor which home, waits for its store and is asked of this home (#2955)", async () => {
  weekHolds("2026-w46:QM-311:1")
  app.bites = []
  servesRun().forget()
  const storage = memoryStorage()
  storage.setItem(
    "some-ui:voice-home",
    JSON.stringify({
      waiting: [],
      held: [],
      refused: [{ id: "w1", why: "x" }],
      roomless: [],
      pairing: "p1",
    })
  )
  open(storage)
  // Its store holds it back until home says what it serves.
  await copyRunning()
  expect(app.home?.getSnapshot().refused).toMatchObject([
    { id: "w1", retrying: true },
  ])
  await front()
  await run(homeTaking(FIXED).send)
  expect(app.home?.getSnapshot()).toMatchObject({ held: ["w1"], refused: [] })
})

it.each(["2026-w46:QM-311:1", "2026-w46:QM-311"])(
  "HP1: a Rust week's take (%s) one home refused goes to the next, though it waits until that one says what it serves (#2955)",
  async (line) => {
    const kept = weekHolds(line)
    const pairAnew = async (id: string): Promise<void> => {
      app.pairing = id
      servesRun().forget()
      for (const listener of [...app.heard]) listener()
      await copyRunning()
    }
    const refused = (): VoiceRefusal | undefined =>
      app.home?.getSnapshot().refused.find(({ id }) => id === "w1")
    app.bites = []
    open(memoryStorage())
    await front()
    const refusing: HomeCall = () =>
      Promise.resolve({ status: 409, body: "{}" })
    await run(refusing)
    expect(refused()).toMatchObject({ to: "p1" })

    await pairAnew("p2")
    await front()
    await run(refusing)
    expect(refused()).toMatchObject({ to: "p2" })
    expect(refused()?.retrying).toBeUndefined()

    await pairAnew("p3")
    await front()
    await run(homeTaking(FIXED).send)
    expect(app.home?.getSnapshot()).toMatchObject({ held: ["w1"], refused: [] })

    // Refused, then deleted here: set back at the run once the next home has answered.
    app.home?.heardSound("w1", "p3", false)
    await front()
    await run(refusing)
    kept.mockReturnValue([])
    await pairAnew("p4")
    await front()
    await run(homeTaking(FIXED).send)
    expect(refused()?.retrying).toBeUndefined()
  }
)
