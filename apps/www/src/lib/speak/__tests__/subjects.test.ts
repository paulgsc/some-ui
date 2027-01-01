/**
 * @vitest-environment jsdom
 *
 * What a note said from the phone's menu is about (#4724): every page
 * the phone shows has a subject, each is a `ref` home takes, and Takes says
 * it in words, where an old soundbite's ref is none.
 */
import { routesByPath } from "@/test-support/route-tree"
import { beforeAll, describe, expect, it, vi } from "vitest"

import type * as BuildProfileModule from "@/lib/build-profile"

vi.mock(
  "@/lib/build-profile",
  async (importOriginal): Promise<typeof BuildProfileModule> => ({
    ...(await importOriginal<typeof BuildProfileModule>()),
    hasAudience: (audience) => audience === "apk",
  })
)

const { isOnMobileSurface } = await import("@/lib/app-surface")
const {
  isOnPage,
  NOT_TODAY,
  staysHome,
  subjectAt,
  subjectSaid,
  SUBJECTS,
  talkedOver,
} = await import("@/lib/speak/subjects")

let routes: ReadonlyArray<readonly [path: string, id: string]>

beforeAll(async () => {
  routes = [...(await routesByPath())]
}, 60_000)

/** Home's rule on a `ref` (paulgsc/server `voice_repo::is_name`). */
const HOME_TAKES = /^[\w.:-]{1,200}$/

describe("what a note is about", () => {
  it("is known on every page the phone shows, as home takes it", () => {
    const shown = routes.filter(
      ([path]) => isOnMobileSurface(path) && path !== "/auth"
    )
    expect(shown.length).toBeGreaterThan(50)
    for (const [path, id] of shown) {
      const params = Object.fromEntries(
        [...path.matchAll(/\$(\w+)/g)].map(([, name]) => [name, "x-1"])
      )
      const ref = subjectAt(id, params)
      expect(ref, path).toMatch(HOME_TAKES)
      expect(ref, path).not.toMatch(/::|:$|^:|\$/)
      expect(subjectSaid(ref ?? ""), path).not.toBeNull()
    }
  })

  it("names what the address names, and what is open on it", () => {
    const brief = "/_dashboard/_apk/jobs/brief/$outcomeId"
    expect(subjectAt(brief, { outcomeId: "mail-1" })).toBe("jobs:brief:mail-1")
    expect(
      subjectAt("/_dashboard/_apk/quickfire", {}, "card:2027-w02-react:q1")
    ).toBe("practice:quickfire:card:2027-w02-react:q1")
  })

  it("keeps to what home takes, whatever the address holds", () => {
    const brief = "/_dashboard/_apk/jobs/brief/$outcomeId"
    expect(subjectAt(brief, { outcomeId: "a b/c:é" })).toBe("jobs:brief:a-b-c-")
    expect(subjectAt(brief, {})).toBe("jobs:brief:-")
    expect(subjectAt(brief, { outcomeId: "x".repeat(300) })).toMatch(HOME_TAKES)
    expect(subjectAt("/_dashboard/_lan/lessons", {})).toBeNull()
  })

  it("is said in words: the closest screen's, or the wing's own", () => {
    expect(subjectSaid("jobs:brief:mail-1")).toBe("Jobs, a request")
    expect(subjectSaid("jobs")).toBe("Jobs")
    expect(subjectSaid(NOT_TODAY)).toBe("Practice, not today")
    expect(subjectSaid("studio:takes:scene")).toBe("Studio, Takes")
    expect(subjectSaid("practice:quickfire:card:2027-w02-react:q1")).toBe(
      "Practice, Quickfire"
    )
    // A screen a later build names and this one doesn't.
    expect(subjectSaid("jobs:someday:1")).toBe("Jobs")
  })

  it.each(["self", "clock", "start", "settings"])(
    "starts with %s where a note was talked on over it, and is said as what it is about (C3206)",
    (wing) => {
      const ref = talkedOver("jobs:brief:mail-1", `${wing}:data`)
      expect(ref).toBe(`${wing}:over:jobs:brief:mail-1`)
      expect(ref).toMatch(HOME_TAKES)
      expect(subjectSaid(ref)).toBe("Jobs, a request")
      expect(staysHome(ref)).toBe(true)
      expect(talkedOver(`${wing}:data`, "self")).toBe(`${wing}:data`)
      expect(talkedOver(`jobs:${"x".repeat(195)}`, wing)).toHaveLength(200)
    }
  )

  it("stays home by none of the other wings", () => {
    for (const { ref } of Object.values(SUBJECTS))
      expect(staysHome(ref), ref).toBe(
        /^(?:self|clock|start|settings)(?::|$)/.test(ref)
      )
  })

  it("is on its page, and on no other's", () => {
    const on = (ref: string, page: string): void =>
      expect(isOnPage(ref, page), `${ref} on ${page}`).toBe(true)
    const off = (ref: string, page: string): void =>
      expect(isOnPage(ref, page), `${ref} on ${page}`).toBe(false)
    on("jobs", "jobs")
    on("jobs:brief:mail-1", "jobs:brief:mail-1")
    on("practice:quickfire:card:w02:q1", "practice:quickfire")
    on(NOT_TODAY, "practice")
    off("jobs:brief:mail-1", "jobs")
    off("jobs:brief:mail-10", "jobs:brief:mail-1")
    off("jobs", "jobs:brief:mail-1")
    off("direct", "jobs")
    // Talked on over Self, it is still on the page it was begun on alone.
    on("self:over:jobs:brief:mail-1", "jobs:brief:mail-1")
    off("self:over:jobs", "self")
  })

  it("is none for how an old soundbite came to be recorded", () => {
    for (const source of ["direct", "sessions", "reminder", "capture", "wrap"])
      expect(subjectSaid(source), source).toBeNull()
  })

  it("starts with a wing in every row, so old and new are told apart", () => {
    for (const { ref } of Object.values(SUBJECTS))
      expect(subjectSaid(ref), ref).not.toBeNull()
  })
})
