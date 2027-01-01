import type { PagePosting } from "@job-desk/boards"
import type { Is, Place, Sameness, Where } from "@job-desk/same-job"
import { sameJob, sameness } from "@job-desk/same-job"
import { describe, expect, it } from "vitest"

const WANTED = {
  company: "Quill Harbor, Inc.",
  title: "Platform Engineer",
  location: "Oakland, CA",
}
const POSTING: PagePosting = {
  source: "page",
  title: "Platform Engineer",
  company: "Quill Harbor LLC",
  description: "",
  places: ["Oakland, California, United States"],
  where: null,
  remote: false,
  jobType: null,
  pay: null,
  postedAt: null,
  postedOn: null,
  postedSince: null,
  applyUrl: "https://remote.example/1",
}

const IS: ReadonlyArray<Is> = ["same", "other", "unknown"]

describe("the same job (SJ1)", () => {
  it("goes by its title and company, and by its place only when that is another", () => {
    const places: ReadonlyArray<Place> = ["same", "other", "unsure"]
    const mixes = IS.flatMap((title) =>
      IS.flatMap((company) =>
        places.map((place): Sameness => ({ title, company, place }))
      )
    )
    expect(mixes).toHaveLength(27)
    for (const mix of mixes) {
      const is = [mix.title, mix.company, mix.place].includes("other")
        ? "other"
        : mix.title === "same" && mix.company === "same"
          ? "same"
          : "unknown"
      expect([mix, sameJob(mix)]).toEqual([mix, is])
    }
  })

  it("is asked of no post that names no job of its own", () => {
    expect(
      sameness(WANTED, {
        source: "hackerNews",
        title: null,
        company: null,
        places: null,
        remote: null,
        jobType: null,
        pay: null,
        applyUrl: null,
        description: "Quill Harbor | Platform Engineer | Oakland, CA",
        postedAt: "2026-12-22T20:00:00.000Z",
        postedOn: "2026-12-22",
      })
    ).toBeNull()
  })
})

describe("its title", () => {
  const is = (title: string, said: string): Is | undefined =>
    sameness({ ...WANTED, title }, { ...POSTING, title: said })?.title
  it.each([
    "platform  engineer",
    "Remote: Platform Engineer",
    "Hybrid - Platform Engineer",
    "Platform Engineer - Remote",
    "Platform Engineer, Remote US",
    "Platform Engineer (Remote)",
    "Platform Engineer (Remote - US)",
    "Platform Engineer (Fully remote)",
    "Platform Engineer [Hybrid]",
  ])("%s is the same", (title) => {
    expect(is(title, "Platform Engineer")).toBe("same")
    expect(is("Platform Engineer", title)).toBe("same")
  })
  it.each([
    ["Platform Engineer (Remote Sensing)", "Platform Engineer"],
    ["Engineer (Hybrid Cloud)", "Engineer"],
    ["Engineer [Remote Platform Team]", "Engineer [Hybrid Databases Team]"],
    ["Remote Patient Monitoring Nurse", "Patient Monitoring Nurse"],
    ["Remote Support Engineer", "Support Engineer"],
    ["Hybrid Cloud Engineer", "Cloud Engineer"],
    ["On-Site Manager", "Manager"],
    ["Platform Engineer (Data)", "Platform Engineer"],
    ["Senior Platform Engineer", "Platform Engineer"],
    ["Platform Engineer II", "Platform Engineer"],
    ["C++ Developer", "C# Developer"],
    ["Remote", "Hybrid"],
  ])("%s isn't told to be %s", (mine, theirs) => {
    expect(is(mine, theirs)).not.toBe("same")
    expect(is(theirs, mine)).not.toBe("same")
  })
  it("is known to differ by its level, and not by a word for how it is worked", () => {
    expect(is("Senior Platform Engineer", "Platform Engineer")).toBe("other")
    expect(is("Remote Platform Engineer", "Platform Engineer")).toBe("unknown")
  })
})

