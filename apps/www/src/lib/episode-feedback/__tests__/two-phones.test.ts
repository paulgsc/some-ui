/**
 * @vitest-environment node
 *
 * EN1 (#4269): episode notes, two phones and one home. Each phone has its own
 * notes, storage and link, and sends through the real send
 * (`lib/home-link/episode-notes`); home answers as paulgsc/server's
 * `episode_notes` does: a note is kept once, and listed by feed, without it.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it } from "vitest"

import { orderings } from "@/lib/clock/__tests__/world"
import type { Note } from "@/lib/episode-feedback"
import { NoteSchema } from "@/lib/episode-feedback"
import { everyNote } from "@/lib/episode-feedback/home"
import { notesCopy, unshownOn } from "@/lib/episode-feedback/home-notes"
import type { Feed } from "@/lib/feeds"
import { COPIES } from "@/lib/home-link/copy-keys"
import { sendEpisodeNotes } from "@/lib/home-link/episode-notes"
import type { ReadEnd } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import type { Asked } from "@/lib/home-link/while-busy"

/** Home: its notes by id, and the feeds an older one keeps none on. */
let kept: Map<string, Note & { storedAt: string }>
let notYet: Set<string>
/** What a later build left on the calls, in words this one lacks. */
let laterBuilds: Array<object>
beforeEach(() => {
  kept = new Map()
  notYet = new Set()
  laterBuilds = []
})

const home: HomeCall = (method, path, body) => {
  const [, , feed = "", , id] = path.split("/")
  const answer = (
    status: number,
    value: unknown
  ): Promise<{ status: number; body: string }> =>
    Promise.resolve({ status, body: JSON.stringify(value) })
  if (notYet.has(feed)) return answer(404, {})
  if (method === "GET")
    return answer(200, {
      notes: [...kept.values()]
        .filter((note) => note.feed === feed)
        .map<object>(({ feed: _listed, take, ...note }) => ({
          ...note,
          take: take ?? null,
        }))
        .concat(feed === "call" ? laterBuilds : []),
    })
  const note = NoteSchema.parse(JSON.parse(String(body)))
  const change = kept.has(String(id)) ? "unchanged" : "added"
  if (change === "added")
    kept.set(note.id, { ...note, storedAt: "2026-12-23T18:00:00.000Z" })
  return answer(200, { change, note })
}

const note = (id: string, minute = 0, feed: Feed = "call"): Note => ({
  id,
  feed,
  episode: "2026-12-20",
  atMs: 134_000,
  categories: ["pacing"],
  writtenAt: `2026-12-23T09:${String(minute).padStart(2, "0")}:00.000Z`,
})

type Phone = {
  own: Array<Note>
  send: () => Promise<void>
  read: () => Promise<boolean>
  sees: () => ReadonlyArray<string>
  ended: () => ReadEnd<Feed> | null
  /** How many it says home gave on an episode that it can't show. */
  unshown: (on?: { feed: Feed; episode: string }) => number
  /** Whether the app is in front. */
  front: { now: boolean }
  /** What the link says instead of asking home. */
  link: { now: "through" | "unreachable" | "busy" }
  paired: { now: Pairing }
  /** Runs once as home's next answer is on its way back. */
  meanwhile: { run: (() => Promise<void>) | null }
}

function phone(
  name: string,
  storage = inMemoryStorage(),
  own: Array<Note> = []
): Phone {
  const link: Phone["link"] = { now: "through" }
  const paired: Phone["paired"] = { now: { kind: "paired", id: name } }
  const meanwhile: Phone["meanwhile"] = { run: null }
  const front: Phone["front"] = { now: true }
  const sent = new Set<string>()
  const copy = notesCopy({
    key: "copy",
    storage: () => storage,
    ask: async (feed): Promise<Asked> => {
      if (link.now !== "through") return { kind: link.now }
      const answer = await home("GET", `/feeds/${feed}/notes`)
      const run = meanwhile.run
      meanwhile.run = null
      await run?.()
      return { kind: "answered", answer }
    },
    inFront: () => front.now,
    pairing: () => paired.now,
    watchPairing: () => (): void => undefined,
  })
  return {
    own,
    link,
    paired,
    meanwhile,
    read: copy.readNow,
    ended: copy.ended,
    unshown: (on) => unshownOn(copy.ended(), copy.docs().held, own, on),
    front,
    sees: () => everyNote(own, copy.docs().held).notes.map(({ id }) => id),
    send: async (): Promise<void> => {
      await sendEpisodeNotes(
        {
          going: () => own.filter(({ id }) => !sent.has(id)),
          answered: (_how, { id }) => {
            sent.add(id)
          },
        },
        home
      )
    },
  }
}

