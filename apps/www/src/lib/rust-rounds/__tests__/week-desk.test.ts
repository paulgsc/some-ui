/**
 * @vitest-environment jsdom
 */
import { WEEK_TAKES_KEY } from "@some-ui/rust-rounds"
import { expect, it, vi } from "vitest"

import { rustWeekDesk } from "@/lib/rust-rounds"
import { wireVoiceMarks } from "@/lib/voice-marks"

it("owes home the mark of a week's take a clean-up sends home set aside (C2929)", () => {
  const take = {
    id: "a",
    line: "week:ticket",
    takenAt: 1,
    durationMs: 1_000,
    mimeType: "audio/webm",
    waits: true,
    broughtBack: true,
  }
  localStorage.setItem(WEEK_TAKES_KEY, JSON.stringify([take]))
  const owe = vi.fn(() => true)
  const unwire = wireVoiceMarks({ owe, unowe: () => undefined })
  rustWeekDesk.phone().drop(["a"])
  unwire()
  expect(owe).toHaveBeenCalledWith("a", expect.any(String), "rust-round")
  expect(rustWeekDesk.kept()).toMatchObject([
    { id: "a", standing: "set-aside" },
  ])
})
