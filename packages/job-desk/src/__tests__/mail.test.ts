import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { MailEvent } from "@job-desk/mail"
import {
  MAIL_SCHEMAS,
  mailFileName,
  mailFindings,
  parseMailEvent,
  usedIdFindings,
} from "@job-desk/mail"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/** The command a pass checks its files with. */
const CHECK = new URL("../../scripts/check.mjs", import.meta.url).pathname

const sample = (name: string): string =>
  readFileSync(new URL(`../${name}`, import.meta.url), "utf8")

describe("the family of jobs events read from mail", () => {
  it("names every member's schema", () => {
    expect(MAIL_SCHEMAS).toEqual([
      "some-ui.job-outcome/1",
      "some-ui.job-application/1",
      "some-ui.job-waiting/1",
      "some-ui.job-step/1",
      "some-ui.job-booking/1",
      "some-ui.job-going-on/1",
      "some-ui.job-ties/1",
      "some-ui.job-suggestion/1",
    ])
  })

  it.each([
    ["sample.outcome.json", "outcome-mail-18c2f0a9b3d4e5f6.json"],
    ["sample.application.json", "applied-mail-18c2f0a9b3d4e5f7.json"],
    ["sample.waiting.json", "waiting-mail-18c2f0a9b3d4e5f8.json"],
    ["sample.going-on.json", "going-on-mail-18c2f0a9b3d4e5f9.json"],
    ["sample.ties.json", "ties-18c2f0a9b3d4e5fa.json"],
    ["sample.suggestion.json", "suggestion-mail-18c2f0a9b3d4e5fa.json"],
  ])("reads %s as its member, under its own name, ready", (file, name) => {
    const parsed = parseMailEvent(sample(file))
    if (!parsed.ok) throw new Error(parsed.problem)
    expect(mailFileName(parsed.value)).toBe(name)
    expect(mailFindings(parsed.value, name)).toEqual([])
  })

  it.each([
    "sample.outcome.json",
    "sample.application.json",
    "sample.waiting.json",
    "sample.going-on.json",
    "sample.suggestion.json",
  ])("holds %s under an id that names no message to be wrong", (file) => {
    const parsed = parseMailEvent(sample(file))
    if (!parsed.ok) throw new Error(parsed.problem)
    // Its message would be held or trashed as one of its own (`./trash`).
    const event = { ...parsed.value, id: "on-mail-1" }
    expect(mailFindings(event, mailFileName(event))).toEqual([
      "The id must be mail- and the Gmail message's id, then -a2 to -a9.",
    ])
  })

  it("refuses a schema no member has", () => {
    expect(
      parseMailEvent(JSON.stringify({ schema: "some-ui.job-unknown/1" })).ok
    ).toBe(false)
  })

  it("holds a member under another member's name to be wrong", () => {
    const parsed = parseMailEvent(sample("sample.application.json"))
    if (!parsed.ok) throw new Error(parsed.problem)
    expect(
      mailFindings(parsed.value, "outcome-mail-18c2f0a9b3d4e5f7.json")
    ).toContain("The file must be named applied-mail-18c2f0a9b3d4e5f7.json.")
  })

  it("holds news that it goes on to the day it was sent", () => {
    const parsed = parseMailEvent(sample("sample.going-on.json"))
    if (!parsed.ok) throw new Error(parsed.problem)
    const { value } = parsed
    if (value.schema !== "some-ui.job-going-on/1") throw new Error(value.schema)
    expect(mailFindings(value, mailFileName(value))).toEqual([])
    const wrong = { ...value, on: "2020-01-01" }
    expect(mailFindings(wrong, mailFileName(wrong))).not.toEqual([])
  })
})

