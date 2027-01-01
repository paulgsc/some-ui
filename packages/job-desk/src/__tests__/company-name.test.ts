import { mayBeAt } from "@job-desk/company-name"
import { fingerprint } from "@job-desk/fingerprint"
import { describe, expect, it } from "vitest"

const may = (kept: string, company: string): boolean =>
  mayBeAt(
    fingerprint({ company: kept, title: "Porter", location: "" }),
    company
  )

describe("whether a record may be of a company (C1896)", () => {
  it.each([
    "AT&T",
    "Johnson & Johnson",
    "Quill (YC W21)",
    "Quill, L.L.C.",
    "Quill.ai, Inc.",
    "Macy's",
    "The Team",
    "Co.",
    "3M",
    "Café Noir",
    "한빛",
  ])("%s is itself", (company) => {
    expect(may(company, company)).toBe(true)
  })
  it.each([
    "Quill, Inc.",
    "Quill.ai",
    "Quill.ai, Inc.",
    "Quill, P.B.C.",
    "Quill (YC W21)",
    "QUILL",
  ])("%s may be Quill", (company) => {
    expect(may(company, "Quill")).toBe(true)
    expect(may("Quill", company)).toBe(true)
  })
  it.each(["Tern Works", "Equill", "Q"])("%s isn't Quill", (company) => {
    expect(may(company, "Quill")).toBe(false)
  })
})
