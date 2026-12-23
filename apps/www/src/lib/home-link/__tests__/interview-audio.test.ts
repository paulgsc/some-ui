/**
 * @vitest-environment node
 *
 * IA1 (#3997): a take of the interview week leaves this phone only while home
 * keeps its recording for good. Home, in memory, lets go of each question's
 * middle recordings as a week becomes final, as the server does (C560).
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { QuestionAudio } from "@/lib/home-link/interview-audio"
import { letGoQuestions, mayLeave } from "@/lib/home-link/interview-audio"
import { WEEK } from "@/lib/interview-week/__tests__/fixture"
import type { InterviewsHeld } from "@/lib/interview-week/store"
import { settledWeeks } from "@/lib/interview-week/store"
import type { Take } from "@/lib/takes-desk"

const DUE = Date.parse(WEEK.due)
const AFTER = DUE + 60_000

const take = (id: string, item = "conflict", minute = 0): Take => ({
  id,
  line: `${WEEK.id}:${item}`,
  takenAt: DUE - 3_600_000 + minute * 60_000,
  durationMs: 40_000,
  mimeType: "audio/webm",
})

type Said = "there" | "gone" | "unnamed"

/** One phone's desk, and home: its clock, and what it says of each take. */
function scene(
  takes: ReadonlyArray<Take>,
  over: {
    closed?: boolean
    said?: Readonly<Record<string, Said>>
    holds?: ReadonlySet<string>
    now?: number
    /** Home's list names only the take asked for. */
    short?: boolean
    record?: number
    list?: number
    keepsMark?: boolean
  } = {}
): {
  run: () => Promise<void>
  left: () => ReadonlyArray<string>
  asked: Array<string>
  storage: KeyedStorage
} {
  const away = new Set<string>()
  const asked: Array<string> = []
  const storage = inMemoryStorage()
  const send: HomeCall = (_method, path) => {
    asked.push(path)
    if (path.endsWith("/record")) {
      return Promise.resolve({
        status: over.record ?? 200,
        body: JSON.stringify({ closed: over.closed ?? true }),
      })
    }
    const named = new URLSearchParams(path.split("?")[1]).get("note")
    const notes = takes
      .filter(({ id }) => over.short !== true || id === named)
      .filter(({ id }) => (over.said?.[id] ?? "there") !== "unnamed")
      .map(({ id }) => ({
        id,
        recordedAt: WEEK.opens,
        storedAt: WEEK.opens,
        size: 1,
        setAsideAt: null,
        playsBack: over.said?.[id] !== "gone",
        recordingLetGoAt: over.said?.[id] === "gone" ? WEEK.due : null,
        usedBy: [],
      }))
    return Promise.resolve({
      status: over.list ?? 200,
      body: JSON.stringify({ kinds: [], weeks: [], notes }),
    })
  }
  const weeks: InterviewsHeld = {
    weeks: [{ week: WEEK, sha256: "s" }],
    unread: [],
  }
  const audio: QuestionAudio = {
    desk: {
      kept: () =>
        takes.map((each) =>
          away.has(each.id) ? { ...each, onHome: true as const } : each
        ),
      letGo: (ids): Promise<void> => {
        if (over.keepsMark !== false) for (const id of ids) away.add(id)
        return Promise.resolve()
      },
    },
    holds: over.holds ?? new Set(takes.map(({ id }) => id)),
    weeks,
    storage,
    now: over.now ?? AFTER,
  }
  return {
    run: () => letGoQuestions(audio, send),
    left: () => [...away].sort(),
    asked,
    storage,
  }
}

const THREE = [
  take("first", "conflict", 0),
  take("middle", "conflict", 1),
  take("latest", "conflict", 2),
]

describe("IA1: a question's take leaves only while home keeps it for good", () => {
  it.each([false, true])(
    "keeps the take between, whose recording home let go, and lets the others go (list short: %s)",
    async (short) => {
      const on = scene(THREE, { said: { middle: "gone" }, short })
      await on.run()
      expect(on.left()).toEqual(["first", "latest"])
      expect(settledWeeks(on.storage).read()).toEqual([WEEK.id])
      // Home is asked nothing more of that week.
      on.asked.length = 0
      await on.run()
      expect(on.asked).toEqual([])
    }
  )

  it("asks home for the list only after its record says the week closed", async () => {
    const on = scene(THREE)
    await on.run()
    expect(on.asked[0]).toBe(`/interview-weeks/${WEEK.id}/record`)
    expect(on.asked[1]).toMatch(/^\/voice-notes\/kept\?of=interview&note=/)
  })

  it.each([
    ["the week is open", { now: DUE - 60_000 }],
    ["only this phone's clock has it closed", { closed: false }],
    ["home doesn't answer its record", { record: 500 }],
    ["home doesn't answer its list", { list: 500 }],
    ["home is too old to list them", { list: 404 }],
  ])("lets nothing go while %s, and asks again", async (_why, over) => {
    const on = scene(THREE, over)
    await on.run()
    expect(on.left()).toEqual([])
    expect(settledWeeks(on.storage).read()).toEqual([])
  })

  it("keeps a take home doesn't name, and one home doesn't hold yet, which leaves the week unsettled", async () => {
    const unnamed = scene(THREE, { said: { latest: "unnamed" } })
    await unnamed.run()
    expect(unnamed.left()).toEqual(["first", "middle"])

    const going = scene(THREE, {
      holds: new Set(["first", "middle"]),
      said: { latest: "unnamed" },
    })
    await going.run()
    expect(going.left()).toEqual(["first", "middle"])
    expect(settledWeeks(going.storage).read()).toEqual([])
  })

  it("leaves the week unsettled for a take home names and this phone hasn't heard it holds, and lets it go later", async () => {
    const holds = new Set(["first", "middle"])
    const on = scene(THREE, { holds })
    await on.run()
    expect(on.left()).toEqual(["first", "middle"])
    expect(settledWeeks(on.storage).read()).toEqual([])
    holds.add("latest")
    await on.run()
    expect(on.left()).toEqual(["first", "latest", "middle"])
    expect(settledWeeks(on.storage).read()).toEqual([WEEK.id])
  })

  it("asks again when this phone couldn't keep the mark", async () => {
    const on = scene(THREE, { keepsMark: false })
    await on.run()
    expect(settledWeeks(on.storage).read()).toEqual([])
  })
})

describe("IA1: a read's take", () => {
  it("leaves once home holds it, whatever its week, and is never asked about", async () => {
    const reads = [take("r1", "read:home-first"), take("r2", "read:close")]
    expect([
      ...mayLeave([...reads, ...THREE], new Set(["r1", "first"])),
    ]).toEqual(["r1"])
    // A take marked as gone, its removal cut short, is tried again.
    const marked = { ...THREE[0], onHome: true as const }
    expect([...mayLeave([marked], new Set(["first"]))]).toEqual(["first"])
    // One an older build marked deleted as home let its recording go (#4229)
    // may be the last copy.
    const deleted = { ...marked, deletedAt: AFTER }
    expect([...mayLeave([deleted], new Set(["first"]))]).toEqual([])
    const on = scene(reads)
    await on.run()
    expect(on.asked).toEqual([])
    expect(on.left()).toEqual([])
  })
})
