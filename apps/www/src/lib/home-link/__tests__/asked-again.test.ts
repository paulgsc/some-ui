/**
 * @vitest-environment jsdom
 *
 * Nothing leaves this phone on what home once said, over the phone's own
 * stores and the drain (#4399): a written reflection and an ask for the next
 * scene leave only on what home answers in that run (LOA1), and what a list at
 * its cap lets go next is asked of home again before it can (AHD1). Home here
 * can be put back from an older copy that lacks everything, and then holds it,
 * holds other bytes, refuses it or doesn't answer.
 */
import { noAnswer } from "@/test-support/no-answer"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { jsonOf, sha256Hex } from "@some-ui/core-utils"
import type { Soundbite } from "@some-ui/soundbites"
import type { LensRecordExport } from "@some-ui/topik"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ASKED_AHEAD, launchAgain } from "@/lib/home-link/ask-ahead"
import type { DrainPorts } from "@/lib/home-link/drain"
import { drainHome } from "@/lib/home-link/drain"
import {
  lensGoing,
  letGoHeldPrompts,
  letGoHeldReflections,
  notesGoing,
  promptsGoing,
  reflectionsGoing,
} from "@/lib/home-link/going"
import { lensEntriesAtHome, lensKey } from "@/lib/home-link/lens-record"
import type { Pairing } from "@/lib/home-link/model"
import { notesAtHome, notesSaidAtHome } from "@/lib/home-link/notes"
import { notePairingScope, readSent } from "@/lib/home-link/sent"
import { NO_STUDIO } from "@/lib/home-link/studio-log"
import {
  leetypeNotes,
  LEETYPE_TAKES_MAX,
  leetypeNotesAtHome,
  phoneSpokenTakes,
} from "@/lib/leetype-takes"
import { sceneAsks } from "@/lib/scene-ask"
import { REFLECTION_LIMIT, reflections } from "@/lib/session-reflection"

const { LENS_RECORD_MAX } = await import("@some-ui/topik")

const link = vi.hoisted((): { pairing: Pairing } => ({
  pairing: { kind: "paired", id: "p1" },
}))
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  pairing: (): Pairing => link.pairing,
}))

const kept = vi.hoisted((): { bites: ReadonlyArray<Soundbite> } => ({
  bites: [],
}))
vi.mock("@/lib/soundbite-keeping", async (actual) => ({
  ...(await actual<object>()),
  soundbiteKeeping: (): unknown => ({
    store: { list: () => Promise.resolve(kept.bites) },
  }),
}))

type Says = "holds" | "other" | "refuses" | "fails" | "nothing"

/** Home, keeping what it is sent by its path; `held.clear()` puts it back from an older copy. */
function homeOf(): {
  send: HomeCall
  held: Map<string, string>
  asked: Array<string>
  says: { now: Says }
} {
  const held = new Map<string, string>()
  const asked: Array<string> = []
  const says: { now: Says } = { now: "holds" }
  const answerOf = async (path: string, text: string): Promise<unknown> => {
    const body = says.now === "other" ? { other: true } : jsonOf(text)
    if (path.startsWith("/routine/reflections/")) return { reflection: body }
    if (path.startsWith("/routine/prompts/")) return { prompt: body }
    if (path.startsWith("/korean/lens/")) return { entry: { body } }
    return { note: { sha256: await sha256Hex(JSON.stringify(body)) } }
  }
  return {
    held,
    asked,
    says,
    send: async (method, path, sent): Promise<HomeAnswer> => {
      if (says.now === "nothing") throw noAnswer()
      if (method === "GET") {
        const bites = [...held].filter(([at]) => at.includes("/soundbite/"))
        const notes = bites.map(([at, text]) => ({
          id: at.split("/").at(-1),
          note: jsonOf(text),
        }))
        return { status: 200, body: JSON.stringify({ notes }) }
      }
      asked.push(path)
      const text = typeof sent === "string" ? sent : ""
      if (says.now === "fails") return { status: 500, body: "" }
      if (says.now === "refuses") return { status: 422, body: "{}" }
      if (path.startsWith("/study-notes/") && (held.get(path) ?? text) !== text)
        return { status: 409, body: "{}" }
      if (says.now === "holds") held.set(path, text)
      return { status: 200, body: JSON.stringify(await answerOf(path, text)) }
    },
  }
}

