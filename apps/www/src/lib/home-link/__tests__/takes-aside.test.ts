import { afterEach, describe, expect, it, vi } from "vitest"

const now = vi.hoisted(() => ({ serves: "fits", epoch: 53 }))
vi.mock("@/lib/home-link/serves-now", () => ({
  servesNow: (): string => now.serves,
}))
vi.mock("@some-ui/server-routes", async (actual) => ({
  ...(await actual<object>()),
  get SERVER_CONTRACT_EPOCH(): number {
    return now.epoch
  },
}))

afterEach(() => {
  vi.resetModules()
})

describe("whether home takes a note with its set-aside mark (LA13)", () => {
  it.each([
    [53, "fits", true],
    [54, "fits", true],
    // A home that fits an older build may drop the mark and say nothing.
    [52, "fits", false],
    [53, "not-yet", false],
    [53, "too-old", false],
  ])("at epoch %i, home saying %s: %s", async (epoch, serves, takes) => {
    Object.assign(now, { epoch, serves })
    const { takesAside } = await import("@/lib/home-link/set-aside")
    expect(takesAside()).toBe(takes)
  })
})
