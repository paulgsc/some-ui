/**
 * @vitest-environment jsdom
 *
 * The takes the phone's desks hold when storage refuses them (#4224), by
 * line. One whose item names its take only as it is kept is lost instead, as
 * one written later would join nothing.
 */
import { reasonRef } from "@some-ui/interview-week"
import { ticketLine } from "@some-ui/rust-rounds"
import { heldTakes, letHeldGo, microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone } from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { spokenLine } from "@/lib/episode-feedback/model"
import { LIBRARY_SHAPE } from "@/lib/library-takes"
import { QUICKFIRE_SHAPE } from "@/lib/quickfire"
import { WEEK_SHAPE } from "@/lib/rust-rounds"

import { testDesk } from "./desk"

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  for (const screen of heldTakes.getSnapshot().keys()) letHeldGo(screen)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const WEEK = "2026-w46"
const LIBRARY = "studio.take-library"
const RUST = "rust-rounds.week"

it.each([
  ["a take with no scene", LIBRARY, LIBRARY_SHAPE, "library", true],
  ["an episode note's", LIBRARY, LIBRARY_SHAPE, spokenLine("n1"), false],
  [
    "a Quickfire card's reason",
    "quickfire",
    QUICKFIRE_SHAPE,
    reasonRef("2026-w53.react", "c1"),
    true,
  ],
  ["a ticket's answer", RUST, WEEK_SHAPE, ticketLine(WEEK, "RR-1"), true],
  ["a pasted error's", RUST, WEEK_SHAPE, ticketLine(WEEK, "PASTE:1"), false],
] as const)("holds or loses %s", async (_, screen, shape, line, isHeld) => {
  const { pattern } = testDesk(
    simulatedMicrophone({ now: Date.now }),
    microphoneOwner(),
    { max: 40, maxMs: 60_000 },
    undefined,
    shape,
    undefined,
    screen
  ).phone
  pattern.tap(line, null)
  await vi.advanceTimersByTimeAsync(3_000)
  pattern.tap(line)
  await vi.advanceTimersByTimeAsync(100)
  expect(pattern.getSnapshot().ended?.ending).toBe("full")
  expect(heldTakes.getSnapshot().get(screen)?.held).toBe(isHeld ? 1 : undefined)
})
