/**
 * The store of voice notes on their way home (`../runtime`): a note's audio
 * copied once, before the record names it; a shelf with no room leaving it
 * to wait, and each copy saying how it ended; a copy kept until home holds
 * its note, noting when this phone heard so (MIC3), and kept for good when
 * home refuses it; the record read back on
 * the next launch; and the sweep clearing only copies let go.
 */
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { BlobShelf } from "@some-ui/voice-capture"
import { ShelfFullError } from "@some-ui/voice-capture"
import { describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import type { Pairing } from "@/lib/home-link/model"
import { READING } from "@/lib/home-link/model"
import type { VoiceOut } from "@/lib/voice-home/model"
import type { PairingPort, VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"

const note = (id: string): VoiceOut => ({
  id,
  of: "scene",
  ref: "drama-20261025T031000000Z",
  at: "2026-10-25T03:10:00.000Z",
  contentType: "audio/ogg",
})

/** An in-memory shelf, refusing more than `room` blobs. */
function shelf(room = Infinity): BlobShelf & { held: Map<string, Blob> } {
  const held = new Map<string, Blob>()
  return {
    held,
    put: (id, blob): Promise<void> => {
      if (held.size >= room) return Promise.reject(new ShelfFullError())
      held.set(id, blob)
      return Promise.resolve()
    },
    get: (id) => Promise.resolve(held.get(id) ?? null),
    remove: (ids): Promise<void> => {
      for (const id of ids) held.delete(id)
      return Promise.resolve()
    },
    ids: () => Promise.resolve([...held.keys()]),
  }
}

const encode = (): Promise<{ base64: string; sha256: string }> =>
  Promise.resolve({ base64: "", sha256: "" })

const HEARD = "2026-11-01T09:15:00.000Z"
const now = (): number => Date.parse(HEARD)

/** The pairing this phone holds throughout, unless a test moves it (HP1). */
const PAIRING = "pairing-1"
/** Paired with home under `id`. */
const pairedAs = (id: string): Pairing => ({ kind: "paired", id })
const pairing = {
  current: (): Pairing => pairedAs(PAIRING),
  subscribe: () => (): void => undefined,
}

describe("the voice notes on their way home", () => {
  it("copies a note's audio once, and tells whoever listens", async () => {
    const s = shelf()
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode,
      now,
    })
    const heard = vi.fn()
    home.subscribe(heard)
    await Promise.all([
      home.copy(note("n1"), new Blob(["a"])),
      home.copy(note("n1"), new Blob(["b"])),
    ])
    expect(await s.held.get("n1")?.text()).toBe("a")
    expect(home.getSnapshot().waiting).toEqual([note("n1")])
    expect(home.settled("n1")).toBe(true)
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it("leaves a note with no room waiting, and copies it once there is room", async () => {
    const s = shelf(1)
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode,
      now,
    })
    home.follow(pairing)
    expect(await home.copy(note("n1"), new Blob(["a"]))).toBe("copied")
    expect(await home.copy(note("n2"), new Blob(["b"]))).toBe("roomless")
    expect(home.getSnapshot()).toMatchObject({
      waiting: [note("n1")],
      roomless: ["n2"],
    })
    expect(home.settled("n2")).toBe(false)
    home.keeping.answered({ kind: "held", id: "n1", pairing: PAIRING })
    await Promise.resolve()
    await home.copy(note("n2"), new Blob(["b"]))
    expect(home.getSnapshot()).toMatchObject({
      waiting: [note("n2")],
      held: ["n1"],
      roomless: [],
    })
  })

  it("lets a copy go once home holds its note, noting when it heard so, and keeps one home refused", async () => {
    const s = shelf()
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode,
      now,
    })
    home.follow(pairing)
    await home.copy(note("n1"), new Blob(["a"]))
    await home.copy(note("n2"), new Blob(["b"]))
    home.keeping.answered({ kind: "held", id: "n1", pairing: PAIRING })
    home.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "n2",
      why: "x",
      because: "fields",
    })
    await Promise.resolve()
    expect([...s.held.keys()]).toEqual(["n2"])
    expect(await home.keeping.audio("n2")).not.toBeNull()
    expect(home.getSnapshot().heldAt).toEqual({ n1: HEARD })
  })

  it("reads its record back on the next launch, and keeps every copy", async () => {
    const storage = memoryStorage()
    const s = shelf()
    const first = createVoiceHome({ storage, shelf: s, encode, now })
    await first.copy(note("n1"), new Blob(["a"]))
    await first.copy(note("n2"), new Blob(["b"]))
    first.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "n2",
      why: "x",
      because: "fields",
    })
    s.held.set("stray", new Blob(["c"]))

    const next = createVoiceHome({ storage, shelf: s, encode, now })
    expect(next.getSnapshot()).toEqual(first.getSnapshot())
    next.sweep()
    await new Promise((resolve) => {
      setTimeout(resolve, 5)
    })
    expect([...s.held.keys()].sort()).toEqual(["n1", "n2", "stray"])
  })

  it("lets go at once of a copy home came to hold while it was being made", async () => {
    const s = shelf()
    const { put } = s
    let room = false
    let land = (): void => undefined
    s.put = async (id, blob): Promise<void> => {
      if (!room) throw new ShelfFullError()
      await new Promise<void>((resolve) => {
        land = resolve
      })
      await put(id, blob)
    }
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode,
      now,
    })
    home.follow(pairing)
    // No room for a copy: it goes straight, as a second pass tries again.
    expect(await home.copy(note("n1"), new Blob(["a"]))).toBe("roomless")
    room = true
    const copying = home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({
      kind: "held",
      id: "n1",
      pairing: PAIRING,
    })
    land()
    expect(await copying).toBe("copied")
    expect([...s.held.keys()]).toEqual([])
  })

  it.each(UNREAD_RECORDS)(
    "SWP1: sweeps no copy at a start whose record %s",
    async (_, spoil) => {
      const storage = memoryStorage()
      const s = shelf()
      const first = createVoiceHome({ storage, shelf: s, encode, now })
      await first.copy(note("n1"), new Blob(["a"]))
      s.held.set("n2", new Blob(["b"]))
      spoil(storage, "some-ui:voice-home", "some-ui:voice-home.unreadable.")
      // Each start writes a record of its own once it knows its pairing.
      for (const _start of [1, 2]) {
        const next = createVoiceHome({ storage, shelf: s, encode, now })
        next.sweep()
        next.follow(pairing)
        await new Promise((resolve) => {
          setTimeout(resolve, 5)
        })
        expect([...s.held.keys()].sort()).toEqual(["n1", "n2"])
      }
    }
  )

  it("counts no copy the record can't keep in storage, and lets its audio go", async () => {
    for (const storage of [
      null,
      {
        ...memoryStorage(),
        setItem: (): void => {
          throw new Error("quota")
        },
      },
    ]) {
      const s = shelf()
      const home = createVoiceHome({ storage, shelf: s, encode, now })
      expect(await home.copy(note("n1"), new Blob(["a"]))).toBe("roomless")
      expect(home.getSnapshot().waiting).toEqual([])
      expect(home.settled("n1")).toBe(false)
      expect(s.held.size).toBe(0)
    }
  })

  it("owes a set-aside mark only as storage keeps it, holding none storage refused, and takes one back (MIC2)", () => {
    const backing = memoryStorage()
    let full = false
    const storage = {
      ...backing,
      setItem: (key: string, value: string): void => {
        if (full) throw new DOMException("full", "QuotaExceededError")
        backing.setItem(key, value)
      },
    }
    const home = createVoiceHome({ storage, shelf: shelf(), encode, now })
    expect(home.owe("n1", HEARD, "lens")).toBe(true)
    full = true
    expect(home.owe("n2", HEARD, "lens")).toBe(false)
    // Owed nowhere, not even in memory, so no later write carries it.
    expect(home.getSnapshot().aside.owed.map(({ id }) => id)).toEqual(["n1"])
    full = false
    expect(home.owe("n2", HEARD, "lens")).toBe(true)
    const relaunched = createVoiceHome({ storage, shelf: shelf(), encode, now })
    expect(relaunched.getSnapshot().aside.owed.map(({ id }) => id)).toEqual([
      "n1",
      "n2",
    ])
    relaunched.unowe("n2")
    expect(relaunched.getSnapshot().aside.owed.map(({ id }) => id)).toEqual([
      "n1",
    ])
    // With no storage at all, nothing is ever owed as storage keeps it.
    expect(
      createVoiceHome({ storage: null, shelf: shelf(), encode, now }).owe(
        "n1",
        HEARD,
        "lens"
      )
    ).toBe(false)
  })

  it("follows the pairing the phone holds, stepping nothing while it is read, and keeps each home's word across a relaunch (HP1)", async () => {
    const storage = memoryStorage()
    let current: Pairing = READING
    const listeners = new Set<() => void>()
    const link = {
      current: (): Pairing => current,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return (): void => {
          listeners.delete(listener)
        }
      },
    }
    const move = (to: Pairing): void => {
      current = to
      for (const listener of listeners) listener()
    }
    const make = (): ReturnType<typeof createVoiceHome> => {
      const made = createVoiceHome({ storage, shelf: shelf(), encode, now })
      made.follow(link)
      return made
    }
    const home = make()
    expect(home.getSnapshot().pairing).toBeNull()
    move(pairedAs(PAIRING))
    await home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({ kind: "held", id: "n1", pairing: PAIRING })
    expect(home.getSnapshot().held).toEqual(["n1"])

    const heard = vi.fn()
    home.subscribe(heard)
    move(pairedAs("pairing-2"))
    expect(heard).toHaveBeenCalled()
    expect(home.getSnapshot()).toMatchObject({ pairing: "pairing-2", held: [] })
    expect(home.settled("n1")).toBe(false)

    // A relaunch reads the record as kept, while the link is read.
    current = READING
    const relaunched = make()
    expect(relaunched.getSnapshot()).toEqual(home.getSnapshot())
    move(pairedAs(PAIRING))
    expect(relaunched.getSnapshot()).toMatchObject({
      pairing: PAIRING,
      held: ["n1"],
      heldAt: { n1: HEARD },
    })
  })

  it("HLS1: lets a note home has no sound for be copied and sent again, after a restart too", async () => {
    const storage = memoryStorage()
    const paired: PairingPort = {
      current: (): Pairing => pairedAs(PAIRING),
      subscribe: () => (): void => undefined,
    }
    const make = (): VoiceHome => {
      const made = createVoiceHome({ storage, shelf: shelf(), encode, now })
      made.follow(paired)
      return made
    }
    const home = make()
    await home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({ kind: "held", id: "n1", pairing: PAIRING })
    expect(home.settled("n1")).toBe(true)
    home.heardSound("n1", PAIRING, false)
    const relaunched = make()
    expect(relaunched.settled("n1")).toBe(false)
    expect(await relaunched.copy(note("n1"), new Blob(["a"]))).toBe("copied")
    expect(relaunched.getSnapshot().waiting).toEqual([note("n1")])
    relaunched.keeping.answered({ kind: "held", id: "n1", pairing: PAIRING })
    expect(make().getSnapshot().held).toEqual(["n1"])
  })

  it("keeps the copy of a note whose held word came after the pairing moved, so it waits for this home (HP1)", async () => {
    const s = shelf()
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode,
      now,
    })
    home.follow({
      current: (): Pairing => pairedAs("pairing-2"),
      subscribe: () => (): void => undefined,
    })
    await home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({ kind: "held", id: "n1", pairing: PAIRING })
    await Promise.resolve()
    expect(home.getSnapshot().waiting).toEqual([note("n1")])
    expect(await home.keeping.audio("n1")).not.toBeNull()
  })
})

