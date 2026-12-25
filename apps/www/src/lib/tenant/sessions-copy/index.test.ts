/**
 * The phone's copy names each create's id (`copySessionsTo`), so a create
 * whose answer was lost is found by that id, or sent again under it, and
 * makes one session on a home that creates once per id
 * (paulgsc/server#432); a home that mints its own still gets no duplicate,
 * by the content match the browser's transfer uses. A copy is dated by when
 * the phone made it (paulgsc/server#630).
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { FileHostResponseError } from "@/lib/file-host-config/client"
import { forgetCopies, RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import {
  confirmHeld,
  copySessionsTo,
  emptyHeldReport,
} from "@/lib/tenant/sessions-copy"
import type {
  CreateSessionInput,
  SessionsStore,
  UpdateSessionInput,
} from "@/lib/tenant/sessions-repository"
import type { SessionRecord } from "@/lib/tenant/types"

const SESSION = {
  id: "local-1",
  name: "Korean review",
  status: "scheduled",
  activities: [],
  scenes: [],
  layoutMode: "basic",
  totalDurationMs: 600_000,
  createdAt: "2026-10-14T09:00:00.000Z",
  updatedAt: "2026-10-14T09:00:00.000Z",
} satisfies SessionRecord

type Home = SessionsStore & {
  held: Map<string, SessionRecord>
  creates: Array<string | undefined>
  lists: number
}

/** The moment a home that dates its own copies made them. */
const ARRIVED = "2026-11-01T12:00:00+00:00"

/**
 * Home's sessions. `named` takes the create's id as file_host does since
 * #432 (once per id); otherwise home mints its own, as before it. `lose`
 * answers nothing to the next `lose` creates, after making them; `drop`
 * answers nothing to the next `drop`, and makes none. `dates` keeps the
 * create's `createdAt`, as file_host does since #630; otherwise a copy is
 * dated `ARRIVED`.
 */
function home({
  named,
  lose = 0,
  drop = 0,
  dates = true,
}: {
  named: boolean
  lose?: number
  drop?: number
  dates?: boolean
}): Home {
  const held = new Map<string, SessionRecord>()
  const creates: Array<string | undefined> = []
  let minted = 0
  let losing = lose
  let dropping = drop
  const store: Home = {
    held,
    creates,
    lists: 0,
    list: () => {
      store.lists += 1
      return Promise.resolve([...held.values()])
    },
    get: (id) => Promise.resolve(held.get(id) ?? null),
    create: (input: CreateSessionInput) => {
      creates.push(input.id)
      if (dropping > 0) {
        dropping -= 1
        return Promise.reject(new TypeError("Failed to fetch"))
      }
      const id = named && input.id !== undefined ? input.id : `home-${++minted}`
      const record = held.get(id) ?? {
        ...SESSION,
        ...input,
        id,
        status: "draft" as const,
        createdAt: dates ? (input.createdAt ?? ARRIVED) : ARRIVED,
      }
      held.set(id, record)
      if (losing > 0) {
        losing -= 1
        return Promise.reject(new TypeError("Failed to fetch"))
      }
      return Promise.resolve(record)
    },
    update: (id: string, patch: UpdateSessionInput) => {
      const record = { ...(held.get(id) ?? SESSION), ...patch, id }
      held.set(id, record)
      return Promise.resolve(record)
    },
    remove: () => Promise.resolve(),
    removeMany: () => Promise.resolve(),
    updateStatusMany: () => Promise.resolve([]),
    duplicate: () => Promise.reject(new Error("not in a copy")),
  }
  return store
}

