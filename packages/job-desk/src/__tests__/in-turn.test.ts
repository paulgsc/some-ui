import { describe, expect, it } from "vitest"

/** The runner `scripts/suggested.mjs` uses, by its address: a script is in no project. */
const SCRIPT = new URL("../../scripts/in-turn.mjs", import.meta.url).pathname
type InTurn = (
  module: URL,
  jobs: ReadonlyArray<string>,
  how: {
    ms: number
    carry: Map<string, unknown>
    failed: (job: string, why: string) => unknown
    onDone: (done: unknown) => void
  }
) => Promise<void>

/** A worker that does what its job's name says. */
const WORKER = new URL(
  `data:text/javascript,${encodeURIComponent(`
    import { parentPort, workerData } from "node:worker_threads"
    const { job, carry } = workerData
    if (job === "hang") for (;;);
    if (job === "dots") /(\\.+)+$/.test(".".repeat(60) + "a")
    if (job === "throw") throw new Error("oh")
    if (job === "memory") { const a = []; for (;;) a.push(new Array(1e5).fill(0.5)) }
    if (job === "quit") process.exit(0)
    parentPort.postMessage({ carry: [job, 1] })
    parentPort.postMessage({ done: [job, ...carry.keys()] })
  `)}`
)

describe("each suggestion's work, in turn", () => {
  it("ends what hangs or breaks alone, and hands on what was learnt", async () => {
    const said: Array<unknown> = []
    const { inTurn }: { inTurn: InTurn } = await import(SCRIPT)
    const jobs = ["a", "hang", "dots", "throw", "quit", "memory", "b"]
    await inTurn(WORKER, jobs, {
      ms: 1500,
      carry: new Map(),
      failed: (job, why) => `${job}: ${why}`,
      onDone: (done) => said.push(done),
    })
    expect(said).toEqual([
      ["a"],
      "hang: it took over 1.5 seconds",
      "dots: it took over 1.5 seconds",
      "throw: it broke: oh",
      "quit: it ended early",
      expect.stringContaining("memory: "),
      ["b", "a"],
    ])
  }, 30_000)
})
