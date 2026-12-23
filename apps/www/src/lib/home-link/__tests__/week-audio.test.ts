/**
 * @vitest-environment node
 *
 * IA1 (#3997): a week's take leaves this phone only while home keeps its
 * recording for good. Home, in memory, says of each take what the server's
 * list does: its recording there, let go as its week closed (C560), or
 * nothing, as one put back from an older backup would.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { WeekAudio } from "@/lib/home-link/week-audio"
import { letGoWeek, questionWaits } from "@/lib/home-link/week-audio"
import { WEEK } from "@/lib/interview-week/__tests__/fixture"
import { wentAtHome } from "@/lib/interview-week/store"
import type { Take } from "@/lib/takes-desk"

const DUE = Date.parse(WEEK.due)
const AFTER = DUE + 60_000

const take = (
  id: string,
  item = "conflict",
  over: Partial<Take> = {}
): Take => ({
  id,
  line: `${WEEK.id}:${item}`,
  takenAt: DUE - 3_600_000,
  durationMs: 40_000,
  mimeType: "audio/webm",
  ...over,
})

type Said = "there" | "gone" | "unnamed"

type Over = {
  of?: WeekAudio["of"]
  closed?: boolean
  said?: Readonly<Record<string, Said>>
  holds?: ReadonlySet<string>
  now?: number
  /** Home's list names only the take asked for. */
  short?: boolean
  record?: number
  list?: number
  /** Home answers its list without saying whether a recording is there. */
  older?: boolean
  /** Home's list can't be read from this request on, counted from 1. */
  listFailsFrom?: number
  /** Called with how many requests home has had, before it answers. */
  onAsked?: (asked: number) => void
  keepsMark?: boolean
  /** This phone holds the take's week. */
  weekHeld?: boolean
  /** Home stops answering from this request on, counted from 0. */
  unansweredFrom?: number
  /** The shelf rejects, as a phone's storage can. */
  shelfFails?: "stored" | "letGo"
}

type Scene = {
  readonly run: () => Promise<void>
  /** What left the shelf, sorted. */
  readonly left: () => ReadonlyArray<string>
  readonly asked: Array<string>
  readonly storage: KeyedStorage
  /** Another launch: what home didn't name is forgotten. */
  readonly relaunch: () => void
}

/** One phone's desk, and home: its clock, and what it says of each take. */
function scene(takes: ReadonlyArray<Take>, over: Over = {}): Scene {
  const marked = new Set<string>()
  const shelf = new Set(takes.map(({ id }) => id))
  const asked: Array<string> = []
  const storage = inMemoryStorage()
  const passed = new Set<string>()
  const every = new Set(takes.map(({ id }) => id))
  const now = over.now ?? AFTER
  const send: HomeCall = (_method, path) => {
    asked.push(path)
    over.onAsked?.(asked.length)
    if (asked.length > (over.unansweredFrom ?? Number.POSITIVE_INFINITY))
      return Promise.reject(new Error("no answer"))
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
        ...(over.older === true
          ? {}
          : {
              playsBack: over.said?.[id] !== "gone",
              recordingLetGoAt: over.said?.[id] === "gone" ? WEEK.due : null,
            }),
      }))
    return Promise.resolve({
      status:
        asked.length >= (over.listFailsFrom ?? Number.POSITIVE_INFINITY)
          ? 500
          : (over.list ?? 200),
      body: JSON.stringify({ kinds: [], weeks: [], notes }),
    })
  }
  const audio: WeekAudio = {
    of: over.of ?? "interview",
    desk: {
      kept: () =>
        takes.map((each) =>
          marked.has(each.id) ? { ...each, onHome: true as const } : each
        ),
      stored: () =>
        over.shelfFails === "stored"
          ? Promise.reject(new Error("storage"))
          : Promise.resolve([...shelf]),
      letGo: (ids): Promise<void> => {
        if (over.shelfFails === "letGo")
          return Promise.reject(new Error("storage"))
        if (over.keepsMark === false) return Promise.resolve()
        for (const id of ids) {
          marked.add(id)
          shelf.delete(id)
        }
        return Promise.resolve()
      },
    },
    holds: () => over.holds ?? every,
    waitsFor:
      over.of === "rust-round"
        ? (): null => null
        : questionWaits(
            {
              weeks:
                over.weekHeld === false ? [] : [{ week: WEEK, sha256: "s" }],
              unread: [],
            },
            now
          ),
    storage,
    passed,
  }
  return {
    run: () => letGoWeek(audio, send),
    left: (): ReadonlyArray<string> =>
      takes
        .map(({ id }) => id)
        .filter((id) => !shelf.has(id))
        .sort(),
    asked,
    storage,
    relaunch: (): void => {
      passed.clear()
    },
  }
}

const THREE = [take("first"), take("middle"), take("latest")]
const LIST = "/voice-notes/kept?of=interview&note="

describe("IA1: an interview question's take", () => {
  it.each([false, true])(
    "leaves once its week closed and home names it, but for one between, whose recording home let go (list short: %s)",
    async (short) => {
      const on = scene(THREE, { said: { middle: "gone" }, short })
      await on.run()
      expect(on.left()).toEqual(["first", "latest"])
      expect(wentAtHome(on.storage).read()).toEqual(["middle"])
      // Home is asked nothing more of any, in this launch or another.
      on.asked.length = 0
      on.relaunch()
      await on.run()
      expect(on.asked).toEqual([])
    }
  )

  it("asks home for the list only after its record says the week closed", async () => {
    const on = scene(THREE)
    await on.run()
    expect(on.asked).toEqual([
      `/interview-weeks/${WEEK.id}/record`,
      `${LIST}first`,
    ])
  })

  it.each([
    ["the week is open here", { now: DUE - 60_000 }],
    ["only this phone's clock has it closed", { closed: false }],
    ["home doesn't answer its record", { record: 500 }],
  ])("stays while %s, home's list never asked", async (_why, over) => {
    const on = scene(THREE, over)
    await on.run()
    expect(on.left()).toEqual([])
    expect(on.asked.filter((path) => path.startsWith(LIST))).toEqual([])
  })
})

