import {
  PICKED_FILE_MAX_BYTES,
  PickedFileRuntime,
} from "@intent-kit/picked-file"
import { describe, expect, it, vi } from "vitest"

/** A file whose read finishes, or fails, when the test says so. */
function slow(text: string): {
  file: { size: number; text: () => Promise<string> }
  finish: () => void
  fail: () => void
} {
  let finish: () => void = () => undefined
  let fail: () => void = () => undefined
  return {
    file: {
      size: text.length,
      text: (): Promise<string> =>
        new Promise((resolve, reject) => {
          finish = (): void => resolve(text)
          fail = (): void => reject(new Error("provider gone"))
        }),
    },
    finish: () => finish(),
    fail: () => fail(),
  }
}

/** Lets every pending promise settle. */
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

describe("PickedFileRuntime", () => {
  it("lets only the latest pick through, however the reads finish", async () => {
    const runtime = new PickedFileRuntime()
    const first = slow("first")
    const second = slow("second")
    const read = vi.fn()
    runtime.open(first.file, read)
    runtime.open(second.file, read)
    await settle()
    expect(runtime.getSnapshot()).toEqual({ kind: "reading" })
    first.finish()
    await settle()
    expect(read).not.toHaveBeenCalled()
    expect(runtime.getSnapshot()).toEqual({ kind: "reading" })
    second.finish()
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
    expect(read).toHaveBeenCalledWith("second")
    expect(runtime.getSnapshot()).toEqual({ kind: "idle" })
  })

  it("lets a read go on Not now, telling the screen, and its late text changes nothing (WT1)", async () => {
    const runtime = new PickedFileRuntime()
    const file = slow("late")
    const read = vi.fn()
    const told = vi.fn()
    runtime.subscribe(told)
    runtime.open(file.file, read)
    told.mockClear()
    runtime.letGo()
    expect(runtime.getSnapshot()).toEqual({ kind: "idle" })
    expect(told).toHaveBeenCalledOnce()
    file.finish()
    await settle()
    expect(read).not.toHaveBeenCalled()
    expect(runtime.getSnapshot()).toEqual({ kind: "idle" })
    // A failure said stays said: only a read is let go.
    runtime.open(
      { size: PICKED_FILE_MAX_BYTES + 1, text: file.file.text },
      read
    )
    told.mockClear()
    runtime.letGo()
    expect(runtime.getSnapshot().kind).toBe("failed")
    expect(told).not.toHaveBeenCalled()
  })

  it("drops a read the learner walked away from", async () => {
    const runtime = new PickedFileRuntime()
    const file = slow("late")
    const read = vi.fn()
    runtime.open(file.file, read)
    runtime.cancel()
    file.finish()
    await settle()
    expect(read).not.toHaveBeenCalled()
  })

  it("says why a read failed, and refuses a file too large to open", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const runtime = new PickedFileRuntime()
    const file = slow("x")
    runtime.open(file.file, vi.fn())
    file.fail()
    await vi.waitFor(() =>
      expect(runtime.getSnapshot()).toEqual({
        kind: "failed",
        summary: "Couldn't open that file. Try again.",
      })
    )
    const text = vi.fn()
    runtime.open({ size: PICKED_FILE_MAX_BYTES + 1, text }, vi.fn())
    expect(text).not.toHaveBeenCalled()
    expect(runtime.getSnapshot()).toMatchObject({ kind: "failed" })
  })
})
