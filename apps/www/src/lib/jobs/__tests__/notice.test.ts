/**
 * The notice as a value (RUN5, #3789): what home is owed follows from what
 * the person wants of each kind, the token the phone holds and the token
 * home holds for each kind, in every combination of them.
 */
import { describe, expect, it } from "vitest"

import type {
  NoticeAnswered,
  NoticeFiling,
  NoticeKind,
  NoticeState,
} from "@/lib/jobs/notice"
import {
  NO_NOTICE,
  NOTICE_KINDS,
  noticeAfter,
  noticeBody,
  noticeFiling,
  stepNotice,
} from "@/lib/jobs/notice"

const tokens = [null, "a", "b"] as const
const kindStates = [false, true].flatMap((wanted) =>
  tokens.flatMap((filed) =>
    // Home said it doesn't offer a kind only of one it holds none of.
    (filed === null ? [false, true] : [false]).map((unoffered) => ({
      wanted,
      filed,
      unoffered,
    }))
  )
)
const every: Array<NoticeState> = tokens.flatMap((token) =>
  kindStates.flatMap((run) =>
    kindStates.map((reply) => ({ token, kinds: { run, reply } }))
  )
)

/** What home should hold for `kind` once nothing is owed. */
const settled = (n: NoticeState, kind: NoticeKind): string | null =>
  n.kinds[kind].wanted ? n.token : null

/** Home having done what `filing` asked, as the record takes it. */
const answered = (
  n: NoticeState,
  filing: NonNullable<NoticeFiling>
): NoticeState => {
  const after = noticeAfter(filing, "done")
  return after.kind === "took" ? stepNotice(n, after.action) : n
}

describe("what home is owed", () => {
  it.each(every)("for %o, one step toward what is wanted", (n) => {
    const filing = noticeFiling(n)
    if (
      NOTICE_KINDS.every((kind) => n.kinds[kind].filed === settled(n, kind))
    ) {
      expect(filing).toBeNull()
      return
    }
    expect(filing).not.toBeNull()
    if (filing === null) return
    if (filing.method === "DELETE") {
      // Only a token home holds is taken back, and never one still wanted.
      const kinds = filing.kind === null ? NOTICE_KINDS : [filing.kind]
      expect(kinds.some((kind) => n.kinds[kind].filed === filing.token)).toBe(
        true
      )
      return
    }
    expect(filing.token).toBe(n.token)
    expect(n.kinds[filing.kind].wanted).toBe(true)
  })

  it("reaches what is wanted in at most, for each kind, a token taken back and one filed", () => {
    for (const start of every) {
      let n = start
      for (let i = 0; i < 2 * NOTICE_KINDS.length; i += 1) {
        const filing = noticeFiling(n)
        if (filing === null) break
        n = answered(n, filing)
      }
      expect(noticeFiling(n)).toBeNull()
      for (const kind of NOTICE_KINDS) {
        expect(n.kinds[kind].filed).toBe(settled(start, kind))
      }
    }
  })

  it("turns a reply on and off without touching the run's", () => {
    const run: NoticeState = {
      token: "a",
      kinds: {
        ...NO_NOTICE.kinds,
        run: { ...NO_NOTICE.kinds.run, wanted: true, filed: "a" },
      },
    }
    const on = stepNotice(run, {
      type: "notice-wanted",
      kind: "reply",
      wanted: true,
    })
    const put = noticeFiling(on)
    expect(put).toEqual({ method: "PUT", token: "a", kind: "reply" })
    const both = put === null ? on : answered(on, put)
    expect(both.kinds.run).toBe(run.kinds.run)

    const off = stepNotice(both, {
      type: "notice-wanted",
      kind: "reply",
      wanted: false,
    })
    const del = noticeFiling(off)
    // The run's notice is under the same token, so only the reply's is named.
    expect(del).toEqual({ method: "DELETE", token: "a", kind: "reply" })
    const after = del === null ? off : answered(off, del)
    expect(after.kinds.run).toBe(run.kinds.run)
    expect(noticeFiling(after)).toBeNull()
  })

  it("passes a kind home doesn't offer yet for the rest of the exchange, and asks again after", () => {
    const wanting: NoticeState = {
      token: "a",
      kinds: {
        run: { wanted: true, filed: "a", unoffered: false },
        reply: { wanted: true, filed: null, unoffered: false },
      },
    }
    const lacking = stepNotice(wanting, {
      type: "notice-unoffered",
      kind: "reply",
    })
    expect(lacking.kinds.reply).toEqual({
      wanted: true,
      filed: null,
      unoffered: true,
    })
    expect(lacking.kinds.run).toBe(wanting.kinds.run)
    expect(noticeFiling(lacking, ["reply"])).toBeNull()
    expect(noticeFiling(lacking)).toEqual({
      method: "PUT",
      token: "a",
      kind: "reply",
    })
    const taken = stepNotice(lacking, {
      type: "notice-filed",
      kind: "reply",
      token: "a",
    })
    expect(taken.kinds.reply).toEqual({
      wanted: true,
      filed: "a",
      unoffered: false,
    })
  })

  it("asks afresh of a kind home didn't offer once it is turned off and on again", () => {
    const lacking: NoticeState = {
      token: "a",
      kinds: {
        ...NO_NOTICE.kinds,
        reply: { wanted: true, filed: null, unoffered: true },
      },
    }
    const off = stepNotice(lacking, {
      type: "notice-wanted",
      kind: "reply",
      wanted: false,
    })
    expect(off.kinds.reply).toEqual({
      wanted: false,
      filed: null,
      unoffered: false,
    })
    // Nothing is owed home for it: home never held it.
    expect(noticeFiling(off)).toBeNull()
  })

  it("changes nothing that is already so", () => {
    for (const kind of NOTICE_KINDS) {
      expect(
        stepNotice(NO_NOTICE, { type: "notice-wanted", kind, wanted: false })
      ).toBe(NO_NOTICE)
      expect(
        stepNotice(NO_NOTICE, { type: "notice-filed", kind, token: null })
      ).toBe(NO_NOTICE)
    }
    expect(stepNotice(NO_NOTICE, { type: "notice-token", token: null })).toBe(
      NO_NOTICE
    )
    expect(
      stepNotice(NO_NOTICE, { type: "notice-withdrawn", token: "a" })
    ).toBe(NO_NOTICE)
  })
})