describe("a note home refused, tried again (GWB23)", () => {
  /** Hashes a blob by its text, so two recordings tell apart. */
  const byText = async (
    blob: Blob
  ): Promise<{ base64: string; sha256: string }> => ({
    base64: "",
    sha256: `sha-of-${await blob.text()}`,
  })

  /** A home with `n1` copied as `audio`, then refused `because`. */
  async function refused(
    because: "fields" | "other-recording" | "gone",
    audio = "a"
  ): Promise<{
    home: ReturnType<typeof createVoiceHome>
    s: ReturnType<typeof shelf>
    storage: ReturnType<typeof memoryStorage>
  }> {
    const s = shelf()
    const storage = memoryStorage()
    const home = createVoiceHome({ storage, shelf: s, encode: byText, now })
    home.follow(pairing)
    await home.copy(note("n1"), new Blob([audio]))
    home.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "x",
      because,
    })
    return { home, s, storage }
  }

  it("keeps its copy, named, until its store offers it again, then waits as offered now", async () => {
    const { home, s, storage } = await refused("fields")
    expect(home.settled("n1")).toBe(true)
    home.retry("n1")
    expect(home.settled("n1")).toBe(false)
    expect(home.getSnapshot().waiting).toEqual([])
    // A relaunch reads it still refused, and its sweep spares the copy.
    const next = createVoiceHome({ storage, shelf: s, encode: byText, now })
    expect(next.getSnapshot().refused).toMatchObject([
      { id: "n1", retrying: true },
    ])
    // One let go before, its removal cut short, goes.
    s.held.set("gone", new Blob(["z"]))
    storage.setItem("some-ui:sound-let-go:voice-home", '["gone","n1"]')
    next.sweep()
    await vi.waitFor(() => {
      expect(s.held.has("gone")).toBe(false)
    })
    expect(s.held.has("n1")).toBe(true)
    // Its store offers it again, its fields as they are now.
    const offered = { ...note("n1"), fields: { scenario: "in.sack" } }
    await expect(next.copy(offered, new Blob(["a"]))).resolves.toBe("copied")
    expect(next.getSnapshot().refused).toEqual([])
    expect(next.getSnapshot().waiting).toEqual([offered])
  })

  it("keeps a refusal's copy, and sends it straight, when the record of trying it again can't be kept (VO3)", async () => {
    const s = shelf()
    const backing = memoryStorage()
    let full = false
    const storage = {
      ...backing,
      setItem: (key: string, value: string): void => {
        if (full) throw new Error("quota")
        backing.setItem(key, value)
      },
    }
    const home = createVoiceHome({ storage, shelf: s, encode: byText, now })
    home.follow(pairing)
    await home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "x",
      because: "fields",
    })
    home.retry("n1")
    full = true
    await expect(home.copy(note("n1"), new Blob(["a"]))).resolves.toBe(
      "roomless"
    )
    await expect(s.held.get("n1")?.text()).resolves.toBe("a")
    expect(home.getSnapshot().refused.map(({ id }) => id)).toEqual(["n1"])
    home.goStraight([
      {
        note: note("n1"),
        audio: (): Promise<Blob> => Promise.resolve(new Blob(["a"])),
      },
    ])
    expect(home.keeping.state().waiting.map(({ id }) => id)).toEqual(["n1"])
  })

  it("waits with the copy it kept, the same audio, on a shelf with no room for another", async () => {
    const s = shelf(1)
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode: byText,
      now,
    })
    home.follow(pairing)
    await home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "x",
      because: "fields",
    })
    home.retry("n1")
    await expect(home.copy(note("n1"), new Blob(["a"]))).resolves.toBe("copied")
    expect(home.getSnapshot().waiting.map(({ id }) => id)).toEqual(["n1"])
  })

  it("stays refused, its copy as it was, when other audio is offered under its id", async () => {
    const { home, s } = await refused("other-recording", "the first")
    home.retry("n1")
    await expect(home.copy(note("n1"), new Blob(["another"]))).resolves.toBe(
      "unkept"
    )
    await expect(s.held.get("n1")?.text()).resolves.toBe("the first")
    expect(home.settled("n1")).toBe(true)
    expect(home.getSnapshot().refused[0]?.retrying).toBeUndefined()
    // Asked again, the same audio goes.
    home.retry("n1")
    await expect(home.copy(note("n1"), new Blob(["the first"]))).resolves.toBe(
      "copied"
    )
    expect(home.getSnapshot().waiting.map(({ id }) => id)).toEqual(["n1"])
  })

  it("copies a note never refused over a copy nothing names, whatever it holds", async () => {
    const s = shelf()
    s.held.set("n1", new Blob(["left from a launch that never named it"]))
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: s,
      encode: byText,
      now,
    })
    await expect(home.copy(note("n1"), new Blob(["a"]))).resolves.toBe("copied")
    await expect(s.held.get("n1")?.text()).resolves.toBe("a")
  })

  it("leaves a note tried again refused when its store has no recording of it", async () => {
    const { home, s } = await refused("gone")
    home.retry("n1")
    home.unretry("n1")
    expect(home.settled("n1")).toBe(true)
    expect(home.getSnapshot().refused[0]?.retrying).toBeUndefined()
    // Nothing for a note not tried again.
    const before = home.getSnapshot()
    home.unretry("n1")
    home.unretry("other")
    expect(home.getSnapshot()).toBe(before)
    expect(s.held.has("n1")).toBe(true)
  })

  it("is offered again by its store when its recording was gone", async () => {
    const home = createVoiceHome({
      storage: memoryStorage(),
      shelf: shelf(),
      encode,
      now,
    })
    home.follow(pairing)
    await home.copy(note("n1"), new Blob(["a"]))
    home.keeping.answered({
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "gone",
      because: "gone",
    })
    home.retry("n1")
    expect(home.getSnapshot().waiting).toEqual([])
    expect(home.settled("n1")).toBe(false)
    await expect(home.copy(note("n1"), new Blob(["a"]))).resolves.toBe("copied")
    expect(home.getSnapshot().waiting).toEqual([note("n1")])
  })
})
