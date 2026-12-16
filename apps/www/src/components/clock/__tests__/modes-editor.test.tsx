/**
 * @vitest-environment jsdom
 *
 * The owner's modes, edited in Clock's settings (#3965), through the screen
 * onto the phone's records: a rename saved as one version the fold reads, a
 * mode added with its first task, both ids with the owner's mark, and an
 * anchor hidden refused, saying why, with nothing kept and the draft left;
 * a draft undone inside a mode it added, a version saved before that can't
 * be read (by a newer Clock or not), and a version that arrives while the
 * draft is open.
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
import type { TreeBody } from "@/lib/clock/mode-basket"
import { step } from "@/lib/clock/mode-edit"
import { SEED } from "@/lib/clock/mode-seed"
import { MODE_WORDS } from "@/lib/clock/mode-words"
import type { ClockRecord, ModesBody } from "@/lib/clock/record"
import type * as Records from "@/lib/clock/records"
import type * as Editor from "@/components/clock/modes-editor"

const W = MODE_WORDS.edit

/** Fresh each test: the records module keeps its snapshot of storage between reads. */
let M: {
  readonly ClockModes: typeof Editor.ClockModes
  readonly clockRecords: typeof Records.clockRecords
  readonly keepClockRecord: typeof Records.keepClockRecord
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  M = {
    ClockModes: (await import("@/components/clock/modes-editor")).ClockModes,
    clockRecords: (await import("@/lib/clock/records")).clockRecords,
    keepClockRecord: (await import("@/lib/clock/records")).keepClockRecord,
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
    expect(modes.glyphOf(gym)).toBe("tools")
    const lifting = modes.ringOf(gym).at(0)
    expect(lifting === undefined ? null : modes.nameOf(lifting)).toBe("Lifting")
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

/** A version of the tree, as the phone keeps it, saved at `minute` past nine. */
const version = (id: string, body: TreeBody, minute: number): ClockRecord => ({
  id,
  kind: "modes",
  day: 1_000,
  recordedAt: `2026-12-15T09:${String(minute).padStart(2, "0")}:00.000Z`,
  body,
})

/** `SEED` with the node at `place/id` renamed. */
const renamed = (place: string, id: string, name: string): TreeBody =>
  step(SEED, { k: "rename", at: [place, id], name })

const addGym = (): void => {
  fireEvent.click(button(W.open("Out")))
  fireEvent.click(button(W.addMode))
  const s = sheet()
  fireEvent.change(within(s).getByLabelText(W.name), {
    target: { value: "The gym" },
  })
  fireEvent.change(within(s).getByLabelText(W.firstTask), {
    target: { value: "Lifting" },
  })
  fireEvent.click(within(s).getByRole("button", { name: W.add }))
}

describe("CME4: undone inside a mode it added, the screen goes back to a ring it has", () => {
  it("shows Out again, and the next add lands there", async () => {
    await mount()
    addGym()
    fireEvent.click(button(W.open("The gym")))
    fireEvent.click(button(W.discard))
    expect(button(W.back("Out"))).toBeTruthy()
    fireEvent.click(button(W.addTask))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Swimming" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.add }))
    expect(button(W.row("Swimming", false))).toBeTruthy()
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.saved)).toBeTruthy()
    const modes = fold(M.clockRecords()).modes
    expect(modes.ringOf("out").map((m) => modes.nameOf(m))).toContain(
      "Swimming"
    )
  })
})

describe("CME5: a draft that changes nothing keeps nothing", () => {
  it("renames Cleaning and back, presses Save, and keeps nothing", async () => {
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Cleaning")))
    const name = within(sheet()).getByLabelText(W.name)
    fireEvent.change(name, { target: { value: "Tidying" } })
    fireEvent.change(name, { target: { value: "Cleaning" } })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    fireEvent.click(button(W.save))
    expect(M.clockRecords()).toEqual([])
    expect(screen.queryByText(W.saved)).toBeNull()
  })
})

