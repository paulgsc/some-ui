/** @vitest-environment node */
import type { Playback, Player } from "@some-ui/voice-capture"
import { simulatedPage } from "@some-ui/voice-capture/testing"
import { describe, expect, it } from "vitest"

import type { HomeReading, Of, PhoneRead } from "@/lib/my-data/model"
import type { MyDataPorts } from "@/lib/my-data/runtime"
import { createMyData } from "@/lib/my-data/runtime"

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void }
function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const flush = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

const PHONE: PhoneRead = {
  notes: [
    {
      id: "a",
      of: "studio",
      at: "2026-11-01T09:00:00.000Z",
      bytes: 10,
      place: "going",
    },
  ],
  unread: [],
}

/** Ports whose home answers wait until the test answers them, in the order asked. */
function ports(): {
  ports: MyDataPorts
  /** What this phone's side reads next, and how often it was read. */
  phone: { next: PhoneRead; reads: number }
  /** Hears the pairing become known, as the link would say it. */
  placed: Set<() => void>
  home: Array<{ of: Of | null; answer: Deferred<HomeReading> }>
  played: Array<{ audio: Blob; ended: Deferred<void>; stopped: boolean }>
} {
  const home: Array<{ of: Of | null; answer: Deferred<HomeReading> }> = []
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
    played,
    phone,
    placed,
    ports: {
      askHome: (of): Promise<HomeReading> => {
        const answer = deferred<HomeReading>()
        home.push({ of, answer })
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
    data.open(null)
    data.open("studio")
    home[1]?.answer.resolve({ kind: "unpaired" })
    await flush()
    home[0]?.answer.resolve({ kind: "unreachable" })
    await flush()
    expect(data.getSnapshot()).toMatchObject({
      of: "studio",
      home: { kind: "unpaired" },
      phone: PHONE,
    })
  })

  it("keeps what it showed while a drag down reads again, and says when home didn't answer", async () => {
    const { ports: p, home } = ports()
    const data = createMyData(p)
    data.open(null)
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
      notes: [{ ...PHONE.notes[0], place: "unknown" }],
      unread: [],
    }
    phone.next = unknown
    const data = createMyData(p)
    data.open(null)
    await flush()
    expect(data.getSnapshot().phone).toEqual(unknown)
    expect(placed.size).toBe(1)
    // A read again while it waits keeps the one wait.
    data.open(null)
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
    createMyData(known.ports).open(null)
    await flush()
    expect(known.placed.size).toBe(0)

    const { ports: p, phone } = ports()
    phone.next = {
      notes: [{ ...PHONE.notes[0], place: "unknown" }],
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
    data.open(null)
    await flush()
    await flush()
    expect(phone.reads).toBe(2)
    expect(data.getSnapshot().phone).toEqual(PHONE)
  })

  it("reads the shown page again after a delete only while a page shows it (MD3)", () => {
    const { ports: p, home } = ports()
    const data = createMyData(p)
    data.open("studio")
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
    data.open("lens")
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
