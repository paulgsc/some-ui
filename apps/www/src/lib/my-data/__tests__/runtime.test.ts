/** @vitest-environment node */
import type { Playback, Player } from "@some-ui/voice-capture"
import { simulatedPage } from "@some-ui/voice-capture/testing"
import { describe, expect, it } from "vitest"

import type { EveryNote, HomeReading, Of, PhoneRead } from "@/lib/my-data/model"
import { kindOf } from "@/lib/my-data/model"
import type { MyDataPorts } from "@/lib/my-data/runtime"
import { createMyData } from "@/lib/my-data/runtime"
import type { Page } from "@/lib/my-data/state"

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void }
function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const OVERVIEW: Page = { at: "overview" }
const STUDIO = { at: "recordings", of: "studio", phoneOnly: false } as const

const flush = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

const PHONE: PhoneRead = {
  notes: [
    {
      id: "a",
      of: "studio",
      at: "2026-11-01T09:00:00.000Z",
      bytes: 10,
      word: { says: "going" },
      keeps: null,
    },
  ],
  unread: [],
}

const NONE: PhoneRead = { notes: [], unread: [] }

/** Ports whose home answers wait until the test answers them, in the order asked. */
function ports(): {
  ports: MyDataPorts
  /** What this phone's side reads next, and how often it was read. */
  phone: { next: PhoneRead; reads: number }
  /** Hears the pairing become known, as the link would say it. */
  placed: Set<() => void>
  home: Array<{ of: Of | null; answer: Deferred<HomeReading> }>
  every: Array<{ wanted: () => boolean; answer: Deferred<EveryNote | null> }>
  played: Array<{ audio: Blob; ended: Deferred<void>; stopped: boolean }>
} {
  const home: Array<{ of: Of | null; answer: Deferred<HomeReading> }> = []
  const every: Array<{
    wanted: () => boolean
    answer: Deferred<EveryNote | null>
  }> = []
  const played: Array<{
    audio: Blob
    ended: Deferred<void>
    stopped: boolean
  }> = []
  const player: Player = {
    play(audio): Playback {
      const ended = deferred<void>()
      const entry = { audio, ended, stopped: false }
      played.push(entry)
      return {
        ended: ended.promise,
        stop: (): void => {
          entry.stopped = true
          ended.resolve()
        },
      }
    },
  }
  const phone = { next: PHONE, reads: 0 }
  const placed = new Set<() => void>()
  return {
    home,
    every,
    played,
    phone,
    placed,
    ports: {
      askHome: (page): Promise<HomeReading> => {
        const of = page.at === "overview" ? null : page.of
        const answer = deferred<HomeReading>()
        home.push({ of, answer })
        return answer.promise
      },
      askEvery: (_, wanted): Promise<EveryNote | null> => {
        const answer = deferred<EveryNote | null>()
        every.push({ wanted, answer })
        return answer.promise
      },
      readPhone: (): Promise<PhoneRead> => {
        phone.reads += 1
        return Promise.resolve(phone.next)
      },
      placesKnown: (listener): (() => void) => {
        placed.add(listener)
        return (): void => {
          placed.delete(listener)
        }
      },
      audioOf: (id): Promise<Blob | null> =>
        Promise.resolve(id === "gone" ? null : new Blob([id])),
      player,
    },
  }
}

