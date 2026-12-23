/**
 * The routine's replies on the phone (RR40, #4156). The family: the line an
 * ask is made of, what home says of a week (replies, none, another week's,
 * one that doesn't read, nothing), which weeks still wait on one, and a second
 * ask while one is out.
 */
import { REPLIES_KEY } from "@rust-rounds/lib/play/keys"
import type { AskReplies, RepliesAnswer } from "@rust-rounds/lib/replies"
import { replyAsk, weekReplies } from "@rust-rounds/lib/replies"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it, vi } from "vitest"

const line = (week: string, at = "2027-01-12T17:04:00.123Z"): string =>
  `${week}:RR-101:reading:2:${at}`

const replied = (ref: string, ...reply: Array<string>): object => ({
  ref,
  at: "2027-01-13T14:03:00.000Z",
  outcome: "replied",
  reply,
})

const read = (week: string, ...replies: Array<object>): RepliesAnswer => ({
  kind: "read",
  body: { week, replies },
})

/** Lets what was asked land. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
}

describe("the ask for a reply", () => {
  it("is made of the thought's line alone, due at 06:00 Pacific the next day", () => {
    // 09:04 Pacific on Tue 12 Jan (UTC-8): Wed 13 Jan 06:00 is 14:00Z.
    const ask = {
      stamp: "rust-20270112T170400123Z",
      ask: "reading",
      due: "2027-01-13T14:00:00.000Z",
      ref: line("2027-w02"),
    }
    expect(replyAsk(line("2027-w02"))).toEqual(ask)
    // Made again, it is the same ask, so home takes it once.
    expect(replyAsk(line("2027-w02"))).toEqual(ask)
  })

  it("is made for no other line", () => {
    for (const other of [
      "2027-w02:RR-101",
      "2027-w02:RR-101:read:friction",
      "2027-w02:FOCUS:2027-01-12T17:04:00.123Z",
      "2027-w02:RR-101:reading:2",
    ])
      expect(replyAsk(other)).toBeNull()
  })
})

describe("a week's replies", () => {
  it("are asked for while a thought waits, kept, and not asked for again", async () => {
    const storage = inMemoryStorage()
    const [mine, last] = [line("2027-w02"), line("2027-w01")]
    const ask = vi.fn<AskReplies>((week) =>
      Promise.resolve(
        week === "2027-w02"
          ? read(week, replied(mine, "Yes.", "Then it ends."))
          : read(week, { ref: last, at: "x", outcome: "refused" })
      )
    )
    const weeks = ["2027-w02", "2027-w01"]
    const replies = weekReplies(weeks, storage, ask)
    const heard = vi.fn()
    replies.subscribe(heard)
    replies.ask([])
    expect(ask).not.toHaveBeenCalled()

    replies.ask([mine, last])
    // One ask at a time.
    replies.ask([mine, last])
    await settle()
    expect(ask.mock.calls).toEqual([["2027-w02"], ["2027-w01"]])
    expect(heard).toHaveBeenCalledTimes(2)
    expect(replies.getSnapshot().get(mine)).toMatchObject({
      reply: ["Yes.", "Then it ends."],
    })
    expect(replies.getSnapshot().get(last)?.outcome).toBe("refused")
    replies.ask([mine, last])
    expect(ask).toHaveBeenCalledTimes(2)

    // The next opening has them with no home in reach.
    const again = weekReplies(weeks, storage, ask)
    expect([...again.getSnapshot().keys()].sort()).toEqual([last, mine].sort())
    // The week after next, the older week's leave this phone; home holds them.
    const later = weekReplies(["2027-w03", "2027-w02"], storage, () =>
      Promise.resolve(read("2027-w03", replied(line("2027-w03"), "New.")))
    )
    later.ask([line("2027-w03")])
    await settle()
    expect(storage.getItem(REPLIES_KEY)).not.toContain(last)
    expect(storage.getItem(REPLIES_KEY)).toContain(mine)
  })

  it("stay as they were when home gives none this phone can read, and are asked for again", async () => {
    const mine = line("2027-w02")
    const answers: Array<RepliesAnswer> = [
      { kind: "missed" },
      { kind: "read", body: "no" },
      read("2027-w01", replied(mine, "Another week's.")),
      read("2027-w02", { ref: mine, at: "x", outcome: "replied" }),
      read("2027-w02"),
    ]
    const ask = vi.fn<AskReplies>(() =>
      Promise.resolve(answers.shift() ?? { kind: "missed" })
    )
    const replies = weekReplies(["2027-w02"], inMemoryStorage(), ask)
    for (let times = 1; times <= 5; times += 1) {
      replies.ask([mine])
      await settle()
      expect(ask).toHaveBeenCalledTimes(times)
      expect(replies.getSnapshot().size).toBe(0)
    }
  })
})
