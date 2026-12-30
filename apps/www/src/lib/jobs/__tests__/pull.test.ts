/**
 * @vitest-environment jsdom
 *
 * JP1, a pull on a Jobs screen (PULL2, #2459).
 *
 * - Claim: its check reads this morning's picks and home's runs, and the
 *   rest home has for Jobs, beside the queue (`lib/home-link/jobs-reads`),
 *   never by waiting on a lane's run.
 * - Family: every drain order, every pace on the drain's side, a pull
 *   joining a run under way: none of them reach the check, which holds no
 *   lane's run.
 * - Proof: here, that the check is answered by those reads alone;
 *   `lib/home-link/__tests__/beside.test.ts` (HERD9) for the reads beside
 *   full lanes; and LA15's falsifier (docs/learner-data-authority.md).
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { HomeNoAnswerError } from "@/lib/device-backend/native-http/no-answer"
import type { Run } from "@/lib/home-link/model"
import { UNPAIRED } from "@/lib/home-link/model"
import { PULL_HOME } from "@/lib/home-link/words"
import type { JobsRecordPort } from "@/lib/jobs/home"
import type { JobsState } from "@/lib/jobs/model"
import { PULL_CHECKS, PULL_CHECKS_REST } from "@/lib/jobs/words"
import { PULL_WORDS } from "@/lib/pull-refresh/words"

import { digest, run } from "./fixture"

const { fetched, link } = vi.hoisted(() => ({
  fetched: vi.fn<JobsRecordPort["fetched"]>(),
  link: {
    isPaired: true,
    keep: vi.fn<
      (run: (send: HomeCall) => Promise<unknown>) => Promise<Run<unknown>>
    >(),
  },
}))

vi.mock("@/lib/home-link/index", async () => {
  const { INITIAL } = await import("@/lib/home-link/model")
  return {
    homeLink: (): unknown => ({
      keep: link.keep,
      getSnapshot: () => INITIAL,
      subscribe: () => (): void => undefined,
    }),
    pairing: (): unknown =>
      link.isPaired ? { kind: "paired", id: "p1" } : UNPAIRED,
    LINK_CLOCK: { now: (): number => Date.now() },
  }
})
vi.mock("@/lib/jobs", async () => {
  const { EMPTY } = await import("@/lib/jobs/model")
  return {
    phoneJobs: (): {
      readonly keeping: Pick<
        JobsRecordPort,
        "state" | "fetched" | "briefsFetched"
      >
    } => ({
      keeping: {
        state: (): JobsState => EMPTY,
        fetched,
        briefsFetched: () => undefined,
      },
    }),
  }
})
vi.mock("@/lib/interview-week", () => ({
  phoneInterviews: (): unknown => ({ held: () => ({ weeks: [], unread: [] }) }),
}))
const TODAY = digest("2026-11-21")
const RUN = run("2026-11-21T15:52:00.000Z")

/** Home as it answers what a pull on Jobs reads. */
const BODIES: Readonly<Record<string, unknown>> = {
  "/jobs/runs": { runs: [{ name: "r1", run: RUN }] },
  "/jobs/digests": { digests: [{ day: TODAY.day, digest: TODAY }] },
  "/jobs/briefs": { briefs: [] },
  "/interview-weeks": { weeks: [] },
}
const home: HomeCall = (_method, path) => {
  const body = BODIES[path.split("?")[0]]
  return Promise.resolve<HomeAnswer>(
    body === undefined
      ? { status: 500, body: "" }
      : { status: 200, body: JSON.stringify(body) }
  )
}

beforeEach(() => {
  vi.resetModules()
  link.isPaired = true
  link.keep.mockImplementation(async (read) => ({
    kind: "done",
    value: await read(home),
  }))
})
afterEach(() => {
  vi.clearAllMocks()
})

const opened = async (): Promise<{
  pull: () => Promise<ReadonlyArray<string>>
  drop: () => void
}> => {
  const { watchJobsScreen } = await import("@/lib/jobs/pull")
  const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
  return { drop: watchJobsScreen(), pull: screenRefreshers.checkAll }
}

describe("a pull on a Jobs screen", () => {
  it("reads this morning's picks and the rest itself, one request each, not by waiting on a lane's run (JP1)", async () => {
    const { pull, drop } = await opened()
    // The read the screen made as it opened is out: the pull joins it.
    expect(await pull()).toEqual([])
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(fetched).toHaveBeenCalledWith([TODAY], [RUN])
    expect(link.keep).toHaveBeenCalledTimes(4)
    drop()
  })

  it("names what home could not be read of, and nothing unpaired", async () => {
    link.isPaired = false
    const { pull, drop } = await opened()
    link.keep.mockResolvedValue({ kind: "refused", why: "unpaired" })
    expect(await pull()).toEqual([])
    drop()
    link.isPaired = true
    link.keep.mockRejectedValue(
      new HomeNoAnswerError({
        kind: "unreachable",
        retryable: true,
        summary: "Couldn't reach the home server.",
        cause: null,
      })
    )
    const again = await opened()
    expect(await again.pull()).toEqual([PULL_CHECKS, PULL_CHECKS_REST])
    again.drop()
  })

  it("is named after home when the lanes' runs fall short too", () => {
    expect(PULL_WORDS.failed([PULL_HOME.what, PULL_CHECKS])).toBe(
      "Couldn’t check home and this morning’s picks just now"
    )
  })
})