describe("a phone's copy names each create's id", () => {
  it("creates under an id it names", async () => {
    const there = home({ named: true })
    await copySessionsTo([SESSION], there, inMemoryStorage())
    expect(there.creates).toEqual([expect.stringMatching(/^session-/)])
    expect([...there.held.keys()]).toEqual(there.creates)
  })

  it("finds a create whose answer was lost by its id, and makes one session", async () => {
    const there = home({ named: true, lose: 1 })
    const receipt = inMemoryStorage()
    const lost = await copySessionsTo([SESSION], there, receipt)
    expect(lost.outcome.kind).toBe("partial")
    const again = await copySessionsTo([SESSION], there, receipt)
    expect(again.outcome).toEqual({ kind: "copied", copied: 1 })
    expect(there.creates).toHaveLength(1)
    expect(there.lists).toBe(0)
    expect([...there.held.values()]).toMatchObject([{ status: "scheduled" }])
  })

  it("sends a lost create again under the same id", async () => {
    const there = home({ named: true, lose: 1 })
    const receipt = inMemoryStorage()
    await copySessionsTo([SESSION], there, receipt)
    there.held.clear()
    await copySessionsTo([SESSION], there, receipt)
    expect(there.creates).toHaveLength(2)
    expect(there.creates[1]).toBe(there.creates[0])
    expect(there.held.size).toBe(1)
  })

  it("makes no duplicate on a home that mints its own ids", async () => {
    const there = home({ named: false, lose: 1 })
    const receipt = inMemoryStorage()
    await copySessionsTo([SESSION], there, receipt)
    const again = await copySessionsTo([SESSION], there, receipt)
    expect(again.outcome).toEqual({ kind: "copied", copied: 1 })
    expect(there.creates).toHaveLength(1)
    expect(there.held.size).toBe(1)
  })

  it("never takes another session's named id for its own by content", async () => {
    const there = home({ named: true, lose: 1 })
    const receipt = inMemoryStorage()
    const twin = { ...SESSION, id: "local-2" }
    await copySessionsTo([SESSION], there, receipt)
    // The twin's create never landed: home holds only the first's, by its id.
    const dropping = home({ named: true, drop: 1 })
    await copySessionsTo([twin], { ...there, create: dropping.create }, receipt)
    expect(there.held.size).toBe(1)
    await copySessionsTo([twin, SESSION], there, receipt)
    // The twin made its own, under the id it named; the first kept its own.
    expect(there.held.size).toBe(2)
    expect(there.lists).toBe(1)
  })

  it("never adopts the copy of a session that left this device, whatever its plan", async () => {
    const there = home({ named: true })
    const receipt = inMemoryStorage()
    await copySessionsTo([SESSION], there, receipt)
    const left = [...there.held.values()]
    forgetCopies([SESSION.id], receipt)
    // A new session with the same plan, made later, whose create never landed.
    const later = {
      ...SESSION,
      id: "local-2",
      createdAt: "2026-10-15T09:00:00.000Z",
    }
    const dropping = home({ named: true, drop: 1 })
    await copySessionsTo(
      [later],
      { ...there, create: dropping.create },
      receipt
    )
    await copySessionsTo([later], there, receipt)
    // It made its own; the copy of the one that left is as it was.
    expect(there.held.size).toBe(2)
    expect(there.held.get(left[0].id)).toEqual(left[0])
  })

  /** A session under an id every store takes, as the phone mints them. */
  const OWN = { ...SESSION, id: "session-0123456789abcdef" }

  it("keeps the session's own id on home (C2875)", async () => {
    const there = home({ named: true })
    const receipt = inMemoryStorage()
    await copySessionsTo([OWN], there, receipt)
    expect([...there.held.keys()]).toEqual([OWN.id])
    await copySessionsTo([OWN], there, receipt)
    expect(there.creates).toEqual([OWN.id])
  })

  it("leaves a session copied before under another id where it is", async () => {
    const receipt = inMemoryStorage()
    receipt.setItem(
      RECEIPT_KEY,
      JSON.stringify({
        [OWN.id]: [
          { remoteId: "session-made-by-an-older-build", complete: true },
        ],
      })
    )
    const there = home({ named: true })
    const before = { ...OWN, id: "session-made-by-an-older-build" }
    there.held.set(before.id, before)
    const again = await copySessionsTo([OWN], there, receipt)
    expect(again.alreadyThere).toBe(1)
    expect(there.creates).toEqual([])
    expect([...there.held.keys()]).toEqual([before.id])
  })

  it("names a fresh id at once where another account holds the session's own", async () => {
    const there = home({ named: true })
    const { create } = there
    there.create = (input): Promise<SessionRecord> => {
      if (input.id !== OWN.id) return create(input)
      there.creates.push(input.id)
      return Promise.reject(new FileHostResponseError(409, "/sessions", null))
    }
    const receipt = inMemoryStorage()
    const { outcome } = await copySessionsTo([OWN], there, receipt)
    expect(outcome).toEqual({ kind: "copied", copied: 1 })
    expect(there.creates).toEqual([OWN.id, expect.stringMatching(/^session-/)])
    expect([...there.held.keys()]).toEqual([there.creates[1]])
    await copySessionsTo([OWN], there, receipt)
    expect(there.creates).toHaveLength(2)
  })

  const MINE: SessionRecord = {
    ...OWN,
    status: "completed",
    completedAt: "2026-10-14T20:00:00.000Z",
    finalElapsedMs: 100_000,
  }

  it.each([
    [
      "finished otherwise",
      { status: "completed", completedAt: "2026-10-14T10:00:00.000Z" },
    ],
    ["let go unfinished", { status: "active", name: "Edited there" }],
    [
      "still a draft, its plan changed",
      { status: "draft", name: "Edited there" },
    ],
  ] as const)(
    "never writes over another phone's session under the same id, %s",
    async (_, change) => {
      for (const attempts of [
        [],
        [{ remoteId: null, complete: false, named: OWN.id }],
      ]) {
        const there = home({ named: true })
        const theirs = { ...OWN, ...change }
        there.held.set(OWN.id, theirs)
        const receipt = inMemoryStorage()
        receipt.setItem(RECEIPT_KEY, JSON.stringify({ [OWN.id]: attempts }))
        await copySessionsTo([MINE], there, receipt)
        await copySessionsTo([MINE], there, receipt)
        expect(there.held.get(OWN.id)).toEqual(theirs)
        expect(there.held.size).toBe(2)
        const [, mine] = [...there.held.values()]
        expect(mine).toMatchObject({ name: OWN.name, status: "completed" })
      }
    }
  )

  it("copies again one changed here since a create whose answer was lost", async () => {
    const there = home({ named: true, lose: 1 })
    const receipt = inMemoryStorage()
    await copySessionsTo([MINE], there, receipt)
    const renamed = { ...MINE, name: "Renamed" }
    for (let runs = 0; runs < 3; runs++)
      await copySessionsTo([renamed], there, receipt)
    // The draft that create made stays, unfinished: no screen shows it.
    expect(
      [...there.held.values()].map(({ name, status }) => [name, status])
    ).toEqual([
      [OWN.name, "draft"],
      ["Renamed", "completed"],
    ])
  })

  it("leaves the draft its unanswered create made once another phone changes it, after the plan", async () => {
    const there = home({ named: true })
    const ahead = { ...OWN, id: "session-ahead-0123456789", name: "Ahead" }
    there.held.set(ahead.id, { ...ahead, status: "draft" })
    there.held.set(OWN.id, { ...OWN, status: "draft" })
    const theirs = { ...OWN, status: "active", name: "Edited there" } as const
    const { update } = there
    there.update = (id, patch): Promise<SessionRecord> => {
      if (id === ahead.id) there.held.set(OWN.id, theirs)
      return update(id, patch)
    }
    const receipt = inMemoryStorage()
    receipt.setItem(
      RECEIPT_KEY,
      JSON.stringify({
        [ahead.id]: [{ remoteId: ahead.id, complete: false }],
        [OWN.id]: [{ remoteId: null, complete: false, named: OWN.id }],
      })
    )
    await copySessionsTo([ahead, MINE], there, receipt)
    expect(there.held.get(OWN.id)).toEqual(theirs)
    expect(there.held.size).toBe(3)
  })

  it("asks once and no more on any other refusal", async () => {
    const there = home({ named: true })
    there.create = (input): Promise<SessionRecord> => {
      there.creates.push(input.id)
      return Promise.reject(new FileHostResponseError(422, "/sessions", null))
    }
    const { outcome } = await copySessionsTo([OWN], there, inMemoryStorage())
    expect(outcome.kind).toBe("partial")
    expect(there.creates).toEqual([OWN.id])
  })
})