describe("EN1: a note left on one phone shows on the other", () => {
  it("shows both phones' on both, each once, oldest written first, on any feed", async () => {
    const [a, b] = [phone("a"), phone("b")]
    a.own.push(note("ay", 1), note("ay2", 3, "rust-essay"))
    b.own.push(note("bee", 2))
    for (const p of [a, b]) await p.send()
    for (const p of [a, b]) {
      await p.read()
      await p.read()
      expect(p.sees()).toEqual(["ay", "bee", "ay2"])
      expect(p.ended()).toEqual({ kind: "read", passed: [], lacks: [] })
    }
    // Neither phone's own store took the other's.
    expect(a.own).toHaveLength(2)
    expect(b.own).toHaveLength(1)
  })

  it("holds in every order of the sends and reads, never leaving out a phone's own", async () => {
    type Step = "a sends" | "b sends" | "a reads" | "b reads"
    for (const order of orderings<Step>([
      "a sends",
      "b sends",
      "a reads",
      "b reads",
    ])) {
      kept = new Map()
      const [a, b] = [phone("a"), phone("b")]
      a.own.push(note("ay", 1))
      b.own.push(note("bee", 2))
      for (const step of order) {
        const p = step.startsWith("a") ? a : b
        await (step.endsWith("sends") ? p.send() : p.read())
        expect(a.sees(), order.join()).toContain("ay")
        expect(b.sees(), order.join()).toContain("bee")
      }
      for (const p of [a, b]) {
        await p.read()
        expect(p.sees(), order.join()).toEqual(["ay", "bee"])
      }
    }
  })

  it("keeps a note left, or sent, while home answers", async () => {
    const a = phone("a")
    a.own.push(note("first", 1))
    a.meanwhile.run = async (): Promise<void> => {
      a.own.push(note("meanwhile", 2))
      await a.send()
    }
    await a.read()
    expect(a.sees()).toEqual(["first", "meanwhile"])
  })

  it("shows what home last gave while it is away or busy, and says which", async () => {
    const storage = inMemoryStorage()
    const [a, b] = [phone("a"), phone("b", storage)]
    a.own.push(note("ay", 1))
    await a.send()
    await b.read()
    for (const [now, kind] of [
      ["unreachable", "away"],
      ["busy", "busy"],
    ] as const) {
      // The app started again, too: what it kept is still home's.
      const again = phone("b", storage)
      expect(again.ended()).toBeNull()
      again.link.now = now
      again.own.push(note("here", 2))
      await again.read()
      expect(again.sees(), kind).toEqual(["ay", "here"])
      expect(again.ended()?.kind).toBe(kind)
    }
  })

  it("names the feeds an older home keeps no notes on, and shows the rest", async () => {
    notYet = new Set(["cards-essay", "rust-essay"])
    const [a, b] = [phone("a"), phone("b")]
    a.own.push(note("ay", 1), note("essay", 2, "rust-essay"))
    await a.send()
    // Not all of it given.
    expect(await b.read()).toBe(false)
    expect(b.sees()).toEqual(["ay"])
    expect(b.ended()?.passed).toEqual([
      { page: "cards-essay", kind: "older" },
      { page: "rust-essay", kind: "older" },
    ])
    await a.read()
    expect(a.sees()).toEqual(["ay", "essay"])
  })

  it("shows its own alone once unpaired, and nothing of the old home's under another pairing", async () => {
    const [a, b] = [phone("a"), phone("b")]
    a.own.push(note("ay", 1))
    await a.send()
    b.own.push(note("bee", 2))
    await b.read()
    expect(b.sees()).toEqual(["ay", "bee"])
    // The app starting, its pairing not read yet: what it kept still shows.
    b.paired.now = { kind: "reading" }
    expect(b.sees()).toEqual(["ay", "bee"])
    expect(b.ended()).toBeNull()
    b.paired.now = { kind: "unpaired" }
    expect(b.sees()).toEqual(["bee"])
    expect(b.ended()?.kind).toBe("unpaired")
    b.paired.now = { kind: "paired", id: "another" }
    expect(b.sees()).toEqual(["bee"])
    expect(b.ended()).toBeNull()
  })

  it("gives a reset phone its notes back", async () => {
    const a = phone("a")
    a.own.push(note("ay", 1))
    await a.send()
    const reset = phone("a-again")
    await reset.read()
    expect(reset.sees()).toEqual(["ay"])
  })

  it("reads every feed though the first fills the copy, letting the ones written first go", async () => {
    const long = "e".repeat(1_000)
    const many = Math.ceil(COPIES.episodeNotes.bytes / 1_000) + 5
    for (let i = 0; i < many; i += 1)
      kept.set(`old${String(i)}`, {
        ...note(`old${String(i)}`),
        writtenAt: new Date(Date.UTC(2026, 11, 22) + i).toISOString(),
        episode: long,
        storedAt: "2026-12-23T18:00:00.000Z",
      })
    kept.set("new", {
      ...note("new", 9, "rust-essay"),
      storedAt: "2026-12-23T18:00:00.000Z",
    })
    const b = phone("b")
    b.own.push({
      ...note("old0"),
      writtenAt: new Date(Date.UTC(2026, 11, 22)).toISOString(),
      episode: long,
    })
    await b.read()
    const seen = b.sees()
    expect(seen).toContain("new")
    expect(seen).toContain("old0")
    expect(seen.length).toBeLessThan(many)
    // What it couldn't keep is said, on the episode it is on alone.
    const crowded = { feed: "call", episode: long } as const
    expect(b.unshown(crowded)).toBe(b.unshown())
    expect(seen.length + b.unshown()).toBe(kept.size)
    expect(b.unshown({ feed: "call", episode: "2026-12-20" })).toBe(0)
    expect(b.unshown({ feed: "rust-essay", episode: long })).toBe(0)
    // One left late on another phone, older than all it kept, is said too.
    const was = b.unshown()
    kept.set("late", {
      ...note("late"),
      writtenAt: "2026-12-01T09:00:00.000Z",
      storedAt: "2026-12-23T18:00:00.000Z",
      episode: long,
    })
    await b.read()
    expect(b.sees()).toEqual(seen)
    expect(b.unshown()).toBe(was + 1)
    // The phone that left them all shows them all, though its copy is as full.
    const all = [...kept.values()].map(({ storedAt: _at, ...left }) => left)
    const a = phone("a", inMemoryStorage(), all)
    await a.read()
    expect(a.sees()).toHaveLength(kept.size)
    expect(a.unshown()).toBe(0)
  })

  it("says there is a note this build can't read", async () => {
    laterBuilds = [
      { ...note("later"), categories: ["a word a later build has"] },
    ].map((left) => ({ ...left, storedAt: "2026-12-23T18:00:00.000Z" }))
    const b = phone("b")
    await b.read()
    expect(b.sees()).toEqual([])
    const on = (episode: string): number => b.unshown({ feed: "call", episode })
    expect([on("2026-12-20"), on("2026-12-21")]).toEqual([1, 0])
  })

  it("says what a read let go as each feed lands, though the read stops there", async () => {
    const b = phone("b")
    const essay = { feed: "rust-essay", episode: "2026-12-20" } as const
    for (const i of [1, 2, 3])
      kept.set(`essay${String(i)}`, {
        ...note(`essay${String(i)}`, i, "rust-essay"),
        storedAt: "2026-12-23T18:00:00.000Z",
      })
    await b.read()
    expect(b.sees()).toHaveLength(3)
    // Newer notes on the calls fill the copy, and the app goes to the
    // background once their feed has landed.
    for (let i = 0; i < 200; i += 1)
      kept.set(`call${String(i)}`, {
        ...note(`call${String(i)}`),
        writtenAt: new Date(Date.UTC(2026, 11, 24) + i).toISOString(),
        episode: "e".repeat(1_000),
        storedAt: "2026-12-24T18:00:00.000Z",
      })
    b.meanwhile.run = (): Promise<void> => {
      // As the second feed's answer comes: the first has landed.
      b.meanwhile.run = (): Promise<void> => {
        b.front.now = false
        return Promise.resolve()
      }
      return Promise.resolve()
    }
    await b.read()
    expect(b.sees().filter((id) => id.startsWith("essay"))).toEqual([])
    expect(b.unshown(essay)).toBe(3)
    // Home away next: what it lacks is still said.
    b.front.now = true
    b.link.now = "unreachable"
    await b.read()
    expect(b.ended()?.kind).toBe("away")
    expect(b.unshown(essay)).toBe(3)
  })
})
