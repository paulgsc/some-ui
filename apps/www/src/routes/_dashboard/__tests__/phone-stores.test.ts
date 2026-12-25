/**
 * @vitest-environment jsdom
 *
 * LG1 (#4276): the app's start hands Studio's store and the soundbites' to
 * the home link, whatever screen it starts on, so what home holds of either
 * leaves this phone without their pages opened.
 */
import { afterEach, expect, it, vi } from "vitest"

// Tests build under `lan`, where Studio's package is a stub.
vi.mock("@some-ui/soundbites", () => ({
  phoneStudioKeeping: (): string => "studio",
  phoneSoundbiteKeeping: (): string => "soundbites",
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each([
  { backend: "true", handed: true },
  { backend: "", handed: false },
])(
  "loading the phone's routes with the device backend '$backend' hands both stores in: $handed",
  async ({ backend, handed }) => {
    vi.stubEnv("VITE_DEVICE_BACKEND", backend)
    await import("@/routes/_dashboard/_apk")
    const { studioKeeping } = await import("@/lib/studio-keeping")
    const { soundbiteKeeping } = await import("@/lib/soundbite-keeping")
    expect(studioKeeping()).toBe(handed ? "studio" : null)
    expect(soundbiteKeeping()).toBe(handed ? "soundbites" : null)
  }
)