describe("SCF1: a copy never writes over another phone's finish of the same session", () => {
  const COPY = "session-made-from-one-backup"
  const finishedAt = (hour: number, finalElapsedMs: number): SessionRecord => ({
    ...SESSION,
    status: "completed",
    completedAt: `2026-10-14T${String(hour)}:00:00.000Z`,
    finalElapsedMs,
  })
  const MINE = finishedAt(20, 100_000)
  /** Home holding `there`, and the receipt this phone's session has. */
  const world = (
    there: SessionRecord,
    copies: ReadonlyArray<unknown>
  ): [Home, ReturnType<typeof inMemoryStorage>] => {
    const at = home({ named: true })
    at.held.set(there.id, there)
    const receipt = inMemoryStorage()
    receipt.setItem(RECEIPT_KEY, JSON.stringify({ [SESSION.id]: copies }))
    return [at, receipt]
  }

  const FOUND = [
    [
      "the id an unanswered create named",
      [{ remoteId: null, complete: false, named: COPY }],
    ],
    ["a complete copy", [{ remoteId: COPY, complete: true }]],
    ["a copy never finished", [{ remoteId: COPY, complete: false }]],
    [
      "its content, after a create that never landed",
      [{ remoteId: null, complete: false, named: "session-fresh-0123456789" }],
    ],
  ] as const

  const OTHERWISE = [
    ["finished at another time, as long", finishedAt(10, 100_000)],
    ["finished at the same time, longer", finishedAt(20, 500_000)],
    ["finished at another time, longer", finishedAt(10, 500_000)],
  ] as const

  it.each(
    FOUND.flatMap(([found, copies]) =>
      OTHERWISE.map(([how, there]) => [found, how, copies, there] as const)
    )
  )("found as %s, %s", async (_found, _how, copies, finished) => {
    const theirs = { ...finished, id: COPY }
    const [there, receipt] = world(theirs, copies)
    for (let runs = 0; runs < 3; runs++)
      await copySessionsTo([MINE], there, receipt)
    expect(there.held.get(COPY)).toEqual(theirs)
    const [, mine, ...more] = [...there.held.values()]
    expect(mine).toMatchObject({
      completedAt: MINE.completedAt,
      finalElapsedMs: MINE.finalElapsedMs,
    })
    expect(more).toEqual([])
    const report = emptyHeldReport()
    await confirmHeld([MINE], there, report, receipt)
    expect(report.held).toEqual([SESSION.id])
  })

  it.each(FOUND)(
    "that reached home after the plan, found as %s",
    async (_, copies) => {
      const theirs = { ...finishedAt(10, 500_000), id: COPY }
      const [there, receipt] = world({ ...SESSION, id: COPY }, copies)
      // One queued ahead of it: the other phone finishes while it is copied.
      const ahead = { ...SESSION, id: "local-ahead", name: "Ahead" }
      there.held.set("home-ahead", { ...ahead, id: "home-ahead" })
      receipt.setItem(
        RECEIPT_KEY,
        JSON.stringify({
          [SESSION.id]: copies,
          [ahead.id]: [{ remoteId: "home-ahead", complete: false }],
        })
      )
      const { update } = there
      there.update = (id, patch): Promise<SessionRecord> => {
        if (id === "home-ahead") there.held.set(COPY, theirs)
        return update(id, patch)
      }
      for (let runs = 0; runs < 2; runs++)
        await copySessionsTo([ahead, MINE], there, receipt)
      expect(there.held.get(COPY)).toEqual(theirs)
      expect(there.held.size).toBe(3)
      const report = emptyHeldReport()
      await confirmHeld([MINE], there, report, receipt)
      expect(report.held).toEqual([SESSION.id])
    }
  )

  // What only an unanswered create's id finds is its own while still as that
  // create made it (C2875's cases below), so it is not among these.
  it.each(FOUND.slice(1))(
    "still catches up its own finish, found as %s",
    async (_, copies) => {
      const [there, receipt] = world({ ...MINE, id: COPY }, copies)
      const now = { ...MINE, totalDurationMs: 700_000 }
      await copySessionsTo([now], there, receipt)
      expect([...there.held.values()]).toEqual([{ ...now, id: COPY }])
    }
  )
})