describe("what a filing tells home", () => {
  it("files the run's notice without a kind, so a home from before the kinds takes it", () => {
    expect(noticeBody({ method: "PUT", token: "a", kind: "run" })).toBe(
      '{"token":"a"}'
    )
    expect(noticeBody({ method: "PUT", token: "a", kind: "reply" })).toBe(
      '{"token":"a","kind":"reply"}'
    )
  })

  it("takes back every kind without naming one, and one kind by name", () => {
    expect(noticeBody({ method: "DELETE", token: "a", kind: null })).toBe(
      '{"token":"a"}'
    )
    expect(noticeBody({ method: "DELETE", token: "a", kind: "run" })).toBe(
      '{"token":"a","kind":"run"}'
    )
  })

  it("takes an old token back for every kind once the phone's changes", () => {
    const n: NoticeState = {
      token: "b",
      kinds: {
        run: { wanted: true, filed: "a", unoffered: false },
        reply: { wanted: true, filed: "a", unoffered: false },
      },
    }
    expect(noticeFiling(n)).toEqual({
      method: "DELETE",
      token: "a",
      kind: null,
    })
  })
})

describe("what home's answer comes to", () => {
  const filings: ReadonlyArray<NonNullable<NoticeFiling>> = [
    { method: "PUT", token: "a", kind: "run" },
    { method: "PUT", token: "a", kind: "reply" },
    { method: "DELETE", token: "a", kind: "run" },
    { method: "DELETE", token: "a", kind: "reply" },
    { method: "DELETE", token: "a", kind: null },
  ]
  const answers: ReadonlyArray<NoticeAnswered> = ["done", "refused", "absent"]

  it.each(
    filings.flatMap((filing) =>
      answers.map((answer) => [filing, answer] as const)
    )
  )("%o answered %s", (filing, answer) => {
    const after = noticeAfter(filing, answer)
    if (answer === "absent") {
      expect(after).toEqual({ kind: "absent" })
      return
    }
    if (answer === "done") {
      expect(after).toMatchObject({
        kind: "took",
        passed: null,
        refused: false,
      })
      return
    }
    const body: unknown = JSON.parse(noticeBody(filing))
    const named = typeof body === "object" && body !== null && "kind" in body
    if (named && filing.method === "DELETE") {
      // A home from before the kinds holds at most the run's notice under
      // the token: taking back every kind stops it, never a record of one.
      expect(after).toEqual({
        kind: "again",
        filing: { method: "DELETE", token: "a", kind: null },
      })
    } else if (named) {
      expect(after).toEqual({
        kind: "took",
        action: { type: "notice-unoffered", kind: filing.kind },
        passed: filing.kind,
        refused: false,
      })
    } else if (filing.method === "PUT") {
      expect(after).toEqual({
        kind: "took",
        action: { type: "notice-token", token: null },
        passed: null,
        refused: true,
      })
    } else {
      expect(after).toEqual({
        kind: "took",
        action: { type: "notice-withdrawn", token: "a" },
        passed: null,
        refused: false,
      })
    }
  })
})
