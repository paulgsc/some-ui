/**
 * @vitest-environment jsdom
 *
 * The Now sheet (#3706, CLK3): the note takes no more than Clock keeps, and
 * when the phone refuses to keep what was said, everything typed stays and
 * a Notice says why. No refusal drops the words.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as Records from "@/lib/clock/records"
import { CLOCK_NOTE_MAX } from "@/lib/clock/records"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { NowSheet } from "@/components/clock/now-sheet"

const answer: { next: string } = vi.hoisted(() => ({ next: "kept" }))

vi.mock("@/lib/clock/records", async (importOriginal) => ({
  ...(await importOriginal<typeof Records>()),
  keepClockRecord: (): string => answer.next,
}))

beforeEach(() => {
  answer.next = "kept"
})
afterEach(cleanup)

function open(onSaved = vi.fn()): ReturnType<typeof vi.fn> {
  render(<NowSheet open now={19 * 60} onClose={vi.fn()} onSaved={onSaved} />)
  return onSaved
}

const note = (): HTMLInputElement =>
  screen.getByLabelText(CLOCK_WORDS.sheet.note)

describe("CLT6: what is typed into Now is never dropped", () => {
  it("takes no more than Clock keeps", () => {
    open()
    expect(note().maxLength).toBe(CLOCK_NOTE_MAX)
  })

  it.each(["unwritable", "full", "too-long", "taken", "malformed"])(
    "keeps the words and says why when the phone answers %s",
    (refusal) => {
      answer.next = refusal
      const saved = open()
      fireEvent.click(
        screen.getByRole("button", { name: CLOCK_WORDS.kind("rest") })
      )
      fireEvent.change(note(), { target: { value: "on the couch" } })
      fireEvent.click(
        screen.getByRole("button", { name: CLOCK_WORDS.sheet.save })
      )
      expect(saved).not.toHaveBeenCalled()
      expect(note().value).toBe("on the couch")
      expect(screen.getByRole("alert")).toBeTruthy()
    }
  )

  it("asks what first, keeping the note", () => {
    const saved = open()
    fireEvent.change(note(), { target: { value: "a walk" } })
    fireEvent.click(
      screen.getByRole("button", { name: CLOCK_WORDS.sheet.save })
    )
    expect(saved).not.toHaveBeenCalled()
    expect(note().value).toBe("a walk")
  })

  it("says what Now is once kept", () => {
    const saved = open()
    fireEvent.click(
      screen.getByRole("button", { name: CLOCK_WORDS.kind("rest") })
    )
    fireEvent.click(
      screen.getByRole("button", { name: CLOCK_WORDS.sheet.save })
    )
    expect(saved).toHaveBeenCalledWith(CLOCK_WORDS.sheet.saved("Rest", "19:00"))
  })
})