describe("SCF2: a session offered again, whose last copy left the account", () => {
  const GONE = { remoteId: "home-deleted", complete: true }
  const run = async (
    copies: ReadonlyArray<unknown>,
    offered?: ReadonlySet<string>
  ): Promise<number> => {
    const there = home({ named: true })
    there.held.set("home-half", { ...SESSION, id: "home-half", name: "Half" })
    const receipt = inMemoryStorage()
    receipt.setItem(RECEIPT_KEY, JSON.stringify({ [SESSION.id]: copies }))
    const { outcome } = await copySessionsTo([SESSION], there, receipt, offered)
    expect(outcome.kind).toBe("copied")
    return outcome.kind === "copied" ? outcome.copied : -1
  }

  it("sends nothing, though any other session is copied again", async () => {
    expect(await run([GONE], new Set([SESSION.id]))).toBe(0)
    expect(await run([GONE], new Set(["another"]))).toBe(1)
    expect(await run([GONE])).toBe(1)
  })

  it("still finishes a copy left half made", async () => {
    const half = { remoteId: "home-half", complete: false }
    expect(await run([half, GONE], new Set([SESSION.id]))).toBe(1)
  })
})

describe("SCF1: a session not finished here whose copy finished in the account", () => {
  it("leaves the finish, and copies this one beside it once", async () => {
    const there = home({ named: true })
    const receipt = inMemoryStorage()
    await copySessionsTo([SESSION], there, receipt)
    const [id] = [...there.held.keys()]
    const finished: SessionRecord = {
      ...there.held.get(id)!,
      status: "completed",
      completedAt: "2026-10-14T10:00:00.000Z",
      finalElapsedMs: 500_000,
    }
    there.held.set(id, finished)
    for (let runs = 0; runs < 3; runs++)
      await copySessionsTo([SESSION], there, receipt)
    expect(there.held.get(id)).toEqual(finished)
    expect(there.held.size).toBe(2)
  })
})

