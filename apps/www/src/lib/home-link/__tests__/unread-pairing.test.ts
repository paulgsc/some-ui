/**
 * @vitest-environment jsdom
 *
 * PO1 (#3143, #3152; #4182): while the phone reads its own pairing record,
 * nothing says home hasn't a thing. What this phone knows home holds is kept
 * under its pairing, so until that is read each ask of it answers `unread`,
 * whatever is kept: the week screens' ports, and `sentUnder` they read. What
 * the rows say of it is `./words.test.ts`'s, and the sheet's
 * `components/__tests__/device-home-glyph.test.tsx`'s.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import type { WeekSent } from "@some-ui/rust-rounds"
import { expect, it, vi } from "vitest"

import { homeHoldsInterviewSend } from "@/lib/home-link/interview"
import { koreanEntriesAtHome } from "@/lib/home-link/korean-record"
import type { LensEntry } from "@/lib/home-link/lens-record"
import { lensEntriesAtHome } from "@/lib/home-link/lens-record"
import { READING, UNPAIRED } from "@/lib/home-link/model"
import { notesAtHome } from "@/lib/home-link/notes"
import { holdsWeekSend, homeHoldsWeekSend } from "@/lib/home-link/rust-kept"
import {
  fingerprintOf,
  homeHolds,
  readSent,
  rememberSent,
  sentUnder,
} from "@/lib/home-link/sent"
import type { InterviewSent } from "@/lib/interview-week/spec"

const AT = "2026-11-12T20:00:00.000Z"
const WEEK: WeekSent = { week: "2026-w46", at: AT, answers: [], passed: [] }
const INTERVIEW: InterviewSent = {
  week: "2026-w46",
  at: AT,
  answers: [],
  reads: [],
  passed: [],
  passedReads: [],
}

const LENS: LensEntry = {
  session: "s1",
  line: "school",
  shownAt: AT,
  closedAt: AT,
  cue: "both",
  shape: "pick",
  answer: null,
  right: true,
  expired: false,
  shown: [],
  chosen: null,
  answerMs: null,
  rushed: null,
  racing: false,
  stepDown: null,
  situation: null,
  take: null,
}

it("answers unread before the record is read, as a page opens", () => {
  // Nothing in this page has asked the phone for its pairing.
  expect(homeHoldsWeekSend(WEEK)).toBe("unread")
  expect(homeHoldsInterviewSend(INTERVIEW)).toBe("unread")
  // What a full list may let go: LeetType's notes, a soundbite's record, a
  // grammar-lens answer (#4198).
  expect(notesAtHome("leetype")("n1")).toBe("unread")
  expect(notesAtHome("soundbite")("b1")).toBe("unread")
  expect(lensEntriesAtHome()(LENS)).toBe("unread")
  // A word set isn't said to be only here, and none leaves this phone.
  const set = { kind: "set", key: "cafe", body: {} } as const
  expect(koreanEntriesAtHome()(set)).toBe("unread")
})

it("answers what home holds once the record says which home", () => {
  const storage = inMemoryStorage()
  rememberSent(storage, readSent(storage, "p1"), {
    rustWeeks: { [`2026-w46/${AT}`]: fingerprintOf(WEEK) },
  })
  const ask = (pairing: Parameters<typeof sentUnder>[1]): string =>
    homeHolds(sentUnder(storage, pairing), (memory) =>
      holdsWeekSend(memory, WEEK)
    )
  expect(ask(READING)).toBe("unread")
  expect(ask({ kind: "paired", id: "p1" })).toBe("held")
  expect(ask({ kind: "paired", id: "p2" })).toBe("notHeld")
  expect(ask(UNPAIRED)).toBe("notHeld")
})

it("tells topik once the pairing is read, so a full grammar-lens record's line follows it (#4198)", async () => {
  vi.resetModules()
  const { phoneKoreanAtHome } =
    await import("@/components/player/device-routine-files")
  const answers: Array<string> = []
  const stop = phoneKoreanAtHome.subscribe(() => {
    answers.push(phoneKoreanAtHome.lens()(LENS))
  })
  expect(phoneKoreanAtHome.lens()(LENS)).toBe("unread")
  // Asked as it is told: no later look is needed.
  await vi.waitFor(() => expect(answers).toContain("notHeld"))
  stop()
})

it("tells the work tracker again once the pairing is read, once, and not after it left", async () => {
  vi.resetModules()
  const { onSpansHeard } = await import("@/lib/home-link/rust-spans")
  const { pairing } = await import("@/lib/home-link")
  const heard = vi.fn()
  const left = vi.fn()
  onSpansHeard(heard)
  onSpansHeard(left)()
  expect(pairing().kind).toBe("reading")
  expect(heard).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(pairing().kind).toBe("unpaired"))
  expect(heard).toHaveBeenCalledTimes(1)
  expect(left).not.toHaveBeenCalled()
})