const none = (): { going: Array<never>; onPhone: () => boolean } => ({
  going: [],
  onPhone: () => true,
})

/** One run of the drain under the pairing held now, over the phone's stores. */
async function run(send: HomeCall): Promise<void> {
  const under = link.pairing.kind === "paired" ? link.pairing.id : ""
  const ports: DrainPorts = {
    read: () => Promise.resolve({ local: [], kept: [], cached: [] }),
    sendRemovals: () => Promise.resolve(),
    logGoing: () => Promise.resolve([]),
    studioGoing: () => Promise.resolve(NO_STUDIO),
    reflectionsGoing: () => reflectionsGoing(under, localStorage),
    letGoHeld: letGoHeldReflections,
    promptsGoing,
    letGoHeldPrompts,
    sessionNotesGoing: none,
    letGoHeldSessionNotes: () => undefined,
    hunchesGoing: () => [],
    hunchesAnswered: () => undefined,
    notesGoing: () => notesGoing(under, localStorage),
    holdNotes: () => undefined,
    lensGoing: () => lensGoing(under, localStorage),
    koreanGoing: () => Promise.resolve(none()),
    pairing: under,
    stands: () => link.pairing.kind === "paired" && link.pairing.id === under,
    storage: localStorage,
  }
  await drainHome(send, ports).catch(() => undefined)
}

const pair = (id: string): void => {
  link.pairing = { kind: "paired", id }
}

const minute = (n: number): string =>
  new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString()

beforeEach(() => {
  localStorage.clear()
  // Read afresh: the last to stop listening drops what the store had read.
  reflections.subscribe(() => undefined)()
  launchAgain()
  pair("p1")
  kept.bites = []
  leetypeNotesAtHome(
    () => notesAtHome("leetype"),
    () => notesSaidAtHome("leetype")
  )
})

const line = (n: number): void => {
  reflections.keep({
    id: `r${String(n)}`,
    sessionId: "s1",
    createdAt: minute(n),
    atMs: null,
    body: { kind: "text", text: `line ${String(n)}` },
  })
}
const lines = (): Array<string> =>
  reflections
    .getSnapshot()
    .kept.map(({ id }) => id)
    .sort()

describe("a written reflection past the offline set (LOA1)", () => {
  const PATH = "/routine/reflections/r0"

  /** Home holds the first twenty, lost them, and one more is said. */
  async function lost(): Promise<ReturnType<typeof homeOf>> {
    const home = homeOf()
    for (let n = 0; n < REFLECTION_LIMIT; n += 1) line(n)
    await run(home.send)
    expect(home.held.has(PATH)).toBe(true)
    home.held.clear()
    line(REFLECTION_LIMIT)
    return home
  }

  it("leaves in the run that gives it back to a home that lost it", async () => {
    const home = await lost()
    await run(home.send)
    expect(home.held.has(PATH)).toBe(true)
    expect(lines()).not.toContain("r0")
    expect(lines()).toHaveLength(REFLECTION_LIMIT)
  })

  it.each(["other", "refuses", "nothing"] as const)(
    "stays while home says %s, and goes once home holds it",
    async (says) => {
      const home = await lost()
      home.says.now = says
      await run(home.send)
      await run(home.send)
      expect(home.held.has(PATH)).toBe(false)
      expect(lines()).toContain("r0")
      home.says.now = "holds"
      await run(home.send)
      expect(home.held.has(PATH)).toBe(true)
      expect(lines()).not.toContain("r0")
    }
  )

  it("stays where only another pairing's home held it", async () => {
    const home = await lost()
    pair("p2")
    home.says.now = "nothing"
    await run(home.send)
    expect(lines()).toContain("r0")
  })

  it.each([{ kind: "paired", id: "p2" }, { kind: "unpaired" }] as const)(
    "stays where the phone is $kind anew before the run ends",
    async (then) => {
      const home = await lost()
      await run(async (method, path, body) => {
        const answer = await home.send(method, path, body)
        if (path === PATH) link.pairing = then
        return answer
      })
      expect(home.held.has(PATH)).toBe(true)
      expect(lines()).toContain("r0")
    }
  )

  it("asks again only of what may leave", async () => {
    const home = await lost()
    home.asked.length = 0
    await run(home.send)
    expect(home.asked.sort()).toEqual([
      PATH,
      `/routine/reflections/r${String(REFLECTION_LIMIT)}`,
    ])
    home.asked.length = 0
    await run(home.send)
    expect(home.asked).toEqual([])
  })
})