describe.each([
  ["an interview question's", "interview", "conflict"],
  ["an interview read's", "interview", "read:epic-2931"],
  ["a Rust Rounds ticket's", "rust-round", "QM-311"],
] as const)("IA1: %s take", (_what, of, item) => {
  const takes = [take("a", item), take("b", item)]

  it("leaves only as home, asked now, lists its recording: one home lost stays, asked about once a launch", async () => {
    const on = scene(takes, { of, said: { b: "unnamed" } })
    await on.run()
    expect(on.left()).toEqual(["a"])
    on.asked.length = 0
    await on.run()
    expect(on.asked).toEqual([])
    on.relaunch()
    await on.run()
    expect(on.asked.at(-1)).toBe(`/voice-notes/kept?of=${of}&note=b`)
    expect(on.left()).toEqual(["a"])
  })

  it.each([
    ["doesn't answer its list", { list: 500 }],
    ["has no such list", { list: 404 }],
    ["lists it without saying its recording is there", { older: true }],
  ])("stays when home %s, and is asked about again", async (_why, over) => {
    const on = scene(takes, { of, ...over })
    await on.run()
    expect(on.left()).toEqual([])
    on.asked.length = 0
    await on.run()
    expect(on.asked.length).toBeGreaterThan(0)
  })

  it("stays while home doesn't hold it under this pairing, and leaves once it does", async () => {
    const holds = new Set(["a"])
    const on = scene(takes, { of, holds })
    await on.run()
    expect(on.left()).toEqual(["a"])
    holds.add("b")
    await on.run()
    expect(on.left()).toEqual(["a", "b"])
  })

  it("is asked about again when this phone couldn't keep the mark, and has a removal cut short finished on home's word", async () => {
    const unkept = scene(takes, { of, keepsMark: false })
    await unkept.run()
    unkept.asked.length = 0
    await unkept.run()
    expect(unkept.asked.length).toBeGreaterThan(0)

    // Marked, its audio still here.
    const cut = [take("a", item, { onHome: true })]
    const finished = scene(cut, { of })
    await finished.run()
    expect(finished.left()).toEqual(["a"])
    const lost = scene(cut, { of, said: { a: "unnamed" } })
    await lost.run()
    expect(lost.left()).toEqual([])
  })

  it("stays when an older build marked it deleted as home let its recording go (#4229)", async () => {
    const on = scene([take("a", item, { onHome: true, deletedAt: AFTER })], {
      of,
    })
    await on.run()
    expect(on.left()).toEqual([])
    expect(on.asked).toEqual([])
  })

  it("fails no run, and stays, when this phone's shelf can't be read or written", async () => {
    for (const shelfFails of ["stored", "letGo"] as const) {
      const on = scene(takes, { of, shelfFails })
      await expect(on.run()).resolves.toBeUndefined()
      expect(on.left()).toEqual([])
    }
  })
})

it.each([
  ["its record", 0, []],
  ["its first list", 1, []],
  ["its second list", 2, ["first"]],
])(
  "lets go of what home had listed, and no more, when it stops answering at %s (IA3)",
  async (_what, unansweredFrom, left) => {
    const on = scene(THREE, { short: true, unansweredFrom })
    await expect(on.run()).rejects.toThrow("no answer")
    expect(on.left()).toEqual(left)
  }
)

it("asks home until it has spoken of every take, each older than its newest by name (IA3)", async () => {
  const many = Array.from({ length: 60 }, (_, i) =>
    take(`t${i}`, "read:epic-2931")
  )
  const on = scene(many, { short: true })
  await on.run()
  expect(on.left()).toHaveLength(60)
  expect(on.asked).toHaveLength(60)
  // All in one list: asked for once.
  const few = scene(many)
  await few.run()
  expect(few.left()).toHaveLength(60)
  expect(few.asked).toHaveLength(1)
})

it.each([
  [true, ["first", "latest"]],
  [false, []],
])(
  "asks home of a week this phone doesn't hold, whose takes leave only once it closed (closed: %s) (IA3)",
  async (closed, left) => {
    const on = scene(THREE, {
      weekHeld: false,
      closed,
      said: { middle: "gone" },
    })
    await on.run()
    expect(on.left()).toEqual(left)
    expect(on.asked[0]).toBe(`/interview-weeks/${WEEK.id}/record`)
  }
)

it("asks once a launch of a take home let go of when this phone can't note it", async () => {
  const on = scene(THREE, { said: { middle: "gone" }, short: true })
  on.storage.setItem = (): void => {
    throw new Error("full")
  }
  await on.run()
  on.asked.length = 0
  await on.run()
  expect(on.asked).toEqual([])
})

it("lets nothing go, and asks no more, once the pairing moves while home answers (IA3)", async () => {
  const holds = new Set(THREE.map(({ id }) => id))
  const on = scene(THREE, {
    short: true,
    holds,
    onAsked: (asked) => {
      // Unpaired as the second list is on its way.
      if (asked === 3) holds.clear()
    },
  })
  await on.run()
  expect(on.left()).toEqual(["first"])
  expect(on.asked).toHaveLength(3)
})

it("ends at the first list it can't read, keeping what left before (IA3)", async () => {
  const on = scene(THREE, { short: true, listFailsFrom: 3 })
  await on.run()
  expect(on.left()).toEqual(["first"])
  expect(on.asked).toHaveLength(3)
})
