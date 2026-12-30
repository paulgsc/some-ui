/**
 * @vitest-environment jsdom
 *
 * What the Jobs record keeps leaves this phone on home's word, a pick's note
 * and why I let an ask pass alike (LG1, LA19; C3095).
 */
import { afterEach, expect, it, vi } from "vitest"

import { letGoDeleted } from "@/lib/home-link/voice-let-go"

const jobs = vi.hoisted(() => ({
  letGoDeleted: vi.fn(() => Promise.resolve(true)),
}))
vi.mock("@/lib/jobs", async (actual) => ({
  ...(await actual<object>()),
  phoneJobs: (): unknown => jobs,
}))

afterEach(() => {
  vi.clearAllMocks()
})

it.each(["jobs", "jobs-answer"] as const)(
  "lets go of a %s note home deleted for good",
  async (of) => {
    expect(await letGoDeleted(of, ["n1"], null)).toBe(true)
    expect(jobs.letGoDeleted).toHaveBeenCalledExactlyOnceWith(new Set(["n1"]))
  }
)