describe("a copy is dated by when the phone made it", () => {
  it("sends the phone's createdAt, and home's copy is held as it is", async () => {
    const there = home({ named: true })
    const receipt = inMemoryStorage()
    await copySessionsTo([SESSION], there, receipt)
    expect([...there.held.values()]).toMatchObject([
      { createdAt: SESSION.createdAt },
    ])
    const report = emptyHeldReport()
    await confirmHeld([SESSION], there, report, receipt)
    expect(report.held).toEqual([SESSION.id])
  })

  it("dates a copy home made on arrival, so it is then held", async () => {
    const there = home({ named: true, dates: false })
    const receipt = inMemoryStorage()
    await copySessionsTo([SESSION], there, receipt)
    const before = emptyHeldReport()
    await confirmHeld([SESSION], there, before, receipt)
    expect(before.differs).toEqual([SESSION.id])

    const again = await copySessionsTo([SESSION], there, receipt)
    expect(again.outcome).toEqual({ kind: "copied", copied: 1 })
    expect(there.creates).toHaveLength(1)
    expect([...there.held.values()]).toMatchObject([
      { createdAt: SESSION.createdAt },
    ])
    const after = emptyHeldReport()
    await confirmHeld([SESSION], there, after, receipt)
    expect(after.held).toEqual([SESSION.id])
  })
})
