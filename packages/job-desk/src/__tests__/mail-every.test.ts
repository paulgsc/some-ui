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

  /**
   * MR1 (promise, Change-Kind: defect, #4727):
   * - Claim: the text has a check read and keep the mail, put its lists and
   *   settle the steps past their day before it changes any message, and change
   *   them one at a time. So a change nobody allows, which hangs the run,
   *   costs the changes left and the end record. What code picked is picked
   *   again by the next check, and home shows the one that hung as died.
   * - Family: which change hangs (the label made, a move, a trash; the first
   *   or a later one), and what was still to do.
   * - Tolerance: a session that doesn't follow the text. A known confirmation
   *   left behind stays in the inbox, since only the check that read it may
   *   pick it. Home says "died" only after two hours, and tells the owner only
   *   once no check has finished for two days (MI10).
   * - Proof: this test holds the order of the text's own sentences; whether one
   *   added to it changes mail elsewhere, or does other work after the
   *   moves, is a review's to see.
   */
  it("MR1: changes mail last, one message at a time", () => {
    const at = (words: string): number => {
      const i = plain.indexOf(words)
      if (i < 0) throw new Error(words)
      return i
    }
    const plain = text.replace(/\s+/g, " ")
    const order = [
      "## 3. Read each one",
      "## 6. Say it is settled",
      "## 7. The exact request",
      "## 8. The steps left past their day, then out of the inbox",
      "So everything else comes first, and the moves come last",
      "Put the last of today's lists first",
      "--filter @some-ui/job-desk finish",
      "**The steps in `due`** are settled now",
      "waits for the next run, which prints it",
      "**What leaves the inbox**",
      "Choose the promotions now, and trash none before the moves",
      "Write down every id that may leave before the first one goes",
      "from there on nothing is read, kept or put but labels",
      "**Find the label first.**",
      "make it, hidden in both lists",
      "Take them one at a time, never two calls at once",
      "- else move that one message, never its thread, in one call",
      "A new message in the thread of one moved",
      "## 9. Say what the run did",
    ].map(at)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    // No step before then tells to change mail.
    expect(
      plain.slice(
        at("## 1. Say the run began"),
        at("**Find the label first.**")
      )
    ).not.toMatch(
      /update_message_labels|\b(Trash|Move|Make) |trash (it|that|one|each)\b/
    )
    // Nor does any after it write a file before the end record.
    expect(
      plain.slice(
        at("Take them one at a time"),
        at("## 9. Say what the run did")
      )
    ).not.toMatch(/\b(Write|Put|put it|Copy|Settle)\b/)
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