describe("CME6: nothing is saved over a version that can't be read here", () => {
  it("says so, and keeps nothing", async () => {
    // Saved without Cleaning: the seed's path is gone, so it stays unread.
    const dropped: TreeBody = {
      ...SEED,
      places: SEED.places.map((p) =>
        p.id === "home"
          ? { ...p, cycle: (p.cycle ?? []).filter((n) => n.id !== "clean") }
          : p
      ),
    }
    expect(M.keepClockRecord(version("old", dropped, 0))).toBe("kept")
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Eating")))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Meals" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.unread(false))).toBeTruthy()
    expect(M.clockRecords().map((r) => r.id)).toEqual(["old"])
  })
})

describe("CME10: a version a newer Clock saved asks for an update, not a fix", () => {
  it("says to update Clock, and keeps nothing", async () => {
    // An icon this phone's Clock doesn't draw yet.
    const newer: ModesBody = {
      ...SEED,
      places: SEED.places.map((p) =>
        p.id === "car" ? { ...p, glyph: "rocket" } : p
      ),
    }
    expect(
      M.keepClockRecord({
        id: "newer",
        kind: "modes",
        day: 1_000,
        recordedAt: "2026-12-15T09:00:00.000Z",
        body: newer,
      })
    ).toBe("kept")
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Cleaning")))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Tidying" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.unread(true))).toBeTruthy()
    expect(M.clockRecords().map((r) => r.id)).toEqual(["newer"])
  })
})

describe("CME7: a version that arrives while the draft is open is edited, never overwritten", () => {
  it("keeps Meals, saved meanwhile, beside Tidying", async () => {
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Cleaning")))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Tidying" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    act(() => {
      M.keepClockRecord(version("other", renamed("home", "eat", "Meals"), 0))
    })
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.saved)).toBeTruthy()
    const modes = fold(M.clockRecords()).modes
    expect(modes.nameOf("home/eat")).toBe("Meals")
    expect(modes.nameOf("home/clean")).toBe("Tidying")
  })
})

describe("CME8: a save is never read as older than the version it was made from", () => {
  it("keeps Tidying after a version stamped ahead of this phone's clock", async () => {
    // Kept by a phone whose clock ran ahead: later than this phone's now.
    expect(
      M.keepClockRecord({
        ...version("ahead", renamed("home", "eat", "Meals"), 0),
        recordedAt: "2099-01-01T00:00:00.000Z",
      })
    ).toBe("kept")
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Cleaning")))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Tidying" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    fireEvent.click(button(W.save))
    const modes = fold(M.clockRecords()).modes
    expect(modes.nameOf("home/clean")).toBe("Tidying")
    expect(modes.nameOf("home/eat")).toBe("Meals")
  })
})

describe("CME9: a save made over a tree another tab changed since is refused, and the screen shows what is kept", () => {
  it("keeps nothing over Meals, saved in another tab, and shows it", async () => {
    await mount()
    fireEvent.click(button(W.open("Home")))
    fireEvent.click(button(W.change("Cleaning")))
    fireEvent.change(within(sheet()).getByLabelText(W.name), {
      target: { value: "Tidying" },
    })
    fireEvent.click(within(sheet()).getByRole("button", { name: W.done }))
    // Another tab: its own read of the page's storage, kept behind this one's.
    vi.resetModules()
    const other = await import("@/lib/clock/records")
    expect(
      other.keepClockRecord(version("tab", renamed("home", "eat", "Meals"), 0))
    ).toBe("kept")
    fireEvent.click(button(W.save))
    expect(screen.getByText(W.moved)).toBeTruthy()
    expect(M.clockRecords().map((r) => r.id)).toEqual(["tab"])
    expect(button(W.row("Meals", false))).toBeTruthy()
    // Saved again over what is kept now, the rename holds beside Meals.
    fireEvent.click(button(W.save))
    const modes = fold(M.clockRecords()).modes
    expect(modes.nameOf("home/eat")).toBe("Meals")
    expect(modes.nameOf("home/clean")).toBe("Tidying")
  })
})
