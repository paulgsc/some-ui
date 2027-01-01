/**
 * @vitest-environment jsdom
 *
 * C3202 (#4724): what the Bites page left goes home from the app's start
 * alone. The page is gone, so nothing else would hand its store in on a phone
 * whose owner never opens Takes.
 */
import { bite, memorySoundbiteStore } from "@some-ui/soundbites/fixtures"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const copySoon = vi.hoisted(() => vi.fn())
const { store } = memorySoundbiteStore([bite("b1", 0)])

vi.mock("@some-ui/soundbites/fixtures", async () => {
  const { createRequire } = await import("node:module")
  const at = createRequire(import.meta.url).resolve(
    "@some-ui/soundbites/fixtures"
  )
  const built: object = await import(/* @vite-ignore */ at)
  return built
})
// Tests build under `lan`, where Studio's package is a stub.
vi.mock("@some-ui/soundbites", () => ({
  phoneStudioKeeping: (): null => null,
  phoneSoundbiteKeeping: (): object => ({
    store,
    audioFrom: (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link/voice-copy", () => ({ copySoon }))
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  pairing: (): object => ({ kind: "paired", id: "home-a" }),
}))

const start = (): Promise<unknown> => import("@/routes/_dashboard/_apk")
const lane = async (): Promise<() => void> =>
  (await import("@/lib/home-link/voice-watch")).watchVoiceNotes()

/** What the next run would send. */
async function going(): Promise<ReadonlyArray<string>> {
  const { candidates, readStores } =
    await import("@/lib/home-link/voice-candidates")
  await readStores()
  return candidates().map(({ note: { id, of } }) => `${of} ${id}`)
}

beforeEach(() => {
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
  copySoon.mockClear()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it("asks for a copy home as the app starts, no page opened", async () => {
  await start()
  const stop = await lane()
  expect(copySoon).toHaveBeenCalled()
  expect(await going()).toEqual(["soundbite b1"])
  stop()
})

it("asks for one again if the phone's routes load after the lane is up", async () => {
  const stop = await lane()
  expect(await going()).toEqual([])
  copySoon.mockClear()
  await start()
  expect(copySoon).toHaveBeenCalled()
  expect(await going()).toEqual(["soundbite b1"])
  stop()
})
