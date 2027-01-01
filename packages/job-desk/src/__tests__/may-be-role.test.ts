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
  ])("%s, %s", (company, title) => {
    const job = { company: "Quill Harbor", title: "Backend Engineer" }
    expect(mayBeRole(printOf(company, title), job)).toBe(true)
    expect(mayBeRole(printOf(job.company, job.title), { company, title })).toBe(
      true
    )
  })
  it.each([
    ["Quill Harbor Health", "Backend Engineer"],
    ["Quill Harbor", "Senior Backend Engineer"],
    ["Tern Works", "Backend Engineer"],
  ])("isn't %s, %s", (company, title) => {
    const job = { company: "Quill Harbor", title: "Backend Engineer" }
    expect(mayBeRole(printOf(company, title), job)).toBe(false)
  })
})
