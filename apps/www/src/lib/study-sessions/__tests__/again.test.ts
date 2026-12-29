/**
 * A copy to study again of a session this phone holds, of one only home has,
 * and of an older one kept as a line, which needs all of it from home
 * (C2940): never a copy with nothing to play.
 */
import { sessionRecord } from "@/test-support/session-record"
import { beforeEach, expect, it, vi } from "vitest"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"
import { mapFileHostError } from "@/lib/intent/errors"
import { studyAgain } from "@/lib/study-sessions/again"
import { fromHomeAs } from "@/lib/study-sessions/at-home"
import { wholeStudySession } from "@/lib/study-sessions/older"
import { OLDER } from "@/lib/study-sessions/words"
import type { SessionRecord } from "@/lib/tenant"

const phone = vi.hoisted(
  (): { made: Array<unknown>; status: number; asked: Array<string> } => ({
    made: [],
    status: 200,
    asked: [],
  })
)
const SCENES = vi.hoisted(() => [
  { scene_name: "one", start_time: 0, duration: 5, ui: [] },
])

vi.mock("@/lib/home-link/sessions-read", () => ({
  askStudySession: (id: string): Promise<unknown> => {
    phone.asked.push(id)
    return Promise.resolve({
      kind: "answered",
      answer: {
        status: phone.status,
        body: JSON.stringify({ ...LINE, scenes: SCENES }),
      },
    })
  },
}))
vi.mock("@/lib/tenant/queries", () => ({
  sessionsRepository: {
    duplicate: (id: string): Promise<unknown> => {
      phone.made.push(id)
      return Promise.resolve(LINE)
    },
    create: (input: unknown): Promise<unknown> => {
      phone.made.push(input)
      return Promise.resolve(LINE)
    },
  },
}))

const PLAIN: SessionRecord = sessionRecord({
  id: "session-a",
  name: "Evening reading",
  status: "completed",
})
const LINE = fromHomeAs({ ...PLAIN }, { homeId: "home-a", isLine: true })
const whole = (session: SessionRecord): SessionRecord =>
  fromHomeAs({ ...session }, { homeId: "home-a", isLine: false })
const stays = (): Promise<boolean> => Promise.resolve(false)

beforeEach(() => {
  Object.assign(phone, { made: [], status: 200, asked: [] })
})

it("copies one it holds in its own store, and one kept whole from its plan", async () => {
  await studyAgain(PLAIN, wholeStudySession, stays)
  expect(phone.made).toEqual(["session-a"])
  await studyAgain(
    whole({ ...PLAIN, scenes: SCENES }),
    wholeStudySession,
    stays
  )
  expect(phone.made[1]).toMatchObject({
    name: "Evening reading (copy)",
    scenes: SCENES,
  })
  // One whole with no scenes, as home proposed it, is no older one.
  await studyAgain(whole(PLAIN), wholeStudySession, stays)
  expect(phone.made[2]).toMatchObject({ scenes: [] })
  expect(phone.asked).toEqual([])
})

it("reads an older one whole from home first, and makes nothing where home doesn't give it", async () => {
  await studyAgain(LINE, wholeStudySession, stays)
  expect(phone.asked).toEqual(["home-a"])
  expect(phone.made).toEqual([expect.objectContaining({ scenes: SCENES })])

  for (const [status, summary, retryable] of [
    [500, OLDER.notCopied("Evening reading"), true],
    [404, OLDER.gone, false],
  ] as const) {
    phone.status = status
    const failed: unknown = await studyAgain(
      LINE,
      wholeStudySession,
      stays
    ).catch((error: unknown) => error)
    expect(mapFileHostError(failed)).toMatchObject({ summary, retryable })
  }
  expect(phone.made).toHaveLength(1)
})

it("copies one that left for home while its page was open from the plan it was handed", async () => {
  await studyAgain({ ...PLAIN, scenes: SCENES }, wholeStudySession, () =>
    Promise.resolve(true)
  )
  expect(phone.made).toEqual([expect.objectContaining({ scenes: SCENES })])
  expect(phone.asked).toEqual([])
})

it("names no machinery", () => {
  for (const words of [
    ...strings(OLDER),
    OLDER.title(true),
    OLDER.title(false),
    OLDER.why(null),
    OLDER.why("Evening reading"),
    OLDER.notCopied("Evening reading"),
  ])
    expect(words).not.toMatch(MACHINERY)
})
