/**
 * @vitest-environment jsdom
 *
 * The owner's modes, edited in Clock's settings (#3965), through the screen
 * onto the phone's records: a rename saved as one version the fold reads, a
 * mode added with its first task, both ids with the owner's mark, and an
 * anchor hidden refused, saying why, with nothing kept and the draft left.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { fold } from "@/lib/clock/fold"
import { OWNERS_MARK } from "@/lib/clock/mode-schema"
import { MODE_WORDS } from "@/lib/clock/mode-words"
import type * as Records from "@/lib/clock/records"
import type * as Editor from "@/components/clock/modes-editor"

const W = MODE_WORDS.edit

/** Fresh each test: the records module keeps its snapshot of storage between reads. */
let M: {
  readonly ClockModes: typeof Editor.ClockModes
  readonly clockRecords: typeof Records.clockRecords
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  M = {
    ClockModes: (await import("@/components/clock/modes-editor")).ClockModes,
    clockRecords: (await import("@/lib/clock/records")).clockRecords,
  }
})
afterEach(cleanup)

const mount = async (): Promise<void> => {
  render(<M.ClockModes />)
  await act(() => Promise.resolve())
}

const button = (name: string | RegExp): HTMLElement =>
  screen.getByRole("button", { name })

const sheet = (): HTMLElement => screen.getByRole("dialog")

describe("CME1: a mode renamed is kept as one version, read from then on", () => {
  it("renames Cleaning, under Home, and saves", async () => {
    await mount()
    expect(button(W.save)).toHaveProperty("disabled", true)
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Cleaning")))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Tidying" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    expect(button(W.change("Tidying"))).toBeTruthy()
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.saved)).toBeTruthy()
    expect(M.clockRecords().map((r) => r.kind)).toEqual(["modes"])
    expect(fold(M.clockRecords()).modes.nameOf("home/clean")).toBe("Tidying")
    expect(button(W.save)).toHaveProperty("disabled", true)
  })
})

describe("CME2: a mode is added with its first task, both with the owner's mark", () => {
  it("adds The gym under Out, holding Lifting", async () => {
    await mount()
    fireEvent.click(button(W.open("Out")))
    fireEvent.click(button(W.addMode))
    const s = sheet()
    fireEvent.change(within(s).getByLabelText(W.name), {
      target: { value: "The gym" },
    })
    fireEvent.click(within(s).getByRole("button", { name: W.glyph("tools") }))
    fireEvent.change(within(s).getByLabelText(W.firstTask), {
      target: { value: "Lifting" },
    })
    fireEvent.click(within(s).getByRole("button", { name: W.add }))
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.saved)).toBeTruthy()
    const modes = fold(M.clockRecords()).modes
    const gym = modes.ringOf("out").find((m) => modes.nameOf(m) === "The gym")
    expect(gym).toBeDefined()
    if (gym === undefined) return
    expect(gym.includes(OWNERS_MARK)).toBe(true)
    expect(modes.glyphOf(gym)).toBe("tools")
    const lifting = modes.ringOf(gym).at(0)
    expect(lifting === undefined ? null : modes.nameOf(lifting)).toBe("Lifting")
    expect(lifting?.split("/").at(-1)?.includes(OWNERS_MARK)).toBe(true)
  })
})

describe("CME3: a version that breaks a rule is refused, saying why, and the draft stays", () => {
  it("won't hide Leisure, which Clock plans with", async () => {
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Leisure")))
    fireEvent.click(within(sheet()).getByRole("button", { name: W.hide }))
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    fireEvent.click(button(W.save))
    expect(
      screen.getByText(MODE_WORDS.refused({ k: "anchor", name: "Leisure" }))
    ).toBeTruthy()
    expect(M.clockRecords()).toEqual([])
    expect(button(W.discard)).toHaveProperty("disabled", false)
    fireEvent.click(button(W.discard))
    expect(button(W.save)).toHaveProperty("disabled", true)
  })
})