describe("My data's runtime", () => {
  it("shows what was asked last: a late answer to an earlier read changes nothing", async () => {
    const { ports: p, home } = ports()
    const data = createMyData(p)
    data.open(OVERVIEW)
    data.open(STUDIO)
    home[1]?.answer.resolve({ kind: "unpaired" })
    await flush()
    home[0]?.answer.resolve({ kind: "unreachable" })
    await flush()
    expect(data.getSnapshot()).toMatchObject({
      page: STUDIO,
      home: { kind: "unpaired" },
      phone: PHONE,
    })
  })

  describe("home's whole list, which says where each recording here is (#4348)", () => {
    const kept: HomeReading = {
      kind: "read",
      kept: {
        kinds: [
          {
            of: "studio",
            notes: 1,
            bytes: 10,
            setAside: 0,
            since: "2026-11-01T09:00:00.000Z",
          },
        ],
        weeks: [],
        notes: null,
      },
    }
    const listed: EveryNote = {
      notes: [
        {
          id: "b",
          of: "studio",
          recordedAt: "2026-11-01T09:00:00.000Z",
          storedAt: "2026-11-01T09:01:00.000Z",
          size: 10,
          setAsideAt: null,
          deletable: false,
          usedBy: [],
          playsBack: true,
          durationMs: null,
          heard: null,
          heardCut: false,
          recordingLetGoAt: null,
        },
      ],
    }
    it("is read for the overview, and a page of only this phone's, while this phone holds any they count", async () => {
      for (const page of [
        OVERVIEW,
        { ...STUDIO, phoneOnly: true },
      ] satisfies ReadonlyArray<Page>)
        for (const next of [PHONE, NONE]) {
          const { ports: p, home, every, phone } = ports()
          phone.next = next
          const data = createMyData(p)
          data.open(page)
          home[0]?.answer.resolve(kept)
          await flush()
          expect(every).toHaveLength(next === PHONE ? 1 : 0)
        }
    })

    it("stays shown while the overview reads it anew, and when it doesn't come", async () => {
      const { ports: p, home, every } = ports()
      const data = createMyData(p)
      data.open(OVERVIEW)
      home[0]?.answer.resolve(kept)
      await flush()
      every[0]?.answer.resolve(listed)
      await flush()
      const pulled = data.checkAgain()
      expect(data.getSnapshot().every).toBe(listed)
      home[1]?.answer.resolve(kept)
      await flush()
      // Read anew, though the last one still adds up.
      expect(every).toHaveLength(2)
      every[1]?.answer.resolve(null)
      await expect(pulled).resolves.toBeUndefined()
      expect(data.getSnapshot().every).toBe(listed)
    })

    it("keeps the other kinds' when one kind's is read anew", async () => {
      const { ports: p, home, every } = ports()
      const data = createMyData(p)
      const both = {
        notes: [
          ...listed.notes,
          ...listed.notes.map((note) => ({
            ...note,
            id: "l",
            of: "lens" as const,
          })),
        ],
      }
      data.open(OVERVIEW)
      home[0]?.answer.resolve(kept)
      await flush()
      every[0]?.answer.resolve(both)
      await flush()
      data.open(STUDIO)
      const pulled = data.checkAgain()
      home[2]?.answer.resolve(kept)
      await flush()
      every[1]?.answer.resolve({
        notes: listed.notes.map((note) => ({ ...note, id: "c" })),
      })
      await pulled
      expect(data.getSnapshot().every?.notes.map(({ id }) => id)).toEqual([
        "l",
        "c",
      ])
    })

    it("is read once this phone, read again, turns out to hold some, and not after the page went", async () => {
      for (const leaves of [false, true]) {
        const { ports: p, home, every, phone, placed } = ports()
        phone.next = {
          ...PHONE,
          notes: PHONE.notes.map((note) => ({
            ...note,
            of: "lens" as const,
            word: { says: "unread" },
          })),
        }
        const data = createMyData(p)
        data.open({ ...STUDIO, phoneOnly: true })
        home[0]?.answer.resolve(kept)
        await flush()
        expect(every).toHaveLength(0)
        if (leaves) data.leave()
        phone.next = PHONE
        for (const hear of [...placed]) hear()
        await flush()
        expect(every).toHaveLength(leaves ? 0 : 1)
      }
    })
  })

  it("keeps what it showed while a drag down reads again, and says when home didn't answer", async () => {
    const { ports: p, home } = ports()
    const data = createMyData(p)
    data.open(OVERVIEW)
    const read: HomeReading = {
      kind: "read",
      kept: { kinds: [], weeks: [], notes: null },
    }
    home[0]?.answer.resolve(read)
    await flush()
    const again = data.checkAgain()
    expect(data.getSnapshot().home).toEqual(read)
    home[1]?.answer.resolve({ kind: "unreachable" })
    await expect(again).rejects.toThrow()
    expect(data.getSnapshot().home).toEqual({ kind: "unreachable" })

    const unpaired = data.checkAgain()
    home[2]?.answer.resolve({ kind: "unpaired" })
    await expect(unpaired).resolves.toBeUndefined()
  })

  it("reads this phone's side again by itself once the pairing is known, asking home nothing more (#3152)", async () => {
    const { ports: p, home, phone, placed } = ports()
    const unknown: PhoneRead = {
      notes: [{ ...PHONE.notes[0], word: { says: "unread" } }],
      unread: [],
    }
    phone.next = unknown
    const data = createMyData(p)
    data.open(OVERVIEW)
    await flush()
    expect(data.getSnapshot().phone).toEqual(unknown)
    expect(placed.size).toBe(1)
    // A read again while it waits keeps the one wait.
    data.open(OVERVIEW)
    await flush()
    expect(placed.size).toBe(1)
    phone.next = PHONE
    for (const listener of [...placed]) listener()
    await flush()
    expect(data.getSnapshot().phone).toEqual(PHONE)
    expect(phone.reads).toBe(3)
    expect(home).toHaveLength(2)
    expect(placed.size).toBe(0)
  })

  it("waits for nothing when every recording's place is known, or the pairing already is", async () => {
    const known = ports()
    createMyData(known.ports).open(OVERVIEW)
    await flush()
    expect(known.placed.size).toBe(0)

    const { ports: p, phone } = ports()
    phone.next = {
      notes: [{ ...PHONE.notes[0], word: { says: "unread" } }],
      unread: [],
    }
    // Known by the time the wait starts: it reads again at once.
    const data = createMyData({
      ...p,
      placesKnown: (listener) => {
        phone.next = PHONE
        listener()
        return (): void => undefined
      },
    })
    data.open(OVERVIEW)
    await flush()
    await flush()
    expect(phone.reads).toBe(2)
    expect(data.getSnapshot().phone).toEqual(PHONE)
  })

  describe("home's whole list (C2779)", () => {
    const keeps = (notes: number): HomeReading => ({
      kind: "read",
      kept: {
        kinds: [
          {
            of: "studio",
            notes,
            bytes: notes * 10,
            setAside: 0,
            since: "2026-10-01T09:00:00.000Z",
          },
        ],
        weeks: [],
        notes: null,
      },
    })
    const listOf = (n: number): EveryNote => ({
      notes: Array.from({ length: n }, (_, i) => ({
        id: `h${String(i)}`,
        of: "studio" as const,
        recordedAt: "2026-10-20T09:00:00.000Z",
        storedAt: "2026-10-20T09:01:00.000Z",
        size: 10,
        setAsideAt: null,
        deletable: false,
        durationMs: null,
        heard: null,
        heardCut: false,
        playsBack: true,
        recordingLetGoAt: null,
      })),
    })
    const ALL: Page = { at: "recordings", of: null, phoneOnly: false }

    it("is read once for a page of recordings, and no more by a tap deeper while it adds up", async () => {
      const { ports: p, home, every, phone } = ports()
      phone.next = NONE
      const data = createMyData(p)
      data.open(OVERVIEW)
      home[0]?.answer.resolve(keeps(2))
      await flush()
      expect(every).toHaveLength(0)

      data.open(ALL)
      expect(data.getSnapshot().list).toBe("reading")
      home[1]?.answer.resolve(keeps(2))
      await flush()
      every[0]?.answer.resolve(listOf(2))
      await flush()
      expect(data.getSnapshot()).toMatchObject({
        list: "idle",
        every: listOf(2),
      })

      data.leave()
      data.open(STUDIO)
      home[2]?.answer.resolve(keeps(2))
      await flush()
      expect(every).toHaveLength(1)
      expect(data.getSnapshot().list).toBe("idle")

      // One more reached home since, so it no longer adds up.
      data.leave()
      data.open(ALL)
      home[3]?.answer.resolve(keeps(3))
      await flush()
      expect(every).toHaveLength(2)
    })

    it("lets go of what home deleted at once, still adding up, and asks for no list again (C2779)", async () => {
      const { ports: p, home, every } = ports()
      const data = createMyData(p)
      data.open(ALL)
      home[0]?.answer.resolve(keeps(3))
      await flush()
      every[0]?.answer.resolve(listOf(3))
      await flush()
      const unsubscribe = data.subscribe(() => undefined)
      const shown = (): readonly [number, boolean] => {
        const { home: now, every: list } = data.getSnapshot()
        const view = kindOf(
          null,
          null,
          now,
          { notes: [], unread: [] },
          new Date(),
          undefined,
          list
        )
        return [view.items.length, view.whole]
      }
      expect(shown()).toEqual([3, true])
      data.play("h1")
      await flush()
      data.deleted(["h1"])
      expect(data.getSnapshot().playing).toBeNull()
      expect(shown()).toEqual([2, true])
      data.refreshShown()
      expect(shown()).toEqual([2, true])
      home[1]?.answer.resolve(keeps(2))
      await flush()
      expect(every).toHaveLength(1)
      expect(shown()).toEqual([2, true])
      unsubscribe()
    })

    it("lets go of this phone's copy of what home deleted too, home answering or not (C2790)", async () => {
      const { ports: p, home, phone } = ports()
      phone.next = {
        notes: ["h1", "h2"].map((id) => ({
          id,
          of: "lens",
          at: "2026-11-01T10:00:00.000Z",
          bytes: 10,
          word: { says: "has", since: null },
          keeps: "leaving",
        })),
        unread: [],
      }
      for (const answers of [false, true]) {
        const data = createMyData(p)
        data.open(ALL)
        if (answers) home.at(-1)?.answer.resolve(keeps(3))
        await flush()
        expect(data.getSnapshot().home.kind).toBe(answers ? "read" : "reading")
        data.deleted(["h1"])
        expect(data.getSnapshot().phone?.notes.map(({ id }) => id)).toEqual([
          "h2",
        ])
      }
    })

    it("is read anew on a visit from My data's own page, for what home heard since", async () => {
      const { ports: p, home, every } = ports()
      const data = createMyData(p)
      for (const page of [ALL, OVERVIEW, ALL]) {
        // As a page does: the last one leaves before the next opens.
        data.leave()
        data.open(page)
        home.at(-1)?.answer.resolve(keeps(2))
        await flush()
        every.at(-1)?.answer.resolve(listOf(2))
        await flush()
      }
      expect(every).toHaveLength(2)
    })

    it("isn't read for a page of this phone's alone while it holds none, and is read again by a drag down", async () => {
      const { ports: p, home, every, phone } = ports()
      phone.next = NONE
      const data = createMyData(p)
      data.open({ ...ALL, phoneOnly: true })
      home[0]?.answer.resolve(keeps(2))
      await flush()
      expect(every).toHaveLength(0)

      data.open(ALL)
      home[1]?.answer.resolve(keeps(2))
      await flush()
      every[0]?.answer.resolve(listOf(2))
      await flush()
      const pulled = data.checkAgain()
      home[2]?.answer.resolve(keeps(2))
      await flush()
      expect(every).toHaveLength(2)
      every[1]?.answer.resolve(null)
      await expect(pulled).rejects.toThrow()
      // What was read before stays, and the miss is said.
      expect(data.getSnapshot()).toMatchObject({
        list: "missed",
        every: listOf(2),
      })
    })

    it("is asked for no further once the page went, and lands on no other page", async () => {
      const { ports: p, home, every } = ports()
      const data = createMyData(p)
      data.open(ALL)
      home[0]?.answer.resolve(keeps(2))
      await flush()
      expect(every[0]?.wanted()).toBe(true)
      data.leave()
      expect(every[0]?.wanted()).toBe(false)
      every[0]?.answer.resolve(listOf(2))
      await flush()
      expect(data.getSnapshot().every).toBeNull()
    })
  })

  it("reads the shown page again after a delete only while a page shows it (MD3)", () => {
    const { ports: p, home } = ports()
    const data = createMyData(p)
    data.open(STUDIO)
    data.refreshShown()
    expect(home).toHaveLength(1)
    const unsubscribe = data.subscribe(() => undefined)
    data.refreshShown()
    expect(home.map((each) => each.of)).toEqual(["studio", "studio"])
    unsubscribe()
    data.refreshShown()
    expect(home).toHaveLength(2)
  })

  it("plays one recording at a time, and one that ends clears only itself", async () => {
    const { ports: p, played } = ports()
    const data = createMyData(p)
    data.play("a")
    await flush()
    expect(data.getSnapshot().playing).toBe("a")
    data.play("b")
    await flush()
    expect(played[0]?.stopped).toBe(true)
    expect(data.getSnapshot().playing).toBe("b")
    played[1]?.ended.resolve()
    await flush()
    expect(data.getSnapshot().playing).toBeNull()

    data.play("c")
    await flush()
    data.stop()
    expect(played[2]?.stopped).toBe(true)
    expect(data.getSnapshot().playing).toBeNull()
  })

  it("plays only the latest ask when an earlier one's audio lands late", async () => {
    const { ports: p, played } = ports()
    const audio = new Map<string, Array<(blob: Blob) => void>>()
    const data = createMyData({
      ...p,
      audioOf: (id) =>
        new Promise((resolve) => {
          audio.set(id, [...(audio.get(id) ?? []), resolve])
        }),
    })
    data.play("a")
    data.play("b")
    data.play("a")
    for (const resolve of audio.get("a") ?? []) resolve(new Blob(["a"]))
    for (const resolve of audio.get("b") ?? []) resolve(new Blob(["b"]))
    await flush()
    expect(played).toHaveLength(1)
    data.stop()
    expect(played[0]?.stopped).toBe(true)
    expect(data.getSnapshot().playing).toBeNull()
  })

  it("plays nothing on return when the page was hidden while a recording's audio was read (VC4, #3283)", async () => {
    const { ports: p, played } = ports()
    const audio = deferred<Blob | null>()
    const shown = simulatedPage()
    const data = createMyData({
      ...p,
      audioOf: () => audio.promise,
      page: shown.watch,
    })
    data.play("a")
    expect(data.getSnapshot().playing).toBe("a")
    shown.hide()
    shown.show()
    await flush()
    expect(data.getSnapshot().playing).toBeNull()
    audio.resolve(new Blob(["a"]))
    await flush()
    expect(played).toEqual([])
    expect(data.getSnapshot()).toMatchObject({ playing: null, missed: null })
    expect(shown.watchers()).toBe(0)
  })

  it("plays nothing for a recording whose audio didn't come, and says a miss until the next Play (MD8, MDL1)", async () => {
    const { ports: p, played } = ports()
    const data = createMyData(p)
    data.play("gone")
    await flush()
    expect(played).toEqual([])
    expect(data.getSnapshot()).toMatchObject({
      playing: null,
      fetching: false,
      missed: "gone",
    })
    data.play("a")
    expect(data.getSnapshot().missed).toBeNull()
    data.play("gone")
    await flush()
    expect(data.getSnapshot().missed).toBe("gone")
    data.open({ ...STUDIO, of: "lens" })
    expect(data.getSnapshot().missed).toBeNull()
  })

  it("is fetching until the audio is in hand, from here or from home (MD8, MDL1)", async () => {
    const { ports: p, played } = ports()
    let land: (blob: Blob) => void = () => undefined
    const data = createMyData({
      ...p,
      audioOf: () =>
        new Promise((resolve) => {
          land = resolve
        }),
    })
    data.play("far")
    expect(data.getSnapshot()).toMatchObject({ playing: "far", fetching: true })
    land(new Blob(["far"]))
    await flush()
    expect(played).toHaveLength(1)
    expect(data.getSnapshot()).toMatchObject({
      playing: "far",
      fetching: false,
      missed: null,
    })
  })

  it("forgets a miss once stopped elsewhere: a late miss for a stopped ask says nothing", async () => {
    const { ports: p } = ports()
    let land: (blob: Blob | null) => void = () => undefined
    const data = createMyData({
      ...p,
      audioOf: () =>
        new Promise((resolve) => {
          land = resolve
        }),
    })
    data.play("far")
    data.stop()
    land(null)
    await flush()
    expect(data.getSnapshot()).toMatchObject({
      playing: null,
      fetching: false,
      missed: null,
    })
  })
})
