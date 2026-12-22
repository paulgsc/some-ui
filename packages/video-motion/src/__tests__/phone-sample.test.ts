import { phone } from "@video-motion/walk/phone"
import { describe, expect, it } from "vitest"

const SAMPLE = {
  schema: "some-ui.walk-sample/phone/1",
  app: "study",
  build: { root: "/tmp/dist", commit: "a".repeat(40) },
  path: "/foyer",
  at: "2026-12-22T09:30:00-08:00",
  timezone: "America/Los_Angeles",
  steps: [{ label: "Foyer", action: { kind: "open" }, holdMs: 1_000 }],
}

describe("a guide's journey (C2741)", () => {
  it("is walked on the phone stage, at the build it names", () => {
    const walk = phone.walk(phone.sample.parse(SAMPLE))
    expect(walk.stage).toMatchObject({ kind: "phone", root: "/tmp/dist" })
  })

  it("is refused a home that isn't the stand-in on this machine", () => {
    for (const home of [
      "https://home.example",
      "http://192.168.1.20:3000",
      "nonsense",
    ])
      expect(phone.sample.safeParse({ ...SAMPLE, home }).success).toBe(false)
  })

  it.each([
    [399, false],
    [400, true],
  ])(
    "holds a step at least as long as a tap leads its screen: %i ms",
    (holdMs, held) => {
      const steps = [{ ...SAMPLE.steps[0], holdMs }]
      expect(phone.sample.safeParse({ ...SAMPLE, steps }).success).toBe(held)
    }
  )
})
