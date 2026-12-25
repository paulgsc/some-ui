/**
 * @vitest-environment jsdom
 *
 * IA2 through the voice lane's run (#4229): a take of a closed interview
 * week, its recording let go of at home, offered to home again by a phone
 * that no longer knows home holds it (paired again, or its record cleared).
 * The desk and what the run does with it are the phone's own; the shelf and
 * home are in memory.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { BlobShelf } from "@some-ui/voice-capture"
import { ONE_TAKE, takeItemView } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { beforeEach, expect, it, vi } from "vitest"

import { sendVoice } from "@/lib/home-link/voice-run"
import { interviewDesk } from "@/lib/interview-week"
import { TAKES_KEY } from "@/lib/interview-week/store"
import type * as TakesDesk from "@/lib/takes-desk"
import { seededList } from "@/lib/takes-desk/__tests__/desk"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"

type Fakes = {
  readonly shelves: Map<string, BlobShelf>
  home: VoiceHome | null
  pairing: string
  readonly linked: Set<() => void>
}

const fakes = vi.hoisted((): Fakes => ({
  shelves: new Map(),
  home: null,
  pairing: "pairing-1",
  linked: new Set(),
}))

// The desks as the app makes them, their audio on a shelf in memory.
vi.mock("@/lib/takes-desk", async (actual) => {
  const real = await actual<typeof TakesDesk>()
  const kit = await import("@some-ui/voice-capture/testing")
  const shelfFor = (dbName: string): ReturnType<typeof kit.memorySaving> => {
    const shelf = kit.memoryShelf()
    fakes.shelves.set(dbName, shelf)
    return kit.memorySaving(shelf)
  }
  const patternDesk: typeof real.patternDesk = (options) =>
    real.patternDesk({ ...options, shelf: shelfFor(options.dbName) })
  const takesDesk: typeof real.takesDesk = (options) =>
    real.takesDesk({ ...options, shelf: shelfFor(options.dbName) })
  return { ...real, patternDesk, takesDesk }
})
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): VoiceHome | null => fakes.home,
}))
vi.mock("@/lib/home-link", () => ({
  homeLink: (): unknown => ({
    subscribe: (listener: () => void): (() => void) => {
      fakes.linked.add(listener)
      return (): void => {
        fakes.linked.delete(listener)
      }
    },
    getSnapshot: (): unknown => ({ link: { kind: "paired" } }),
  }),
  pairing: (): unknown => ({ kind: "paired", id: fakes.pairing }),
}))

/** The take: another in each test, since the desk outlives them. */
let TAKE = "middle-0"
let takes = 0

/** Unpaired and paired again, as `id`. */
function pairAs(id: string): void {
  fakes.pairing = id
  for (const listener of fakes.linked) listener()
}

/** One run of the lane, under the pairing the phone holds as it starts. */
const run = (send: HomeCall): Promise<unknown> =>
  sendVoice(send, { pairing: fakes.pairing })

/** A home that takes each note, and counts them. */
function takesAll(): { send: HomeCall; puts: Array<string> } {
  const puts: Array<string> = []
  return {
    puts,
    send: (_method, path): ReturnType<HomeCall> => {
      puts.push(path)
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ note: { id: TAKE, sha256: "s" } }),
      })
    },
  }
}

const went = (): ReadonlyArray<unknown> => [
  { id: TAKE, recordingLetGoAt: "2026-11-23T08:00:00.000Z" },
]

/** Home, refusing the take, and listing `listed` when asked; null, no answer. */
function homeThat(listed: ReadonlyArray<unknown> | null): {
  send: HomeCall
  puts: Array<string>
} {
  const puts: Array<string> = []
  return {
    puts,
    send: (method, path): ReturnType<HomeCall> => {
      if (method === "GET" && path.startsWith("/voice-notes/kept")) {
        if (listed === null) return Promise.reject(new Error("no answer"))
        return Promise.resolve({
          status: 200,
          body: JSON.stringify({ kinds: [], weeks: [], notes: listed }),
        })
      }
      if (method === "PUT") puts.push(path)
      return Promise.resolve({
        status: 409,
        body: JSON.stringify({ error: { code: "deleted_for_good" } }),
      })
    },
  }
}

const shelf = (): BlobShelf => {
  const kept = fakes.shelves.get("some-ui.interview-week-takes")
  if (kept === undefined) throw new Error("the week's desk has a shelf")
  return kept
}

