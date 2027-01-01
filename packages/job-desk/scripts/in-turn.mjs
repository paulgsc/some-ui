// Runs one worker for each of `jobs`, one after another, so that a job that
// hangs or runs out of memory ends alone and the rest still run.
import { Worker } from "node:worker_threads"

/** What one worker may hold, in MB: a page is cut at 3, and a board's answer at 30. */
const MAX_HEAP_MB = 768

/**
 * `module`, a worker's file, is given `job` and what `carry` holds so far as
 * its `workerData`, and posts `{ carry: [key, value] }` as it learns something
 * the next should know, and `{ done }` once. `onDone` is told each job's `done`
 * as it comes, or `failed(job, why)` for one that took over `ms` or broke.
 */
export async function inTurn(module, jobs, { ms, carry, failed, onDone }) {
  for (const job of jobs) {
    const done = await new Promise((resolve) => {
      const worker = new Worker(module, {
        workerData: { job, carry },
        resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB },
      })
      const end = (value) => {
        clearTimeout(timer)
        void worker.terminate()
        resolve(value)
      }
      const timer = setTimeout(
        () => end(failed(job, `it took over ${ms / 1000} seconds`)),
        ms
      )
      worker.on("message", (said) => {
        if (said.carry) carry.set(...said.carry)
        else end(said.done)
      })
      worker.on("error", (error) =>
        end(failed(job, `it broke: ${error.message}`))
      )
      worker.on("exit", () => end(failed(job, "it ended early")))
    })
    onDone(done)
  }
}
