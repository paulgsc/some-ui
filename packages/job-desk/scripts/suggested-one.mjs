// One suggestion's work, in a worker of its own (`./suggested.mjs`).
import { parentPort, workerData } from "node:worker_threads"

import { findSuggested } from "@some-ui/job-desk/routine"

import { fetchUpTo } from "./fetch-up-to.mjs"

const MB = 1_000_000
/** No link is begun after this, so what was read is told before the worker is ended. */
const MS_TO_BEGIN = 120_000
const began = Date.now()
const { job, carry } = workerData

/** Tells the next worker of each site that refused, as it does. */
class Refused extends Map {
  set(site, status) {
    parentPort.postMessage({ carry: [site, status] })
    return super.set(site, status)
  }
}
const refused = new Refused()
for (const [site, status] of carry)
  Map.prototype.set.call(refused, site, status)

const done = await findSuggested(job, {
  // A board's answer is JSON, no use in part; a page's facts are near its top.
  get: (url) =>
    fetchUpTo(url, { redirect: "follow", max: 30 * MB, isWhole: true }),
  getPage: (url) => fetchUpTo(url, { redirect: "manual", max: 3 * MB }),
  now: new Date(),
  isLate: () => Date.now() - began > MS_TO_BEGIN,
  refused,
})
parentPort.postMessage({ done })
