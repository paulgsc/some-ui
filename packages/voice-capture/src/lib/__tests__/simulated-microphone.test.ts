import {
  simulatedMicrophone,
  SPEAKING,
} from "@voice-capture/lib/simulated-microphone"
import { describe, expect, it } from "vitest"

describe("the simulated microphone", () => {
  it("talks, then falls quiet once its script says, on the test's clock", async () => {
    let at = 1_000
    const mic = simulatedMicrophone({ now: () => at })
    mic.script({ ...SPEAKING, quietAfterMs: 2_500 }, SPEAKING)
    const quieting = await mic.startRecording()
    expect(quieting.level()).toBe(0.3)
    at += 2_499
    expect(quieting.level()).toBe(0.3)
    at += 1
    expect(quieting.level()).toBe(0)
    // With none said, it talks for as long as it is open.
    const talking = await mic.startRecording()
    at += 60_000
    expect(talking.level()).toBe(0.3)
  })
})
