/** What a Jobs screen reads beside the queue, part by part (HERD9, #4572). */
import type { HomeCall } from "@some-ui/core-utils"
import { expect, it, vi } from "vitest"

import type { BesideParts } from "@/lib/home-link/beside"
import "@/lib/home-link/jobs-reads"

/** The parts of each read, as it was made: the picks', then the rest. */
const made = vi.hoisted((): Array<() => BesideParts> => [])
vi.mock("@/lib/home-link/beside", () => ({
  createBeside: (parts: () => BesideParts): object => {
    made.push(parts)
    return {}
  },
}))
vi.mock("@/lib/jobs", () => ({
  phoneJobs: (): unknown => ({
    keeping: {
      state: () => ({
        home: { recordRead: true },
        digests: [],
        briefs: { files: [], after: null },
        log: [],
      }),
    },
  }),
}))
vi.mock("@/lib/interview-week", () => ({
  phoneInterviews: (): unknown => ({ held: () => ({ weeks: [] }) }),
}))

/** The routes a read asks first, one for each part, of a home that forgot the phone. */
async function firstAsks(
  parts: () => BesideParts
): Promise<ReadonlyArray<string>> {
  const paths: Array<string> = []
  const send: HomeCall = (_, path) => {
    paths.push(path.split("?")[0] ?? path)
    return Promise.resolve({ status: 401, body: "{}" })
  }
  for (const part of parts()) await part(send)
  return paths
}

it("reads the runs first, then the briefs, the interview weeks and home's whole record", async () => {
  const asks = await Promise.all(made.map(firstAsks))
  expect(asks).toEqual([
    ["/jobs/runs"],
    ["/jobs/briefs", "/interview-weeks", "/jobs"],
  ])
})
