import { createListeners } from "@core-utils/lib/listeners"
import { describe, expect, it, vi } from "vitest"

describe("createListeners", () => {
  it("tells each listener until it unsubscribes", () => {
    const listeners = createListeners()
    const heard = vi.fn()
    const stop = listeners.add(heard)
    listeners.notify()
    stop()
    listeners.notify()
    expect(heard).toHaveBeenCalledTimes(1)
    expect(listeners.size()).toBe(0)
  })

  it("tells the rest when one throws, then throws the first error", () => {
    const listeners = createListeners()
    const first = new Error("first")
    const after = vi.fn()
    listeners.add(() => {
      throw first
    })
    listeners.add(() => {
      throw new Error("second")
    })
    listeners.add(after)
    expect(() => listeners.notify()).toThrow(first)
    expect(after).toHaveBeenCalledTimes(1)
  })

  it("reads the set once: one added while telling waits for the next change", () => {
    const listeners = createListeners()
    const late = vi.fn()
    listeners.add(() => {
      listeners.add(late)
    })
    listeners.notify()
    expect(late).not.toHaveBeenCalled()
    listeners.notify()
    expect(late).toHaveBeenCalledTimes(1)
  })

  it("keeps one of a function added twice, and clear stops them all", () => {
    const listeners = createListeners()
    const heard = vi.fn()
    listeners.add(heard)
    listeners.add(heard)
    listeners.notify()
    expect(heard).toHaveBeenCalledTimes(1)
    listeners.clear()
    listeners.notify()
    expect(heard).toHaveBeenCalledTimes(1)
  })
})
