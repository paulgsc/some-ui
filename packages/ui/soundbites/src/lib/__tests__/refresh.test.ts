/** A pull's check of a screen that reads home (HERD2, `../refresh`). */
import type { ReadKind } from "@soundbites/lib/refresh"
import { refresherOf } from "@soundbites/lib/refresh"
import { describe, expect, it } from "vitest"

type Screen = { seq: number; read: { kind: ReadKind } }

/** A screen whose `readAgain` starts read `seq + 1`, answered when the test says. */
function screen(): {
  readonly view: Parameters<typeof refresherOf>[1]
  readonly answer: (kind: ReadKind) => void
  readonly asked: () => number
} {
  let state: Screen = { seq: 0, read: { kind: "read" } }
  let asked = 0
  const listeners = new Set<() => void>()
  const set = (next: Screen): void => {
    state = next
    for (const listener of listeners) listener()
  }
  return {
    view: {
      getSnapshot: () => state,
      subscribe: (listener): (() => void) => {
        listeners.add(listener)
        return (): void => {
          listeners.delete(listener)
        }
      },
      readAgain: (): void => {
        asked += 1
        set({ seq: state.seq + 1, read: { kind: "reading" } })
      },
    },
    answer: (kind) => set({ ...state, read: { kind } }),
    asked: () => asked,
  }
}

describe("a pull's check of a screen (HERD2)", () => {
  it("asks the read again and resolves once it lands", async () => {
    const page = screen()
    const checked = refresherOf("the page", page.view).checkAgain()
    expect(page.asked()).toBe(1)
    page.answer("read")
    await expect(checked).resolves.toBeUndefined()
  })

  it("rejects when the read brought nothing to show: home away, an answer it could not read (home busy among them), or a home too old", async () => {
    for (const kind of ["away", "unreadable", "older"] as const) {
      const page = screen()
      const checked = refresherOf("the page", page.view).checkAgain()
      page.answer(kind)
      await expect(checked).rejects.toThrow(kind)
    }
  })

  it("resolves when the phone isn't paired: there is no home to check", async () => {
    const page = screen()
    const checked = refresherOf("the page", page.view).checkAgain()
    page.answer("unpaired")
    await expect(checked).resolves.toBeUndefined()
  })

  it("resolves once a newer read replaced it: that one answers for itself", async () => {
    const page = screen()
    const checked = refresherOf("the page", page.view).checkAgain()
    page.view.readAgain()
    await expect(checked).resolves.toBeUndefined()
  })

  it("says what it shows stands only while its latest read is home's answer (HERD5)", () => {
    const page = screen()
    const { stands } = refresherOf("the page", page.view)
    expect(stands?.()).toBe(true)
    for (const kind of [
      "reading",
      "unpaired",
      "older",
      "away",
      "busy",
      "unreadable",
    ] as const) {
      page.answer(kind)
      expect(stands?.()).toBe(false)
    }
  })
})
