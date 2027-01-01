/**
 * What MAIL-EVERY.md tells the session to write passes the check it tells it
 * to run, and each command and file it names is there.
 */
import { existsSync, readFileSync } from "node:fs"
import { mailRunFindings, parseMailRun, runName } from "@job-desk/mail-run"
import { parseSeen, seenFileName, seenFindings } from "@job-desk/seen"
import { pacificDay } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const PACKAGE = new URL("../../", import.meta.url)
const read = (name: string): string =>
  readFileSync(new URL(name, PACKAGE), "utf8")
const text = read("MAIL-EVERY.md")
const manifest = read("package.json")

/** Its one-line examples, each placeholder filled in. */
const examples = [...text.matchAll(/^\{"schema":.*\}$/gm)].map(([line]) =>
  line
    .replaceAll("<started>", "2027-01-20T15:00:00Z")
    .replaceAll("<now>", "2027-01-20T15:20:00Z")
    .replaceAll("<message id>", "18f0000000000005")
)

describe("MAIL-EVERY.md", () => {
  it("shows records that pass", () => {
    const [start, seen, run, ...rest] = examples
    expect(rest).toEqual([])
    for (const [raw, name] of [
      [start, "mailstart"],
      [run, "mail"],
    ] as const) {
      const parsed = parseMailRun(raw ?? "")
      if (!parsed.ok) throw new Error(parsed.problem)
      expect(
        mailRunFindings(parsed.value, runName(name, "2027-01-20T15:00:00Z"))
      ).toEqual([])
    }
    const list = parseSeen(seen ?? "")
    if (!list.ok) throw new Error(list.problem)
    expect(seenFindings(list.value, seenFileName(list.value.at))).toEqual([])
  })

  it("names only commands and files that exist", () => {
    const commands = [
      ...text.matchAll(/--filter @some-ui\/job-desk ([a-z]+)/g),
    ].map(([, name]) => name ?? "")
    expect(commands).toEqual(["unread", "check", "finish", "steps"])
    for (const name of commands) expect(manifest).toContain(`"${name}": "node `)
    const files = [...text.matchAll(/`((?:src|scripts)\/[\w./-]+)`/g)].map(
      ([, name]) => name ?? ""
    )
    expect(files.length).toBeGreaterThan(3)
    for (const name of files)
      expect([name, existsSync(new URL(name, PACKAGE))]).toEqual([name, true])
  })

  it("is on, from a day, and MAIL.md sends the pass here", () => {
    const day = /^\*\*Start day: (.+)\.\*\*$/m.exec(text)?.[1] ?? ""
    expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day)
    // One still to come would leave mail that no check reads.
    expect(day <= pacificDay(new Date())).toBe(true)
    expect(read("MAIL.md")).toContain("\n**Every message: on.**\n")
  })

  it("has no link to an email written (C3114)", () => {
    expect(text).toContain("- `message`: always `null`.")
    expect(text).not.toContain("mail.google.com")
  })

  it("bounds what a notification may say, the last thing it tells (C1896)", () => {
    const [, says = ""] = text.split("**What a notification may say.**")
    const plain = says.replace(/\s+/g, " ")
    for (const rule of [
      "Send none yourself.",
      'between steps say nothing but "Checking the mail."',
      "The last message is this summary alone",
      "in the same words whatever it was",
      "A trash or a move held, refused or unknown is no failure here",
      "whatever news, unsure mail or trash there was",
    ])
      expect(plain).toContain(rule)
    expect(
      text.endsWith(
        "```text\nMail checked. I found nothing new that asks for you.\n```\n"
      )
    ).toBe(true)
  })

  it("names the file of every kind of news it keeps", () => {
    const news = text.slice(text.indexOf("4. **News,**"))
    for (const schema of [
      "some-ui.job-outcome/1",
      "some-ui.job-application/1",
      "some-ui.job-going-on/1",
    ])
      expect(news).toContain(`\`${schema}\``)
  })
})
