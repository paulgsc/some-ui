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

  /** Taps the way out the wait offers now. */
  const wayOut = (acts: ReturnType<typeof createCollectionActs>): void => {
    const now = acts.getSnapshot()
    if (now.kind !== "running") throw new Error("not running")
    now.waiting.letGo?.()
  }

  it("stops a run after the item in hand, and says what it did and left", async () => {
    const acts = createCollectionActs()
    const waits = [deferred(), deferred(), deferred()]
    const asked: Array<string> = []
    acts.run(ACT, ["a", "b", "c"], async (ids, goesOn) => {
      let changed = 0
      for (const [i, id] of ids.entries()) {
        if (!goesOn()) break
        asked.push(id)
        changed += await waits[i]!.promise
      }
      return changed
    })
    waits[0]!.resolve(1)
    await vi.waitFor(() => expect(asked).toEqual(["a", "b"]))
    wayOut(acts)
    expect(acts.getSnapshot()).toMatchObject({
      stopping: true,
      waiting: { said: COLLECTION_WORDS.stopping },
    })
    waits[1]!.resolve(1)
    await vi.waitFor(() =>
      expect(acts.getSnapshot()).toMatchObject({
        kind: "ended",
        went: "done",
        said: COLLECTION_WORDS.stopped("Sent 2 home", 1),
      })
    )
    expect(asked).toEqual(["a", "b"])
  })

  it("says nothing was left when the item in hand was the last", async () => {
    const acts = createCollectionActs()
    const wait = deferred()
    acts.run(ACT, ["a"], () => wait.promise)
    wayOut(acts)
    wait.resolve(1)
    await vi.waitFor(() =>
      expect(acts.getSnapshot()).toMatchObject({ said: "Sent 1 home" })
    )
  })

  it("puts the last wait away on a second tap, and still says what was done", async () => {
    const acts = createCollectionActs()
    const wait = deferred()
    acts.run(ACT, ["a", "b"], () => wait.promise)
    wayOut(acts)
    wayOut(acts)
    expect(acts.getSnapshot()).toEqual({ kind: "idle" })
    wait.resolve(1)
    await vi.waitFor(() =>
      expect(acts.getSnapshot()).toMatchObject({
        said: COLLECTION_WORDS.stopped("Sent 1 home", 1),
      })
    )
  })

  it("says nothing of a run put away once another started", async () => {
    const acts = createCollectionActs()
    const [first, second] = [deferred(), deferred()]
    acts.run(ACT, ["a"], () => first.promise)
    wayOut(acts)
    wayOut(acts)
    expect(acts.run(ACT, ["b"], () => second.promise)).toBe(true)
    first.resolve(1)
    await first.promise
    await Promise.resolve()
    expect(acts.getSnapshot().kind).toBe("running")
  })

  it("says a stopped run that changed none left them as before", async () => {
    const acts = createCollectionActs()
    const wait = deferred()
    acts.run(ACT, ["a", "b"], () => wait.promise)
    wayOut(acts)
    wait.resolve(0)
    await vi.waitFor(() =>
      expect(acts.getSnapshot()).toMatchObject({
        went: "done",
        said: COLLECTION_WORDS.stopped(null, 2),
      })
    )
  })

  it("runs a host's run that answers at once", async () => {
    const acts = createCollectionActs()
    acts.run(ACT, ["a", "b", "c"], (ids) => ids.length)
    await Promise.resolve()
    await Promise.resolve()
    expect(acts.getSnapshot()).toMatchObject({ said: "Sent 3 home" })
  })
})
