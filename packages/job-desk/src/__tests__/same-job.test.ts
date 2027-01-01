import type { PagePosting } from "@job-desk/boards"
import type { Is, Place, Sameness } from "@job-desk/same-job"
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
  isInWords: false,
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
  const is = (
    location: string,
    places: ReadonlyArray<string>,
    more: Partial<PagePosting> = {}
  ): Place | undefined =>
    sameness({ ...WANTED, location }, { ...POSTING, places, ...more })?.place

  it.each([
    ["Oakland, CA", ["Oakland, California"]],
    ["Oakland, CA 94601", ["San Francisco, CA", "Oakland, CA, United States"]],
    ["Hybrid work in Oakland, CA 94601", ["Oakland, CA"]],
    ["Hybrid remote in Oakland, CA", ["Oakland, CA"]],
    ["Hybrid - Oakland, CA", ["Oakland, CA (Hybrid)"]],
    ["Oakland, NJ", ["Oakland, N.J."]],
    ["Portland, OR", ["Portland, Oregon, USA"]],
    ["Oakland, CA", ["Oakland, CA", "United States"]],
    ["United States", ["USA"]],
  ])("%s is surely in %j", (location, places) => {
    expect(is(location, places)).toBe("same")
  })

  it.each([
    ["Oakland, CA", ["Oakland, NJ"]],
    ["Oakland, CA", ["Oakland, NJ", "Austin, TX"]],
  ])("%s is plainly not in %j", (location, places) => {
    expect(is(location, places)).toBe("other")
    // Words may leave a place out, and a remote job may be worked from there.
    expect(is(location, places, { isInWords: true })).toBe("unsure")
    expect(is(location, places, { remote: true })).toBe("unsure")
  })

  it.each([
    ["Oakland, CA", ["Berkeley, CA"]],
    ["Oakland, CA", ["Oakland, NJ", "Germany"]],
    ["Oakland, CA", ["Oakland, CA", "Germany"]],
    ["Oakland, CA", ["Oakland, CA, Canada"]],
    ["Oakland, CA", ["Oakland, CA, United States, EMEA"]],
    ["Oakland, CA", ["Berkeley or Oakland, CA"]],
    ["Oakland, CA", ["Location: Oakland, CA"]],
    ["Oakland, CA", ["Oakland"]],
    ["Oakland, CA", ["California"]],
    ["Oakland, CA", ["United States"]],
    ["Oakland, CA", ["US, CA, Oakland"]],
    ["Oakland, CA", ["NYC"]],
    ["Oakland, CA", []],
    ["Saint Louis, MO", ["St. Louis, MO"]],
    ["Milan, MI", ["Milano, MI"]],
    ["Cambridge", ["Cambridge, MA"]],
    ["Not stated", ["Oakland, CA"]],
    ["California", ["California"]],
    ["United States", ["Oakland, CA"]],
  ])("%s may or may not be in %j", (location, places) => {
    expect(is(location, places)).toBe("unsure")
  })

  it.each([["Remote"], ["Remote in United States"], ["Remote in Austin, TX"]])(
    "%s is surely open to me only where all it says is this country",
    (location) => {
      const at = (...places: ReadonlyArray<string>): Place | undefined =>
        is(location, places, { remote: true })
      for (const home of ["USA", "U.S.", "Remote - US", "Remote, US"])
        expect([home, at(home)]).toEqual([home, "same"])
      // Each was once taken for home, or could be.
      for (const places of [
        ["Germany"],
        ["Remote - Germany"],
        ["United States", "Germany"],
        ["San Francisco, CA", "Remote - Germany"],
        ["Anywhere", "Europe only"],
        ["Anywhere"],
        ["Remote"],
        ["Perth, WA"],
        ["Milano, MI"],
        ["San Francisco, Cordoba"],
        ["Salem, TN, IND"],
        ["Toronto, CA"],
        ["🇩🇪"],
        ["Any shape nobody thought of"],
        [],
      ])
        expect([places, at(...places)]).toEqual([places, "unsure"])
      expect(is(location, ["United States"])).toBe("unsure")
      expect(is(location, ["US"], { remote: true, isInWords: true })).toBe(
        "unsure"
      )
    }
  )

  it("is unsure past the most places it reads", () => {
    const many = Array.from({ length: 101 }, () => "Oakland, CA")
    expect(is("Oakland, CA", many.slice(1))).toBe("same")
    expect(is("Oakland, CA", many)).toBe("unsure")
  })
})
