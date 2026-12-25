import { beforeEach, describe, expect, it, vi } from "vitest"

beforeEach(() => {
  vi.resetModules()
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
})

describe("reportNotKept (#2122)", () => {
  it("logs and tells each refusal of what a tap asked for", async () => {
    const { onNotKept, reportNotKept } = await import("@intent-kit/not-kept")
    const { addFailureSink } = await import("@intent-kit/foreign")
    const told = vi.fn()
    const logged = vi.fn()
    const stops = [onNotKept(told), addFailureSink(logged)]
    reportNotKept("choice")
    reportNotKept("choice")
    expect(told.mock.calls).toEqual([
      ["choice", "refused"],
      ["choice", "refused"],
    ])
    expect(logged).toHaveBeenCalledTimes(2)
    for (const stop of stops) stop()
    reportNotKept("choice")
    expect(told).toHaveBeenCalledTimes(2)
  })

  it("logs and tells once what is noted by itself, so a full phone neither nags nor fills the log", async () => {
    const { onNotKept, reportNotKept } = await import("@intent-kit/not-kept")
    const { addFailureSink } = await import("@intent-kit/foreign")
    const told = vi.fn()
    const logged = vi.fn()
    onNotKept(told)
    addFailureSink(logged)
    reportNotKept("readAloud")
    reportNotKept("readAloud")
    reportNotKept("usage")
    expect(told.mock.calls).toEqual([
      ["readAloud", "refused"],
      ["usage", "refused"],
    ])
    expect(logged).toHaveBeenCalledTimes(2)
  })

  it("says what wasn't kept since the app opened, each once", async () => {
    const { notKeptSoFar, reportNotKept } = await import("@intent-kit/not-kept")
    expect(notKeptSoFar()).toEqual([])
    reportNotKept("choice")
    reportNotKept("choice")
    reportNotKept("usage")
    expect(notKeptSoFar()).toEqual(["choice", "usage"])
  })

  it("holds what was told before the shell listened, for the first that does", async () => {
    const { onNotKept, reportNotKept } = await import("@intent-kit/not-kept")
    reportNotKept("usage")
    reportNotKept("usage")
    const first = vi.fn()
    const second = vi.fn()
    onNotKept(first)
    onNotKept(second)
    expect(first.mock.calls).toEqual([["usage", "refused"]])
    expect(second).not.toHaveBeenCalled()
  })

  it("logs and tells why it wasn't kept", async () => {
    const { onNotKept, reportNotKept } = await import("@intent-kit/not-kept")
    const { addFailureSink } = await import("@intent-kit/foreign")
    const told = vi.fn()
    const causes: Array<unknown> = []
    onNotKept(told)
    addFailureSink(({ error }) => causes.push(error.cause))
    reportNotKept("choice")
    reportNotKept("take:soundbites", "full")
    reportNotKept("take:soundbites", "failed")
    expect(told.mock.calls).toEqual([
      ["choice", "refused"],
      ["take:soundbites", "full"],
      ["take:soundbites", "failed"],
    ])
    expect(causes.map(String)).toEqual([
      "Error: storage refused the write",
      "Error: there was no room for it",
      "Error: it failed before it could be kept",
    ])
  })
})
