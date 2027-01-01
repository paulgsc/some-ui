/**
 * What MAIL-EVERY.md tells the session to write passes the check it tells it
 * to run, and each command and file it names is there.
 */
import { existsSync, readFileSync } from "node:fs"
import { mailRunFindings, parseMailRun, runName } from "@job-desk/mail-run"
import {
  isAsksLeftOn,
  MAX_OLDER_PER_RUN,
  olderFrom,
  parseSeen,
  seenFileName,
  seenFindings,
  startFrom,
} from "@job-desk/seen"
import { isTiesOn, parseTieFacts } from "@job-desk/tie-codes"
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
    expect(commands).toEqual([
      "unread",
      "ties",
      "check",
      "older",
      "finish",
      "steps",
      "flush",
    ])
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

  it("KL1: empties the kept label only while its switch says so, listed before the moves and last of all", () => {
    const plain = text.replace(/\s+/g, " ")
    expect(text).toContain("\n**Empty the kept label: off.**\n")
    const order = [
      "Unless that line reads exactly `**Empty the kept label: on.**`, nothing leaves",
      "**Find the label first.**",
      "only while **Empty the kept label** reads `on`, and never when the label had to be made. Before the first move, search",
      "<the day 179 days before today, as YYYY/MM/DD>`, 50 threads a page, at most two pages",
      "When it stops with an error, nothing leaves the label in this run. The ids in its `flush` go last of all.",
      "Take them one at a time",
      "- else move that one message",
      "one in the inbox or starred is **held**, one no longer under the label counts nowhere, and the rest are trashed, each",
      "Never add one. A new message in the thread",
    ].map((words) => [words, plain.indexOf(words)] as const)
    for (const [words, at] of order)
      expect([words, at > 0]).toEqual([words, true])
    for (const words of [
      "the part of step 8 about it is skipped",
      "Open a thread of more messages than the preview shows, as step 2 does.",
      "and every id of `flush` still under the label",
      "while **Empty the kept label** is on, search that label and trash from it what step 8 says",
    ])
      expect(plain).toContain(words)
    const places = order.map(([, at]) => at)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })

  it("is on, from a day, and MAIL.md sends the pass here", () => {
    const day = /^\*\*Start day: (.+)\.\*\*$/m.exec(text)?.[1] ?? ""
    expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day)
    // One still to come would leave mail that no check reads.
    expect(day <= pacificDay(new Date())).toBe(true)
    expect(read("MAIL.md")).toContain("\n**Every message: on.**\n")
  })

  it("reads older mail only once its line holds a day, after the new, and puts what ended a request before it (C3220)", () => {
    expect(text.match(/^\*\*Older mail from: .*$/gm)).toEqual([
      "**Older mail from: off.**",
    ])
    expect(olderFrom(text)).toBeNull()
    expect(startFrom(text)).toBe("2026-12-31")
    expect(MAX_OLDER_PER_RUN).toBe(30)
    const plain = text.replace(/\s+/g, " ")
    for (const words of [
      "Any other word is off, and that part is skipped.",
      "**not before 2027-01-08**",
      "And only once a run has read new mail whole by itself.",
      "only when steps 2 to 7 are done for the new mail",
      "Take them in the order given, by steps 3 to 6, and put a list after every 10.",
      "is `unrelated`, even while **Suggested jobs** is on",
      "A `step-` or `booking-` file alone accounts for no request",
      "it gets its own files in its own turn",
      "While anything new isn't settled `older` is empty.",
      "unless an earlier file accounts for it, which stays as it is but for a settlement that 2 still owes it",
      "the request is still to put, under the id that file names",
      "Then the first of these that is certain holds: 1. _A request kept already from another email asks the same step, and still stands:_ it waits, is booked, or I answered or did it. An email that moves the step, or calls its time off and asks for another, isn't this: go on to 2.",
      "One that lapsed doesn't stand, and neither does one not kept yet. Put this one's settlement, `lapsed`, **first**, and the request only once that is kept",
      "its entry is `unsure`, so it stays in my inbox",
      "2. _It is booked for today or later,_ and not called off nor turned down since: put the request, then its settlement, `scheduled`, `on` that day.",
      "3. _It is over:_ put its settlement first, as in 1. It is `done` when mail shows it done, and else `lapsed`: they turned me down for that job since, or called it off; it was booked for a day that has passed; or every day it gives has passed. Never for its age alone: one that gives no day, with nothing later that ends it, is 4 (C3092).",
      "4. _None of these:_ put the request alone, so it waits on me.",
      "`unsure` or `failed`; of mail from before the start day in no list, step 1 alone decides",
      "makes no run `partly`",
      "the summary counts only a request put alone or booked ahead",
      "Its `due` is the last day the request gives, or today when it gives none.",
      "**When it isn't certain, it is 4:**",
      "For a day that has passed it gets no booking and no request. When a request of it waits on me, search for later mail as for a request: only when it is certain that nothing later moved the step, booked it again or asks for another time, put that request's settlement, `lapsed`. When it isn't certain, or something later did, it stays as it is.",
      "while **Older mail from** holds a day it stays until it is read",
      "add its `olderReached` to `found`",
      "count as none of it, here and below: nothing is said of them",
      'the last message ends with one more line: "The older mail is all read." While some is left, nothing is said of it.',
    ])
      expect(plain).toContain(words)
    const places = [
      "## 7. The exact request",
      "**Older mail,** only while",
      "## 8. The steps left past their day",
    ].map((words) => plain.indexOf(words))
    expect(places).toEqual([...places].sort((x, y) => x - y))
    expect(places[0]).toBeGreaterThan(0)
  })

  it("tells of an ask left in the inbox only once its line is on, and never of what may be a decision (C3221)", () => {
    expect(text.match(/^\*\*Tell of an ask left in my inbox: .*$/gm)).toEqual([
      "**Tell of an ask left in my inbox: off.**",
    ])
    expect(isAsksLeftOn(text)).toBe(false)
    const plain = text.replace(/\s+/g, " ")
    for (const words of [
      "no entry of step 6 has `asks` and no record has `asksLeft`",
      "turned off before home goes back to an older build, which can't read such a record",
      "once the home that reads it runs and I run a phone build that says it",
      "may hold a rejection: the phone is told nothing of it",
      "when all of this is certain, and else no `asks`: - what couldn't be kept is a request, or an appointment for today or later, of an email sent since the start day; - nothing in the email, an earlier message quoted in it included, turns me down for any job, or could be read so.",
      "Being asked for a step is no such thing, whether an interview, a test, a form or documents, though they say they decide after it; nor is being told I go further, or an offer.",
      "When an email asks something and may also turn me down, it has no `asks`",
      "no later mail of that company came",
      "whatever it says and whether or not I applied there. When you can't tell, there is some.",
      "which has `asks` only when all of the above is still certain. With no time left, leave them: that alone makes no run `partly` or `out-of-time`. One left again is no failure for the summary",
      "counts in none of these",
      "`until` is the last day to do what it asks: the day to answer or hand it in by, else the day it happens, else `null`.",
      "Read each once more after all of `unread`, as if it were new",
      'as printed, last of all (`"asksLeft":false`), and `triedAgain` to `found`',
      "when it doesn't, leave it out. A `stopped` record never has it. Never say it in the summary.",
    ])
      expect(plain).toContain(words)
    const shown = [...text.matchAll(/`"asks":(\{[^`]*\})`/g)].map(
      ([, asks]) => asks ?? ""
    )
    expect(shown).toHaveLength(2)
    for (const asks of shown)
      expect(
        parseSeen(
          `{"schema":"some-ui.routine-run/1","routine":"mailseen","startedAt":"2027-01-06T15:00:00Z","at":"2027-01-06T15:10:00Z","entries":[{"id":"a1","is":"unsure","by":"opened","asks":${asks}}]}`
        ).ok
      ).toBe(true)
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

  it("keeps no suggested job until its switch is turned on (#4721)", () => {
    expect(text.match(/^\*\*Suggested jobs: .*$/gm)).toEqual([
      "**Suggested jobs: off.**",
    ])
  })

  it("keeps no codes until their switch is turned on, and shows facts that read (#4720)", () => {
    expect(text.match(/^\*\*Codes that tie emails: .*$/gm)).toEqual([
      "**Codes that tie emails: off.**",
    ])
    expect(isTiesOn(text)).toBe(false)
    expect(
      isTiesOn(
        text.replace(
          "\n**Codes that tie emails: off.**\n",
          "\n**Codes that tie emails: on.**\n"
        )
      )
    ).toBe(true)
    const facts = /^\{"id":"<message id>".*\}$/m.exec(text)?.[0] ?? ""
    expect(
      parseTieFacts(
        facts
          .replace("<message id>", "18f0000000000005")
          .replace("<its Gmail thread id>", "18f0000000000001")
          .replace("<the address it came from>", "talent@quillon.example")
      ).ok
    ).toBe(true)
  })

  it("names the file of every suggested job and kind of news it keeps, news last", () => {
    const from = text.indexOf("4. **Each suggested job:**")
    expect(from).toBeGreaterThan(0)
    expect(text.indexOf("5. **News,**")).toBeGreaterThan(from)
    const news = text.slice(from)
    for (const schema of [
      "some-ui.job-outcome/1",
      "some-ui.job-application/1",
      "some-ui.job-going-on/1",
      "some-ui.job-suggestion/1",
    ])
      expect(news).toContain(`\`${schema}\``)
  })
})