describe("an id a message's file has used already (C3113)", () => {
  const files = [
    "sample.outcome.json",
    "sample.application.json",
    "sample.waiting.json",
    "sample.going-on.json",
    "sample.suggestion.json",
  ]
  const ID = "mail-18c2f0a9b3d4e5f0"
  /** Each kind's sample as a file of one message, its id `id`. */
  const as = (
    file: string,
    id: string = ID
  ): { readonly name: string; readonly raw: string; event: MailEvent } => {
    const parsed = parseMailEvent(sample(file))
    if (!parsed.ok) throw new Error(parsed.problem)
    const event = { ...parsed.value, id }
    return { event, raw: JSON.stringify(event), name: mailFileName(event) }
  }
  const findings = (
    next: ReturnType<typeof as>,
    ...kept: ReadonlyArray<ReturnType<typeof as>>
  ): ReadonlyArray<string> =>
    usedIdFindings(next.event, next.name, next.raw, {
      kept: new Map(kept.map((k) => [k.name, `${k.raw}\n`])),
      beside: new Map(),
    })

  it("is refused to every kind but the same file again, and the next id is free", () => {
    for (const first of files)
      for (const later of files) {
        const held = as(first)
        const says = findings(as(later), held)
        expect([first, later, says.length]).toEqual([
          first,
          later,
          first === later ? 0 : 1,
        ])
        if (first !== later) expect(says[0]).toContain(held.name)
        expect(findings(as(later, `${ID}-a2`), held)).toEqual([])
      }
  })

  it("is refused to the same kind saying otherwise", () => {
    const reading = (outcome: string): ReturnType<typeof as> => {
      const made = as("sample.outcome.json")
      return { ...made, raw: JSON.stringify({ ...made.event, outcome }) }
    }
    const [view, asks] = [reading("viewed"), reading("interview")]
    expect(findings(asks, view)).toHaveLength(1)
    expect(findings(asks, asks)).toEqual([])
  })

  describe("by the command itself", () => {
    let folder: string
    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), "job-desk-check-"))
    })
    afterEach(() => {
      rmSync(folder, { recursive: true })
      vi.unstubAllEnvs()
      vi.restoreAllMocks()
      process.exitCode = undefined
    })
    const write = (at: string, { name, raw }: ReturnType<typeof as>): void => {
      mkdirSync(join(folder, at), { recursive: true })
      writeFileSync(join(folder, at, name), raw)
    }
    /** What `check` prints of the file `next`, written in the run's folder. */
    const checked = async (next: ReturnType<typeof as>): Promise<string> => {
      write(".", next)
      const said: Array<string> = []
      vi.spyOn(process.stdout, "write").mockImplementation((text) => {
        said.push(String(text))
        return true
      })
      vi.stubEnv("INIT_CWD", folder)
      const { argv } = process
      process.argv = ["node", "check.mjs", next.name]
      vi.resetModules()
      try {
        await import(CHECK)
      } finally {
        process.argv = argv
        vi.restoreAllMocks()
      }
      expect(process.exitCode).toBe(said.join("") === "[]\n" ? 0 : 1)
      return said.join("")
    }

    it("passes a first reading, the same file again and the next id", async () => {
      const first = as("sample.outcome.json")
      expect(await checked(first)).toBe("[]\n")
      write("outcome", first)
      expect(await checked(first)).toBe("[]\n")
      expect(await checked(as("sample.waiting.json", `${ID}-a2`))).toBe("[]\n")
    })

    it("refuses an id the mailbox holds, and holds a file to its own rules", async () => {
      const news = as("sample.going-on.json")
      write("outcome", news)
      expect(await checked(as("sample.waiting.json"))).toContain(
        `${ID} is used already: ${news.name} is kept.`
      )
      rmSync(join(folder, "outcome"), { recursive: true })
      const misnamed = { ...news, name: `outcome-${ID}.json` }
      expect(await checked(misnamed)).toContain("must be named")
    })

    it("calls a draft beside it a draft, never kept", async () => {
      const draft = as("sample.outcome.json")
      write(".", draft)
      const said = await checked(as("sample.waiting.json"))
      expect(said).toContain(`${ID} is in ${draft.name} here too`)
      expect(said).not.toContain("kept")
    })
  })
})
