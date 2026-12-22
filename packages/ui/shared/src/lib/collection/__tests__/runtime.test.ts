/**
 * The act runtime: one run at a time, said while it waits, one end said, and
 * a run whose wait was let go says nothing when it ends late.
 */
import { describe, expect, it, vi } from "vitest"

import type { ManyAct } from ".."
import { createCollectionActs } from "../runtime"
import { COLLECTION_WORDS } from "../words"

const ACT: ManyAct<string> = {
  does: "sendHome",
  label: "Send again",
  applies: () => true,
  doing: (n) => `Sending ${n} home…`,
  done: (n) => `Sent ${n} home`,
}

const deferred = (): {
  promise: Promise<number>
  resolve: (n: number) => void
  reject: () => void
} => {
  let resolve: (n: number) => void = () => undefined
  let reject: () => void = () => undefined
  const promise = new Promise<number>((yes, no) => {
    resolve = yes
    reject = (): void => no(new Error("no"))
  })
  return { promise, resolve, reject }
}

describe("createCollectionActs", () => {
  it("says the wait, then how many it changed", async () => {
    const acts = createCollectionActs()
    const wait = deferred()
    expect(acts.run(ACT, ["a", "b"], () => wait.promise)).toBe(true)
    const running = acts.getSnapshot()
    expect(running.kind === "running" && running.waiting.said).toBe(
      "Sending 2 home…"
    )
    wait.resolve(2)
    await wait.promise
    await Promise.resolve()
    expect(acts.getSnapshot()).toMatchObject({
      kind: "ended",
      said: "Sent 2 home",
      went: "done",
    })
    acts.dismiss()
    expect(acts.getSnapshot()).toEqual({ kind: "idle" })
  })

  it("refuses a second run while one waits", () => {
    const acts = createCollectionActs()
    acts.run(ACT, ["a"], () => deferred().promise)
    expect(acts.run(ACT, ["b"], () => 1)).toBe(false)
  })

  it("says a run that threw or failed, and reports it", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    const acts = createCollectionActs()
    acts.run(ACT, ["a"], () => {
      throw new Error("no")
    })
    await Promise.resolve()
    expect(acts.getSnapshot()).toMatchObject({
      said: COLLECTION_WORDS.failed("Send again"),
      went: "failed",
    })
    const wait = deferred()
    acts.run(ACT, ["a"], () => wait.promise)
    wait.reject()
    await wait.promise.catch(() => undefined)
    await Promise.resolve()
    expect(acts.getSnapshot()).toMatchObject({ went: "failed" })
    expect(logged).toHaveBeenCalledTimes(2)
    logged.mockRestore()
  })

  it("says nothing of a run whose wait was let go", async () => {
    const acts = createCollectionActs()
    const wait = deferred()
    acts.run(ACT, ["a"], () => wait.promise)
    const running = acts.getSnapshot()
    if (running.kind !== "running") throw new Error("not running")
    running.waiting.letGo?.()
    expect(acts.getSnapshot()).toEqual({ kind: "idle" })
    wait.resolve(1)
    await wait.promise
    await Promise.resolve()
    expect(acts.getSnapshot()).toEqual({ kind: "idle" })
  })

  it("runs a host's run that answers at once", async () => {
    const acts = createCollectionActs()
    acts.run(ACT, ["a", "b", "c"], (ids) => ids.length)
    await Promise.resolve()
    await Promise.resolve()
    expect(acts.getSnapshot()).toMatchObject({ said: "Sent 3 home" })
  })
})
