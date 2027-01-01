import { fingerprint } from "@job-desk/fingerprint"
import { mayBeRole } from "@job-desk/may-be-role"
import { describe, expect, it } from "vitest"

const printOf = (company: string, title: string): string =>
  fingerprint({ company, title, location: "Remote" })

describe("whether a record may be of a job, so it is never named (C1896)", () => {
  it.each([
    ["Quill Harbor", "Backend Engineer"],
    ["Quill Harbor, Inc.", "Backend Engineer (Remote)"],
    ["QuillHarbor.ai", "Remote Backend Engineer"],
    ["Quill Harbor.io", "Backend Engineer"],
    ["The Quill Harbor Company", "Backend Engineer - On-site"],
    ["Quill Harbor Careers", "Backend Engineer, Hybrid"],
    ["Quill Harbor.ai, Inc.", "Backend Engineer (Remote, United States)"],
    ["Quill Harbor, L.L.C.", "Backend Engineer (Remote only)"],
    ["Quill Harbor (YC W21)", "Backend Engineer - Remote in the US"],
    ["Quill Harbor (USA)", "Backend Engineer (Remote U.S.)"],
    ["Quill Harbor", "Not stated"],
    ["Quill Harbor", "Backend Engineer (Remote - California)"],
    ["Quill Harbor", "Backend Engineer (Full-time)"],
    ["Quill Harbor", "Backend Engineer - Work from home"],
  ])("%s, %s", (company, title) => {
    const job = {
      company: "Quill Harbor",
      title: "Backend Engineer",
      location: "California",
    }
    expect(mayBeRole(printOf(company, title), job)).toBe(true)
    expect(
      mayBeRole(printOf(job.company, job.title), {
        company,
        title,
        location: "California",
      })
    ).toBe(true)
  })
  it.each([
    "AT&T",
    "Johnson & Johnson",
    "Quill (YC W21)",
    "Quill, L.L.C.",
    "Macy's",
    "The Team",
    "Co.",
    "Yahoo!",
    "Café Noir",
    "3M",
    "한빛",
  ])("%s is itself, and however it is worked", (company) => {
    for (const title of [
      "Backend Engineer",
      "Engineer in Test (Remote)",
      "C++ Engineer",
      "Remote",
    ])
      expect(
        mayBeRole(printOf(company, title), {
          company,
          title,
          location: "Remote",
        })
      ).toBe(true)
  })
  it("takes a title's short forms for the words", () => {
    for (const [short, long] of [
      ["Sr. Backend Engineer", "Senior Backend Engineer"],
      ["Jr Porter", "Junior Porter"],
    ] as const) {
      const of = (title: string): Array<boolean> =>
        [short, long].map((t) =>
          mayBeRole(printOf("Quill", title), {
            company: "Quill",
            title: t,
            location: "Remote",
          })
        )
      expect([...of(short), ...of(long)]).not.toContain(false)
    }
  })
  it("tells two levels apart where both give one", () => {
    const may = (a: string, b: string): boolean =>
      mayBeRole(printOf("Quill", a), {
        company: "Quill",
        title: b,
        location: "Remote",
      })
    expect(may("Porter I", "Porter II (Remote)")).toBe(false)
    expect(may("Porter 2", "Porter II")).toBe(true)
    expect(may("Porter", "Porter II")).toBe(true)
    expect(may("Porter in Test", "Porter II")).toBe(false)
  })
  it("takes an ampersand for the word", () => {
    expect(
      mayBeRole(printOf("Johnson and Johnson", "Porter"), {
        company: "Johnson & Johnson",
        title: "Porter",
        location: "Remote",
      })
    ).toBe(true)
  })
  it.each([
    ["Quill Harbor Health", "Backend Engineer"],
    ["Quill Harbor", "Backend Engineer in Test"],
    ["Quill Harbor", "Backend Engineer (Platform)"],
    ["Quill Harbor", "Backend Engineer, Payments - Remote"],
    ["Quillon Harbor", "Backend Engineer"],
    ["Quill Harbor", "Senior Backend Engineer"],
    ["Tern Works", "Backend Engineer"],
  ])("isn't %s, %s", (company, title) => {
    const job = {
      company: "Quill Harbor",
      title: "Backend Engineer",
      location: "California",
    }
    expect(mayBeRole(printOf(company, title), job)).toBe(false)
  })
})
