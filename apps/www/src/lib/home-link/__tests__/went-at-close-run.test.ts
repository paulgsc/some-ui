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
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { beforeEach, expect, it, vi } from "vitest"

import { sendVoice } from "@/lib/home-link/voice-run"
import { interviewDesk } from "@/lib/interview-week"
import { TAKES_KEY } from "@/lib/interview-week/store"
import type * as TakesDesk from "@/lib/takes-desk"
import { deskList } from "@/lib/takes-desk"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"

type Fakes = {
  readonly shelves: Map<string, BlobShelf>
  home: VoiceHome | null
}

const fakes = vi.hoisted((): Fakes => ({ shelves: new Map(), home: null }))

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
    subscribe: () => (): void => undefined,
    getSnapshot: (): unknown => ({ link: { kind: "paired" } }),
  }),
  pairing: (): unknown => ({ kind: "paired", id: "pairing-2" }),
}))

const TAKE = "middle"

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
  // What this phone knew home held is under another pairing, or gone.
  fakes.home = createVoiceHome({
    storage: memoryStorage(),
    shelf: memoryShelf(),
    encode: () => Promise.resolve({ base64: "", sha256: "s" }),
    now: Date.now,
  })
  await shelf().put(TAKE, new Blob(["the last copy"]))
  deskList(TAKES_KEY, Number.POSITIVE_INFINITY).add({
    id: TAKE,
    line: "2026-w47:conflict",
    takenAt: Date.parse("2026-11-18T18:00:00.000Z"),
    durationMs: 40_000,
    mimeType: "audio/webm",
  })
})

it("IA2: keeps the last copy of a take home let go of at its week's close, and sends it no more", async () => {
  const home = homeThat([
    { id: TAKE, recordingLetGoAt: "2026-11-23T08:00:00.000Z" },
  ])
  await sendVoice(home.send, { pairing: "pairing-2" })
  expect(home.puts).toHaveLength(1)
  expect(await shelf().ids()).toEqual([TAKE])
  const [take] = interviewDesk.kept()
  expect(take.deletedAt).toBeUndefined()

  await sendVoice(home.send, { pairing: "pairing-2" })
  expect(home.puts).toHaveLength(1)
})

it("IA2: lets go of one the owner deleted, which home doesn't list", async () => {
  const home = homeThat([])
  await sendVoice(home.send, { pairing: "pairing-2" })
  expect(await shelf().ids()).toEqual([])
  expect(interviewDesk.kept()[0]?.deletedAt).toEqual(expect.any(Number))
})

it("IA2: keeps it, still to go, when home doesn't answer which it was", async () => {
  const home = homeThat(null)
  await sendVoice(home.send, { pairing: "pairing-2" }).catch(() => undefined)
  expect(await shelf().ids()).toEqual([TAKE])
  expect(fakes.home?.getSnapshot().waiting.map(({ id }) => id)).toEqual([TAKE])
})
