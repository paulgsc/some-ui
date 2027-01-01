import type { PagePosting } from "@job-desk/boards"
import type { Is, Sameness } from "@job-desk/same-job"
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
  it("is all three the same; one other makes it another, and else it is unknown", () => {
    const mixes = IS.flatMap((title) =>
      IS.flatMap((company) =>
        IS.map((place): Sameness => ({ title, company, place }))
      )
    )
    expect(mixes).toHaveLength(27)
    for (const mix of mixes) {
      const all = Object.values(mix)
      const is = all.every((a) => a === "same")
        ? "same"
        : all.some((a) => a === "other")
          ? "other"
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
    remote: boolean
  ): Is | undefined =>
    sameness({ ...WANTED, location }, { ...POSTING, places, remote })?.place

  it.each([
    ["Oakland, CA", ["Oakland, California"]],
    ["Oakland, CA 94601", ["San Francisco, CA", "Oakland, CA, United States"]],
    ["Hybrid work in Oakland, CA 94601", ["Oakland, CA"]],
    ["Hybrid remote in Oakland, CA", ["Oakland, CA"]],
    ["Hybrid - Oakland, CA", ["Oakland, CA (Hybrid)"]],
    ["Oakland, CA", ["US, CA, Oakland"]],
    ["Oakland, CA", ["1 Pier Rd, Oakland, CA 94601"]],
    ["Oakland, NJ", ["Oakland, US-NJ"]],
    ["Oakland, NJ", ["Oakland, N.J."]],
    ["Washington DC", ["Washington, DC"]],
    ["Saint Louis, MO", ["St. Louis, Missouri"]],
    ["New York City, NY", ["New York"]],
    ["San Francisco, CA", ["San Francisco"]],
    ["Portland, OR", ["Portland, OR"]],
    ["Portland, OR", ["Portland, Oregon, United States"]],
  ])("%s is in %j", (location, places) => {
    expect(is(location, places, false)).toBe("same")
  })

  it.each([
    ["Oakland, CA", ["Berkeley, CA"], "other"],
    ["Oakland, CA", ["Oakland, NJ"], "other"],
    ["Oakland, CA", ["Oakland, Canada"], "other"],
    ["Paris, TX", ["Paris, France"], "other"],
    ["Milan, MI", ["Milan, MI, Italy"], "other"],
    ["Salem, TN", ["Salem, TN, India"], "other"],
    ["Como, CO", ["Como, CO, Italy"], "other"],
    ["Los Angeles", ["Los Angeles, Chile"], "other"],
    ["Cambridge, MA", ["Cambridge"], "unknown"],
    ["Cambridge", ["Cambridge, MA"], "unknown"],
    ["Washington, DC", ["State of Washington, United States"], "unknown"],
    ["Oakland, CA", ["California"], "unknown"],
    ["Oakland, CA", ["United States"], "unknown"],
    ["Oakland, CA", ["Location: Oakland, CA"], "unknown"],
    ["Oakland, CA", ["Berkeley or Oakland, CA"], "unknown"],
    ["Oakland, CA", [], "unknown"],
    ["Not stated", ["Oakland, CA"], "unknown"],
    ["California", ["California"], "unknown"],
  ])("%s against %j: %s", (location, places, verdict) => {
    expect(is(location, places, false)).toBe(verdict)
  })

  const HOME = [
    "Remote",
    "United States",
    "Remote in United States",
    "Remote in Austin, TX",
  ]
  it.each([
    ["USA"],
    ["U.S."],
    ["Remote - United States"],
    ["Remote, US"],
    ["US - Remote"],
    ["Remote - US", "Remote - Canada"],
    ["Anywhere"],
    ["Austin, Texas"],
    ["Brooklyn, NY"],
    ["San Francisco, CA"],
    ["Portland, OR"],
    ["Austin, TX", "Remote"],
    ["Toronto, Canada", "Oakland, CA, United States"],
    ["State of Georgia, United States"],
  ])("a remote job in %j is at home", (...places) => {
    for (const location of HOME)
      expect([location, is(location, places, true)]).toEqual([location, "same"])
  })
  it.each([
    [["Germany"], "other"],
    [["Remote - Germany"], "other"],
    [["Toronto, Canada"], "other"],
    [["London, UK"], "other"],
    [["New York, NY", "Remote - Germany"], "other"],
    [["Austin, TX", "Remote - Canada"], "other"],
    [["Los Angeles, Chile"], "other"],
    [["Austin, TX", "Remote 🇩🇪"], "unknown"],
    [["Austin, TX", "Anywhere in Germany"], "unknown"],
    [["Austin, TX", "Work from home - Canada"], "unknown"],
    [["Location: Germany"], "unknown"],
    [["🇩🇪 Germany"], "unknown"],
    [["Europe / EMEA"], "unknown"],
    [["EMEA only, CET ±2h"], "unknown"],
    [["Latin America"], "unknown"],
    [["Berlin, DE"], "unknown"],
    [["Bangalore, IN"], "unknown"],
    [["Toronto, CA"], "unknown"],
    [["Georgia"], "unknown"],
    [["Tbilisi, Georgia"], "unknown"],
    [["DE"], "unknown"],
    [["Remote"], "unknown"],
    [["Berlin"], "unknown"],
    [[], "unknown"],
  ])("a remote job in %j is %s", (places, verdict) => {
    for (const location of HOME)
      expect([location, is(location, places, true)]).toEqual([
        location,
        verdict,
      ])
  })
  it("knows every state by its name and its code, and no code that is a country's too", () => {
    const isCountry = new Intl.DisplayNames(["en"], {
      type: "region",
      fallback: "none",
    })
    for (const code of "AL AK AZ AR CA CO CT DE FL HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(
      " "
    )) {
      expect([code, is(`Salem, ${code}`, [`Salem, ${code}`], false)]).toEqual([
        code,
        "same",
      ])
      expect([code, is("Remote", [`Salem, ${code}`], true)]).toEqual([
        code,
        isCountry.of(code) === undefined ? "same" : "unknown",
      ])
    }
  })
  it("isn't remote because the page doesn't say so", () => {
    expect(is("Remote", ["United States"], false)).toBe("unknown")
    expect(is("United States", ["USA"], false)).toBe("same")
    expect(is("United States", ["Oakland, CA"], false)).toBe("unknown")
    expect(is("Remote in Berlin, Germany", ["United States"], true)).toBe(
      "unknown"
    )
  })
})
