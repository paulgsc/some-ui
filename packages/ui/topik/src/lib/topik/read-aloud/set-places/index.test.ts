import type { SetPhase } from "@topik/lib/topik/read-aloud/set-machine"
import type { ReadAloudPlace } from "@topik/lib/topik/read-aloud/set-places"
import { placeOfPhase } from "@topik/lib/topik/read-aloud/set-places"
import { describe, expect, it } from "vitest"

type Unpaused = Exclude<SetPhase, { name: "paused" }>

/**
 * Every phase the set machine has but a pause, and the place each is: a
 * record over the phases' names, so a phase added is a test to write.
 */
const PLACES: Readonly<
  Record<Unpaused["name"], readonly [Unpaused, ReadAloudPlace | null]>
> = {
  idle: [{ name: "idle" }, null],
  glyphs: [{ name: "glyphs" }, "letters"],
  turn: [{ name: "turn" }, "your-turn"],
  audio: [{ name: "audio" }, "listening"],
  echo: [{ name: "echo" }, "echo"],
  gloss: [{ name: "gloss" }, "meaning"],
  "intro-audio": [{ name: "intro-audio" }, "listening"],
  "intro-hold": [{ name: "intro-hold" }, "listening"],
  summary: [{ name: "summary" }, "summary"],
  "sitting-over": [{ name: "sitting-over" }, "time-up"],
}

describe("CLP1: a read-aloud set's place is its phase", () => {
  it.each(Object.values(PLACES))("places %o at %s", (phase, place) => {
    expect(placeOfPhase(phase, "echo")).toBe(place)
    expect(placeOfPhase(phase, null)).toBe(place)
  })

  it.each(["learner", "hidden", "session"] as const)(
    "keeps the place before a pause by the %s",
    (by) => {
      for (const resume of ["entry", "summary"] as const) {
        const paused: SetPhase = { name: "paused", by, resume }
        expect(placeOfPhase(paused, "your-turn")).toBe("your-turn")
        expect(placeOfPhase(paused, "summary")).toBe("summary")
        expect(placeOfPhase(paused, null)).toBeNull()
      }
    }
  )
})
