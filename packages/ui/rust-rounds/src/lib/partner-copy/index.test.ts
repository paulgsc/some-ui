/**
 * The copy for any chat (RR35, #4057): enough for a fresh chat to work the
 * ticket through as a partner. The family: a ticket with real code in either
 * repository or none, forks with options or a `/1` week's without, and the
 * owner's prediction off, or on with each kind of pick (none, an option,
 * their own).
 */
import type { CodeExcerpt, Week } from "@rust-rounds/lib/formats/week"
import { copyForPartner } from "@rust-rounds/lib/partner-copy"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import { describe, expect, it } from "vitest"

const read = readWeek(TALLOWBROOK_WEEK_FILE)
if (!read.ok) throw new Error("the /2 sample reads")
const WEEK: Week = read.week

const UI: CodeExcerpt = {
  repo: "some-ui",
  commit: "1afd7030d2be8bc47f742b75a12198a0da6387c1",
  path: "apps/www/src/lib/clock/signals-home.ts",
  lines: [25, 27],
  text: "parse: (body) =>\n  isRecord(body)\n    ? body.records : null,",
}
const SERVER: CodeExcerpt = {
  repo: "server",
  commit: "3a733cc0000000000000000000000000000000aa",
  path: "apps/servers/file_host/src/handlers/clock.rs",
  lines: [88, 88],
  text: "let records = repo.today(&subject).await?;",
}

const [first, ...rest] = WEEK.tickets
if (first === undefined) throw new Error("the sample has a ticket")
const TICKET = { ...first, code: [UI, SERVER] }
const withCode: Week = { ...WEEK, tickets: [TICKET, ...rest] }

describe("copyForPartner", () => {
  const copy = copyForPartner({
    week: withCode,
    ticket: TICKET,
    prediction: null,
  })

  it("asks the chat to question, and to hold its answer until the owner commits", () => {
    expect(
      copy.startsWith(`# Rust Rounds: ${TICKET.id}, to work through together\n`)
    ).toBe(true)
    expect(copy).toContain("Be my reasoning partner, not my answer key.")
    expect(copy).toContain("until I've committed to one and said why")
  })

  it("carries the setup: the story, the ticket, and what's stated", () => {
    expect(copy).toContain(WEEK.story)
    expect(copy).toContain(TICKET.spec)
    for (const row of WEEK.sla)
      expect(copy).toContain(`- ${row.id}: ${row.what}`)
    for (const figure of TICKET.figures)
      expect(copy).toContain(`- ${figure.id}: ${figure.text}`)
  })

  it("links each piece of code at its commit, and each repository at that commit", () => {
    expect(copy).toContain(
      "https://github.com/paulgsc/some-ui/blob/1afd7030d2be8bc47f742b75a12198a0da6387c1/apps/www/src/lib/clock/signals-home.ts#L25-L27"
    )
    expect(copy).toContain(
      "https://github.com/paulgsc/server/blob/3a733cc0000000000000000000000000000000aa/apps/servers/file_host/src/handlers/clock.rs#L88"
    )
    expect(copy).toContain(
      "- paulgsc/some-ui at 1afd7030d2be8bc47f742b75a12198a0da6387c1: https://github.com/paulgsc/some-ui/tree/1afd7030d2be8bc47f742b75a12198a0da6387c1"
    )
    expect(copy).toContain(
      "https://github.com/paulgsc/server/tree/3a733cc0000000000000000000000000000000aa"
    )
    expect(copy).toContain("```typescript\nparse: (body) =>")
    expect(copy).toContain("```rust\nlet records")
  })

  it("lists every fork with its options, never which one is recommended", () => {
    TICKET.forks.forEach((fork, index) => {
      expect(copy).toContain(`${index + 1}. ${fork.question}`)
      for (const option of fork.options) {
        expect(copy).toContain(`   - ${option.id}: ${option.decision}`)
      }
    })
    expect(copy.toLowerCase()).not.toContain("recommend")
  })

  it("lists the options in an order of their own, whatever the file's", () => {
    const reversed = {
      ...TICKET,
      forks: TICKET.forks.map((fork) => ({
        ...fork,
        options: [...fork.options].reverse(),
      })),
    }
    expect(
      copyForPartner({
        week: { ...withCode, tickets: [reversed, ...rest] },
        ticket: reversed,
        prediction: null,
      })
    ).toBe(copy)
  })

  it("leaves the prediction out until it is switched on", () => {
    expect(copy).not.toContain("## What I predicted")
  })

  it("puts each pick in when switched on, and never the words of the owner's own", () => {
    const option = TICKET.forks[0]?.options[0]
    if (option === undefined) throw new Error("the sample's fork has options")
    const predicted = copyForPartner({
      week: withCode,
      ticket: TICKET,
      prediction: [
        { kind: "option", option: option.id },
        { kind: "own" },
        null,
      ],
    })
    expect(predicted).toContain(`1. ${option.id}: ${option.decision}`)
    expect(predicted).toContain(
      "2. my own decision, which I said aloud; ask me for it"
    )
    if (TICKET.forks.length > 2)
      expect(predicted).toContain("3. not decided yet")
  })

  it("reads a ticket with no code and forks with no options (a /1 week)", () => {
    const ticket = QUILLMOSS_WEEK.tickets[0]
    if (ticket === undefined) throw new Error("the /1 sample has a ticket")
    const plain = copyForPartner({
      week: QUILLMOSS_WEEK,
      ticket,
      prediction: null,
    })
    expect(plain).not.toContain("## The code")
    expect(plain).not.toContain("## The repositories")
    expect(plain).toContain(`1. ${ticket.forks[0]?.question ?? ""}`)
    expect(plain).toContain("```rust\n")
  })
})
