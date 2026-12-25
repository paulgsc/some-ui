/**
 * RDL1 (`packages/ui/resume/scripts/download.test.mjs`) for the pinned files
 * tests read: each thing the host does × when it stops doing it, under CI,
 * and that every wait fits the limit its readers name.
 */
import { PINNED_LIMIT_MS, readPinned } from "@video-render/pinned"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const URL = "https://pinned.example/week.json"
/** What three asks may take at most, as "no answer" below comes to. */
const ASKS_MS = 30_000

type Host = number | "no connection" | "a break mid-file" | "no answer"

let asked = 0
/** A host that does `what` for `times` asks, then sends the file. */
function host(what: Host, times: number): void {
  vi.stubGlobal("fetch", (_: string, init: RequestInit): Promise<Response> => {
    asked += 1
    if (asked > times) return Promise.resolve(Response.json({ week: 1 }))
    if (what === "no answer")
      return new Promise((_answered, failed) => {
        init.signal?.addEventListener("abort", () => {
          failed(new TypeError("timed out"))
        })
      })
    if (what === "a break mid-file") {
      const body = new ReadableStream({
        start: (file): void => {
          file.error(new TypeError("terminated"))
        },
      })
      return Promise.resolve(new Response(body))
    }
    return typeof what === "number"
      ? Promise.resolve(new Response("", { status: what }))
      : Promise.reject(new TypeError("fetch failed"))
  })
}

/** What reading the file came to, and how long that took. */
async function read(): Promise<{ said: unknown; waited: number }> {
  const from = Date.now()
  const reading = readPinned(URL)
    .catch((error: unknown) => error)
    .then((said) => ({ said, waited: Date.now() - from }))
  await vi.runAllTimersAsync()
  return await reading
}

beforeEach(() => {
  asked = 0
  vi.stubEnv("CI", "true")
  vi.useFakeTimers()
  // The real one runs on a clock of its own, which the fake doesn't move.
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const ended = new AbortController()
    setTimeout(() => {
      ended.abort()
    }, ms)
    return ended.signal
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe.each<[Host, number]>([
  ["no connection", 3_000],
  ["a break mid-file", 3_000],
  [500, 3_000],
  [503, 3_000],
  [429, 45_000],
])("RDL1: %s", (what, waits) => {
  it("is asked again until the file comes", async () => {
    host(what, 2)
    expect(await read()).toEqual({ said: { week: 1 }, waited: waits })
    expect(asked).toBe(3)
  })

  it("every time, fails after three asks, within the readers' limit", async () => {
    host(what, Infinity)
    const { said, waited } = await read()
    expect(String(said)).toMatch(/gave up after 3 attempts/)
    if (typeof what === "number")
      expect(String(said)).toContain(`: ${String(what)} (`)
    expect(asked).toBe(3)
    expect(waited).toBe(waits)
    expect(waited + ASKS_MS).toBeLessThan(PINNED_LIMIT_MS)
  })

  it("is asked once outside CI, where the test is skipped", async () => {
    vi.stubEnv("CI", "")
    host(what, 2)
    expect(await read()).toEqual({ said: null, waited: 0 })
    expect(asked).toBe(1)
  })
})

it("RDL1: a host that never answers is given up on, and asked again", async () => {
  host("no answer", Infinity)
  const { said, waited } = await read()
  expect(String(said)).toMatch(/gave up after 3 attempts/)
  expect({ asked, waited }).toEqual({ asked: 3, waited: ASKS_MS + 3_000 })
})

it("RDL1: a host that never answers, then does: asked again until the file comes", async () => {
  host("no answer", 2)
  expect(await read()).toEqual({ said: { week: 1 }, waited: 23_000 })
  expect(asked).toBe(3)
})

it.each([400, 403, 404, 410])(
  "RDL1: %i is an answer: not asked again",
  async (status) => {
    host(status, Infinity)
    const { said, waited } = await read()
    expect(String(said)).toContain(`${URL}: ${String(status)}`)
    expect({ asked, waited }).toEqual({ asked: 1, waited: 0 })
  }
)