beforeEach(async () => {
  localStorage.clear()
  takes += 1
  TAKE = `middle-${String(takes)}`
  fakes.pairing = "pairing-1"
  // What this phone knew home held is under another pairing, or gone.
  fakes.home = createVoiceHome({
    storage: memoryStorage(),
    shelf: memoryShelf(),
    encode: () => Promise.resolve({ base64: "", sha256: "s" }),
    now: Date.now,
  })
  await shelf().remove(await shelf().ids())
  await shelf().put(TAKE, new Blob(["the last copy"]))
  seededList(TAKES_KEY, Number.POSITIVE_INFINITY).add({
    id: TAKE,
    line: "2026-w47:conflict",
    takenAt: Date.parse("2026-11-18T18:00:00.000Z"),
    durationMs: 40_000,
    mimeType: "audio/webm",
  })
})

it("IA2: lets go of the copy of a take home let go of at its week's close, and sends it no more, though the phone's record was cleared", async () => {
  const home = homeThat(went())
  await run(home.send)
  expect(home.puts).toHaveLength(1)
  expect(await interviewDesk.stored()).toEqual([])
  const [take] = interviewDesk.kept()
  expect(take).toMatchObject({ id: TAKE, onHome: true })
  expect(take.deletedAt).toBeUndefined()

  await run(home.send)
  expect(home.puts).toHaveLength(1)
})

it("IA2: lets it go when the phone is paired again with the same home", async () => {
  const first = takesAll()
  await run(first.send)
  expect(first.puts).toHaveLength(1)
  pairAs("pairing-2")
  const home = homeThat(went())
  await run(home.send)
  expect(home.puts).toHaveLength(1)
  expect(await interviewDesk.stored()).toEqual([])
})

it("IA2: an answer heard once the phone is paired with another home settles nothing there", async () => {
  const old = homeThat(went())
  await run((method, path, body) => {
    if (method === "GET") pairAs("pairing-2")
    return old.send(method, path, body)
  })
  expect(await shelf().ids()).toEqual([TAKE])
  // The other home never had it, so it goes there.
  const other = takesAll()
  await run(other.send)
  expect(other.puts).toHaveLength(1)
  expect(fakes.home?.getSnapshot().held).toEqual([TAKE])
})

it("IA2: lets go of one the owner deleted, which home doesn't list", async () => {
  await run(homeThat([]).send)
  expect(await interviewDesk.stored()).toEqual([])
  expect(interviewDesk.kept()[0]?.deletedAt).toEqual(expect.any(Number))
})

it("IA2: one the owner deleted goes, and is sent to no home, though heard so once paired with another", async () => {
  const old = homeThat([])
  await run((method, path, body) => {
    if (method === "GET") pairAs("pairing-2")
    return old.send(method, path, body)
  })
  expect(await interviewDesk.stored()).toEqual([])
  expect(interviewDesk.kept()[0]?.deletedAt).toEqual(expect.any(Number))
  const other = takesAll()
  await run(other.send)
  expect(other.puts).toEqual([])
})

it("IA2: keeps it when home doesn't answer which it was, and tries again at the next run", async () => {
  await expect(run(homeThat(null).send)).rejects.toThrow("no answer")
  expect(await shelf().ids()).toEqual([TAKE])
  expect(fakes.home?.getSnapshot().waiting.map(({ id }) => id)).toEqual([TAKE])
  const home = homeThat(went())
  await run(home.send)
  expect(home.puts).toHaveLength(1)
  expect(await interviewDesk.stored()).toEqual([])
  expect(fakes.home?.getSnapshot().waiting).toEqual([])
})

it("IA2: one whose audio can't be let go holds up no recording behind it", async () => {
  // Neither storage takes a mark.
  const noMark = vi.spyOn(shelf(), "put").mockRejectedValue(new Error("idb"))
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
  const home = homeThat(went())
  await expect(run(home.send)).resolves.toMatchObject({ kind: "synced" })
  expect(await shelf().ids()).toEqual([TAKE])
  noMark.mockRestore()
  full.mockRestore()
})

it("IA2: the row of one home let go of says its sound is gone, and offers no Play", async () => {
  await run(homeThat(went()).send)
  const row = takeItemView(
    interviewDesk.phone().pattern.getSnapshot(),
    interviewDesk.phone().takes.getSnapshot(),
    "2026-w47:conflict",
    ONE_TAKE
  ).current[0]
  expect(row.take.soundless).toBe(true)
  expect(row.canPlay).toBe(false)
})