describe("an ask for the next scene still here though home said it holds it (LOA1)", () => {
  const STAMP = "drama-20261201T071503120Z"
  const ASK = {
    stamp: STAMP,
    at: "2026-12-01T07:15:03.120Z",
    text: "Write the next scene.",
    notes: [],
  }

  it("leaves only once home, asked again, holds it", async () => {
    const home = homeOf()
    sceneAsks.ask(ASK)
    // The phone couldn't note that home holds it: the ask is here still.
    const before = localStorage.getItem("some-ui:scene-asks") ?? ""
    await run(home.send)
    localStorage.setItem("some-ui:scene-asks", before)
    expect(readSent(localStorage, "p1").prompts).toHaveProperty(STAMP)

    home.held.clear()
    home.says.now = "nothing"
    await run(home.send)
    expect(sceneAsks.kept()).toEqual([ASK])

    home.says.now = "holds"
    await run(home.send)
    expect(home.held.has(`/routine/prompts/${STAMP}`)).toBe(true)
    expect(sceneAsks.kept()).toEqual([{ stamp: STAMP, at: ASK.at, held: true }])
  })
})

describe("what a list at its cap lets go next (AHD1)", () => {
  type LensEntry = LensRecordExport["entries"][number]
  type List = {
    readonly name: string
    readonly max: number
    /** Fills the list with `n`, the first the oldest. */
    readonly fill: (n: number) => void
    /** The path home keeps the `n`th under. */
    readonly path: (n: number) => string
    /** Whether the `n`th counts as home's, so may leave. */
    readonly mayLeave: (n: number) => boolean
  }

  const entry = (n: number): LensEntry => ({
    session: "s1",
    line: `l${String(n)}`,
    closedAt: minute(n),
    cue: null,
    shownAt: minute(n),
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
  })
  const LISTS: ReadonlyArray<List> = [
    {
      name: "LeetType's answer notes",
      max: LEETYPE_TAKES_MAX,
      fill: (n): void => {
        const notes = Array.from({ length: n }, (_, i) => ({
          id: `n${String(i)}`,
          notedAt: i,
          take: null,
          file: "f",
          screen: "s",
          prompt: "p",
          rubric: [],
          ticks: [],
          typed: "words",
        }))
        // Newest first, as the list is kept.
        localStorage.setItem(
          "some-ui:leetype-take-notes",
          JSON.stringify(notes.reverse())
        )
      },
      path: (n) => `/study-notes/leetype/n${String(n)}`,
      mayLeave: (n) => notesAtHome("leetype")(`n${String(n)}`) === "held",
    },
    {
      name: "the grammar-lens entries",
      max: LENS_RECORD_MAX,
      fill: (n): void => {
        localStorage.setItem(
          "topik:lens-record",
          JSON.stringify({
            version: 1,
            entries: Array.from({ length: n }, (_, i) => entry(i)),
          })
        )
      },
      path: (n) => `/korean/lens/${lensKey(entry(n))}`,
      mayLeave: (n) => lensEntriesAtHome()(entry(n)) === "held",
    },
    {
      name: "the soundbites' records",
      max: 6,
      fill: (n): void => {
        kept.bites = Array.from({ length: n }, (_, i) => ({
          id: `b${String(i)}`,
          recordedAt: minute(i),
          durationMs: 4_000,
          mimeType: "audio/webm",
          bytes: 3,
          context: {
            source: "sessions",
            lastSessionAt: null,
            openSessions: 0,
            timeZone: "UTC",
          },
        }))
      },
      path: (n) => `/study-notes/soundbite/b${String(n)}`,
      mayLeave: (n) => notesAtHome("soundbite")(`b${String(n)}`) === "held",
    },
  ]

  describe.each(LISTS)("$name", ({ max, fill, path, mayLeave }) => {
    /** Home held the whole list, full, then lost it; the app starts again. */
    async function lost(): Promise<ReturnType<typeof homeOf>> {
      const home = homeOf()
      fill(max)
      await run(home.send)
      expect(home.held.size).toBe(max)
      home.held.clear()
      home.asked.length = 0
      launchAgain()
      return home
    }
    const AHEAD = Math.min(ASKED_AHEAD, max)

    it("is on home again before it leaves, asked once a launch and pairing", async () => {
      const home = await lost()
      await run(home.send)
      expect(home.asked.sort()).toEqual(
        Array.from({ length: AHEAD }, (_, n) => path(n)).sort()
      )
      expect(home.held.has(path(0))).toBe(true)
      expect(mayLeave(0)).toBe(true)
      home.asked.length = 0
      await run(home.send)
      expect(home.asked).toEqual([])
    })

    it("is asked again after a run home gave no answer to, going by home's last word meanwhile", async () => {
      const home = await lost()
      for (const says of ["nothing", "fails"] as const) {
        home.says.now = says
        await run(home.send)
        // Away from home a full list still takes a new one.
        expect(mayLeave(0)).toBe(true)
      }
      // Home answers the first two, then no more.
      home.says.now = "holds"
      let left = 2
      await run((method, path, body) => {
        if (method === "PUT" && left === 0) return Promise.reject(noAnswer())
        if (method === "PUT") left -= 1
        return home.send(method, path, body)
      })
      expect(home.held.has(path(0))).toBe(true)
      expect(home.held.has(path(2))).toBe(false)
      home.asked.length = 0
      await run(home.send)
      expect(home.asked.sort()).toEqual(
        Array.from({ length: AHEAD - 2 }, (_, n) => path(n + 2)).sort()
      )
    })

    it("is asked of a home put back, paired with again in the same launch", async () => {
      notePairingScope(localStorage, "p1", "home#me")
      const home = homeOf()
      fill(max)
      await run(home.send)
      launchAgain()
      await run(home.send)
      home.held.clear()
      home.asked.length = 0
      // The memory of what home held is carried to this pairing (MP1).
      notePairingScope(localStorage, "p2", "home#me")
      pair("p2")
      await run(home.send)
      expect(home.held.has(path(0))).toBe(true)
      expect(home.asked).toHaveLength(AHEAD)
    })

    it.each(["other", "refuses"] as const)(
      "may not leave while home says %s",
      async (says) => {
        const home = await lost()
        home.says.now = says
        await run(home.send)
        await run(home.send)
        expect(mayLeave(0)).toBe(false)
        home.says.now = "holds"
        await run(home.send)
        expect(home.held.has(path(0))).toBe(true)
        expect(mayLeave(0)).toBe(true)
      }
    )
  })

  it("is asked of nobody while the list has room for more than that", async () => {
    const home = homeOf()
    for (const { fill, max } of LISTS.slice(0, 2)) fill(max - ASKED_AHEAD)
    await run(home.send)
    launchAgain()
    home.asked.length = 0
    await run(home.send)
    expect(home.asked).toEqual([])
  })

  it("makes way for a note this build couldn't read only once home, asked again, holds it (UR1)", async () => {
    const [notes] = LISTS
    const home = homeOf()
    notes.fill(LEETYPE_TAKES_MAX)
    await run(home.send)
    // An older build noted one it couldn't read, which home had, and lost.
    const back = { ...leetypeNotes()[0], id: "back", notedAt: 1_000 }
    localStorage.setItem(
      "some-ui:leetype-take-notes:unread",
      JSON.stringify({ copies: 0, rows: [back] })
    )
    const ids = (): ReadonlyArray<string> => leetypeNotes().map(({ id }) => id)
    home.held.clear()
    launchAgain()
    expect(ids()).toContain("n0")
    expect(ids()).not.toContain("back")
    home.says.now = "nothing"
    await run(home.send)
    expect(ids()).toContain("n0")

    home.says.now = "holds"
    await run(home.send)
    expect(ids()).toContain("back")
    expect(ids()).not.toContain("n0")
    expect(home.held.has(notes.path(0))).toBe(true)
    expect(ids()).toHaveLength(LEETYPE_TAKES_MAX)
    // Home held it before it was lost there: it goes again as any other.
    await run(home.send)
    expect(home.held.has("/study-notes/leetype/back")).toBe(true)
  })

  it("is what a new answer note then takes the place of", async () => {
    const home = homeOf()
    const [notes] = LISTS
    notes.fill(LEETYPE_TAKES_MAX)
    await run(home.send)
    home.held.clear()
    launchAgain()
    await run(home.send)
    const isKept = phoneSpokenTakes().note({
      take: null,
      file: "f",
      screen: "s",
      prompt: "p",
      rubric: [],
      ticks: [],
      typed: "new",
    })
    expect(isKept).toBe(true)
    expect(leetypeNotes().map(({ id }) => id)).not.toContain("n0")
    expect(home.held.has("/study-notes/leetype/n0")).toBe(true)
  })

  it("is known as not home's before the next is asked, so a note kept just then takes another's place", async () => {
    const home = homeOf()
    const [notes] = LISTS
    notes.fill(LEETYPE_TAKES_MAX)
    await run(home.send)
    home.held.clear()
    launchAgain()
    await run((method, path, body) => {
      if (path === notes.path(0))
        return Promise.resolve({ status: 422, body: "{}" })
      if (path === notes.path(1)) expect(notes.mayLeave(0)).toBe(false)
      return home.send(method, path, body)
    })
    expect(notes.mayLeave(0)).toBe(false)
    expect(notes.mayLeave(1)).toBe(true)
  })

  it("is asked of the lens record as near its cap as it is, entries this build can't read among it", async () => {
    const home = homeOf()
    const [, lens] = LISTS
    lens.fill(LENS_RECORD_MAX - ASKED_AHEAD)
    const stored: unknown = JSON.parse(
      localStorage.getItem("topik:lens-record") ?? "null"
    )
    const entries: unknown = Reflect.get(Object(stored), "entries")
    localStorage.setItem(
      "topik:lens-record",
      JSON.stringify({
        version: 1,
        entries: [
          ...(Array.isArray(entries) ? entries : []),
          ...Array.from({ length: ASKED_AHEAD }, () => ({ newer: true })),
        ],
      })
    )
    await run(home.send)
    home.held.clear()
    launchAgain()
    await run(home.send)
    expect(home.held.size).toBe(ASKED_AHEAD)
    expect(home.held.has(lens.path(0))).toBe(true)
  })

  it("holds a soundbite's record home has with other marks on it", async () => {
    const home = homeOf()
    const [, , bites] = LISTS
    bites.fill(6)
    await run(home.send)
    kept.bites = kept.bites.map((bite) => ({ ...bite, onHome: true }))
    launchAgain()
    let reads = 0
    await run((method, path, body) => {
      if (method === "GET") reads += 1
      return home.send(method, path, body)
    })
    expect(reads).toBe(1)
    expect(bites.mayLeave(0)).toBe(true)
  })
})