describe("its company", () => {
  it.each([
    ["Quill Harbor", "QUILL HARBOR, INC.", "same"],
    ["Quill Harbor", "Quill Harbor Health", "unknown"],
    ["Quill Harbor", "Tern Works", "other"],
    ["Quill", "Quilliam", "other"],
  ])("%s and %s: %s", (company, said, is) => {
    expect(
      sameness({ ...WANTED, company }, { ...POSTING, company: said })?.company
    ).toBe(is)
  })
})

describe("its place", () => {
  const OAKLAND = { is: "city", city: "oakland", state: "california" } as const
  const page = (location: string, where: Where | null): Place | undefined =>
    sameness({ ...WANTED, location }, { ...POSTING, where })?.place
  const board = (
    location: string,
    places: ReadonlyArray<string>,
    remote = false
  ): Place | undefined =>
    sameness(
      { ...WANTED, location },
      {
        ...POSTING,
        source: "ashby",
        postedAt: "2026-12-22T20:00:00.000Z",
        postedOn: "2026-12-22",
        places,
        remote,
      }
    )?.place

  it.each([
    "Oakland, CA",
    "Oakland, California",
    "Oakland, CA 94601",
    "Hybrid work in Oakland, CA 94601",
    "Hybrid remote in Oakland, CA",
  ])("is the city a page or a board names, and no other: %s", (location) => {
    expect(page(location, OAKLAND)).toBe("same")
    expect(page(location, { ...OAKLAND, city: "berkeley" })).toBe("unsure")
    expect(page(location, { ...OAKLAND, state: "new jersey" })).toBe("other")
    expect(page(location, { is: "remote-here" })).toBe("unsure")
    expect(page(location, null)).toBe("unsure")
    for (const said of [
      "Oakland, CA",
      "Oakland, California, United States",
      "Oakland, CA 94601",
    ]) {
      expect(board(location, [said])).toBe("same")
      expect(board(location, [said], true)).toBe("unsure")
      expect(board(location, [said, "Germany"])).toBe("unsure")
      expect(board(location, [said, said])).toBe("unsure")
    }
  })

  it.each(["Remote", "Remote in United States", "remote in the US"])(
    "is remote from anywhere in this country: %s",
    (location) => {
      expect(page(location, { is: "remote-here" })).toBe("same")
      expect(page(location, OAKLAND)).toBe("unsure")
      expect(page(location, null)).toBe("unsure")
      for (const said of [
        "Remote - US",
        "United States",
        "Remote",
        "Perth, WA",
      ])
        expect(board(location, [said], true)).toBe("unsure")
    }
  )

  it.each([
    "Not stated",
    "United States",
    "California",
    "Oakland",
    "Remote in Canada",
    "Remote in Austin, TX",
    "Toronto, ON",
  ])("is never sure when the email isn't: %s", (location) => {
    for (const where of [OAKLAND, { is: "remote-here" }, null] as const)
      expect(page(location, where)).toBe("unsure")
    expect(board(location, [location])).toBe("unsure")
  })

  // Each was once refused, or taken for the place wanted.
  it.each([
    ["San Francisco, CA", ["San Francisco, New York"]],
    ["Boston, MA", ["Boston, New York"]],
    ["Boston, MA", ["US, CA"]],
    ["Boston, MA", ["Anywhere except Austin, TX"]],
    ["San Francisco, CA", ["San Francisco - New York, NY"]],
    ["Oakland, CA", ["Denver, CO"]],
    ["Oakland, CA", ["Oakland, CA - Hybrid, Canada only"]],
    ["Oakland, CA", ["Oakland, CA, Canada"]],
    ["Oakland, CA", ["Berkeley or Oakland, CA"]],
    ["Oakland, CA", []],
  ])(
    "is unsure of a board's line that may say more: %s, %j",
    (wanted, said) => {
      expect(board(wanted, said)).toBe("unsure")
    }
  )
})
