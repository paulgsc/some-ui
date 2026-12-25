/** @vitest-environment jsdom */
import type * as VoiceCapture from "@some-ui/voice-capture"
import type { TakeKept, TakeShelf } from "@some-ui/voice-capture"
import { microphoneOwner } from "@some-ui/voice-capture"
import {
  memorySaving,
  memoryShelf,
  simulatedMicrophone,
  simulatedPlayer,
} from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as SceneVoice from "@/lib/scene-voice"
import { SCENE_NOTES_KEPT, SCENE_NOTES_MAX } from "@/lib/scene-voice/budget"
import type {
  KeptSceneNote,
  PhoneSceneVoice,
  SceneVoicePorts,
} from "@/lib/scene-voice/runtime"
import { createSceneVoice, NEXT_SCENE } from "@/lib/scene-voice/runtime"
import type { MarkOwing } from "@/lib/voice-marks"

// The phone's own shelf, in memory, for the one test over `./index`, which
// makes its own: the package is the real one but for where its sound sits.
const onPhone = vi.hoisted((): { shelf: TakeShelf | null } => ({ shelf: null }))
// oxlint-disable-next-line one-owner/no-hand-written-microphone -- the real package and its microphone owner; only the shelf is `memorySaving`.
vi.mock("@some-ui/voice-capture", async (actual) => {
  const real = await actual<typeof VoiceCapture>()
  return {
    ...real,
    savingShelf: (
      options: Parameters<typeof real.savingShelf>[0]
    ): ReturnType<typeof real.savingShelf> =>
      onPhone.shelf === null
        ? real.savingShelf(options)
        : memorySaving(onPhone.shelf),
  }
})

/** The draft's list in memory, as the phone's keeps it (`./index`). */
function memoryNotes(
  listed: Array<KeptSceneNote>,
  stores = true,
  removes = (): boolean => true,
  asides = (): boolean => true
): SceneVoicePorts["notes"] {
  const write = (next: Array<KeptSceneNote>): boolean => {
    if (!stores) return false
    listed.splice(0, listed.length, ...next)
    return true
  }
  return {
    read: () => [...listed],
    add: (note, supersedes): void => {
      write([
        ...listed.map((other): KeptSceneNote =>
          other.id === supersedes ? { ...other, standing: "earlier" } : other
        ),
        note,
      ])
    },
    remove: (ids): boolean =>
      removes() && write(listed.filter(({ id }) => !ids.includes(id))),
    prompted: (ids): boolean =>
      write(
        listed.map((note) =>
          ids.includes(note.id) ? { ...note, prompted: true } : note
        )
      ),
    setAside: (ids, at): boolean =>
      asides() &&
      write(
        listed.map((note): KeptSceneNote =>
          ids.includes(note.id) && note.standing !== "set-aside"
            ? { ...note, standing: "set-aside", setAsideAt: at }
            : note
        )
      ),
  }
}

function phone(
  listed: Array<KeptSceneNote> = [],
  {
    stores = true,
    removes,
    asides,
    kept = (): TakeKept => ({ place: "phone" }),
    marks,
  }: {
    stores?: boolean
    /** Whether the list stores a note let go; it does unless said. */
    removes?: () => boolean
    /** Whether the list stores a note set aside; it does unless said. */
    asides?: () => boolean
    kept?: (id: string) => TakeKept
    /** What owes a note's set-aside mark; one that always keeps unless said. */
    marks?: MarkOwing
  } = {}
): {
  voice: PhoneSceneVoice
  audio: ReturnType<typeof memoryShelf>
  listed: Array<KeptSceneNote>
  /** Whose audio alone the store was told to let go, home holding it. */
  audioLeft: Array<string>
} {
  const mic = simulatedMicrophone({ now: Date.now })
  const audio = memoryShelf()
  const audioLeft: Array<string> = []
  let next = 0
  const voice = createSceneVoice({
    startRecording: mic.startRecording,
    owner: microphoneOwner(),
    player: simulatedPlayer(),
    audio,
    notes: memoryNotes(listed, stores, removes, asides),
    saving: () => undefined,
    now: Date.now,
    newId: () => `n${(next += 1)}`,
    kept,
    letGoAudio: (homeHolds) => {
      audioLeft.push(
        ...listed.map(({ id }) => id).filter((id) => homeHolds.has(id))
      )
      return Promise.resolve()
    },
    back: () => Promise.resolve(null),
    marks,
  })
  return { voice, audio, listed, audioLeft }
}

const pass = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms)
}

/** One take of `ms`, tapped on and off, as the scene's button does. */
async function talk(
  voice: ReturnType<typeof createSceneVoice>,
  ms = 4_000,
  supersedes: string | null = null
): Promise<void> {
  voice.pattern.tap(NEXT_SCENE, supersedes)
  await pass(ms)
  voice.pattern.tap(NEXT_SCENE)
  await pass()
}

const ids = (voice: ReturnType<typeof createSceneVoice>): Array<string> =>
  voice.getSnapshot().notes.map(({ id }) => id)

const note = (
  id: string,
  extra: Partial<KeptSceneNote> = {}
): KeptSceneNote => ({
  id,
  durationMs: 1_000,
  mimeType: "audio/webm",
  ...extra,
})

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("createSceneVoice", () => {
  it("keeps each take as a note in the draft: its audio, then its entry, with when", async () => {
    const { voice, audio, listed } = phone()
    await talk(voice)
    await talk(voice)
    expect(await audio.ids()).toEqual(["n1", "n2"])
    expect(ids(voice)).toEqual(["n1", "n2"])
    expect(voice.getSnapshot()).toMatchObject({ taking: false, noRoom: null })
    expect(voice.pattern.getSnapshot().ended?.ending).toBe("kept")
    // When it was kept, for home (LA13).
    expect(listed[0]?.at).toMatch(/^\d{4}-\d\d-\d\dT/)
  })

  it("sets a note aside, kept with its audio, and out of what an ask names (D3)", async () => {
    const { voice, audio, listed } = phone()
    await talk(voice)
    await talk(voice)
    voice.pattern.letGo("n1", "phone")
    expect(ids(voice)).toEqual(["n2"])
    expect(listed.map(({ id, standing }) => [id, standing])).toEqual([
      ["n1", "set-aside"],
      ["n2", undefined],
    ])
    // When it was let go, for home's mark (MIC2).
    expect(listed[0]?.setAsideAt).toMatch(/^\d{4}-\d\d-\d\dT/)
    expect(listed[1]?.setAsideAt).toBeUndefined()
    expect(await audio.ids()).toEqual(["n1", "n2"])
  })

  it("sets a note aside only once its mark is owed, and takes the mark back when the list won't store it (LA13)", async () => {
    let keeps = false
    const unowed: Array<string> = []
    const marks: MarkOwing = {
      owe: () => keeps,
      unowe: (id): void => {
        unowed.push(id)
      },
    }
    const { voice, listed } = phone([], { marks })
    await talk(voice)
    voice.pattern.letGo("n1", "phone")
    expect(listed[0]?.standing).toBeUndefined()
    expect(voice.pattern.getSnapshot().setAside).toBeNull()

    keeps = true
    const refusing = phone([], { marks, asides: () => false })
    await talk(refusing.voice)
    refusing.voice.pattern.letGo("n1", "phone")
    expect(refusing.listed[0]?.standing).toBeUndefined()
    expect(unowed).toEqual(["n1"])
  })

  it("takes back the set-aside line when the phone won't store the note set aside", async () => {
    const { voice, listed } = phone([], { asides: () => false })
    await talk(voice)
    voice.pattern.letGo("n1", "phone")
    expect(voice.pattern.getSnapshot().setAside).toBeNull()
    expect(ids(voice)).toEqual(["n1"])
    expect(listed[0]?.standing).toBeUndefined()
  })

  it("lets the whole scene go by setting every note in the draft aside, kept", async () => {
    const { voice, audio, listed } = phone()
    await talk(voice)
    await talk(voice)
    voice.letGoScene()
    expect(ids(voice)).toEqual([])
    expect(listed.map(({ standing }) => standing)).toEqual([
      "set-aside",
      "set-aside",
    ])
    expect(await audio.ids()).toEqual(["n1", "n2"])
  })

  it("keeps the note a Redo records again, out of the draft, beside the new one (D2)", async () => {
    const { voice, listed } = phone()
    await talk(voice)
    await talk(voice, 4_000, "n1")
    expect(ids(voice)).toEqual(["n2"])
    expect(listed.map(({ id, standing }) => [id, standing])).toEqual([
      ["n1", "earlier"],
      ["n2", undefined],
    ])
  })

  it("lets go of a note home holds once a held ask carried it or it is out of the draft, and until then of its audio alone (LG1)", async () => {
    const { voice, audio, audioLeft } = phone()
    for (let n = 0; n < 4; n += 1) await talk(voice)
    voice.pattern.letGo("n4", "home")
    voice.letGo(new Set(["n1", "n2", "never-heard"]))
    await pass()
    expect(ids(voice)).toEqual(["n1", "n2", "n3"])
    expect(audioLeft).toEqual(["n1", "n2"])
    voice.prompted(["n2", "n3"])
    voice.letGo(new Set(["n1", "n2", "n4", "never-heard"]))
    await pass()
    expect(await audio.ids()).toEqual(["n1", "n3"])
    expect(ids(voice)).toEqual(["n1", "n3"])
  })

  it("lets go of a note whose audio left before, whatever this phone is paired with now, once it is out of the draft", () => {
    const { voice, listed } = phone([
      note("left", { onHome: true }),
      note("here"),
    ])
    expect(
      voice.getSnapshot().takes.map(({ id, away }) => [id, away ?? false])
    ).toEqual([
      ["left", true],
      ["here", false],
    ])
    voice.letGo(new Set())
    expect(listed).toHaveLength(2)
    voice.letGoScene()
    voice.letGo(new Set())
    expect(listed.map(({ id }) => id)).toEqual(["here"])
  })

  it("says where each note is kept, from the voice lane (MIC3)", async () => {
    const { voice } = phone([], {
      kept: (id) =>
        id === "n1" ? { place: "home", since: null } : { place: "going" },
    })
    await talk(voice)
    await talk(voice)
    expect(
      voice.getSnapshot().takes.map(({ id, kept }) => [id, kept?.place])
    ).toEqual([
      ["n1", "home"],
      ["n2", "going"],
    ])
  })

  it("caps the draft at five, and lets notes out of it count only toward the phone's twenty", async () => {
    const { voice } = phone()
    await talk(voice)
    await talk(voice)
    await talk(voice)
    // Three notes and two Redos: the draft still has room for two more.
    await talk(voice, 4_000, "n3")
    await talk(voice, 4_000, "n4")
    expect(ids(voice)).toEqual(["n1", "n2", "n5"])
    expect(voice.getSnapshot().noRoom).toBeNull()
    await talk(voice)
    await talk(voice)
    expect(ids(voice)).toHaveLength(SCENE_NOTES_MAX)
    // A new scene starts with room, the old notes set aside and kept.
    voice.letGoScene()
    await talk(voice)
    expect(ids(voice)).toEqual(["n8"])
  })

  it("at the phone's twenty, makes room with the oldest home holds out of the draft, and refuses while there is none", async () => {
    const aside = Array.from({ length: SCENE_NOTES_KEPT - 1 }, (_, index) =>
      note(`aside-${index}`, {
        standing: "set-aside",
        at: new Date(index * 1_000).toISOString(),
      })
    )
    const home = new Set<string>()
    let read = false
    const { voice, listed } = phone([note("draft"), ...aside], {
      kept: (id) =>
        home.has(id)
          ? { place: "home", since: null }
          : { place: read ? "going" : "unknown" },
    })
    // Which home the phone is paired with isn't read yet (PO1, #4198).
    expect(voice.getSnapshot()).toMatchObject({ noRoom: "checking" })
    read = true
    voice.recount()
    expect(voice.getSnapshot()).toMatchObject({ noRoom: "untilHome" })
    await talk(voice)
    expect(voice.pattern.getSnapshot().ended?.ending).toBe("full")
    expect(listed).toHaveLength(SCENE_NOTES_KEPT)
    // Home holds two set aside, and the draft's own note: only one out of
    // the draft makes room, the oldest.
    home.add("aside-3").add("aside-1").add("draft")
    voice.recount()
    expect(voice.getSnapshot().noRoom).toBeNull()
    await talk(voice)
    expect(voice.pattern.getSnapshot().ended?.ending).toBe("kept")
    expect(listed.map(({ id }) => id)).not.toContain("aside-1")
    expect(listed.map(({ id }) => id)).toContain("aside-3")
    expect(listed).toHaveLength(SCENE_NOTES_KEPT)
    expect(ids(voice)).toEqual(["draft", "n1"])
  })

  it("keeps nothing when the room it makes at twenty is not stored, dropping none home lacks (RM1)", async () => {
    const aside = Array.from({ length: SCENE_NOTES_KEPT - 1 }, (_, index) =>
      note(`aside-${index}`, {
        standing: "set-aside",
        at: new Date(index * 1_000).toISOString(),
      })
    )
    const { voice, listed, audio } = phone([note("draft"), ...aside], {
      removes: () => false,
      kept: (id) =>
        id === "aside-0" ? { place: "home", since: null } : { place: "going" },
    })
    expect(voice.getSnapshot().noRoom).toBeNull()
    await talk(voice)
    expect(voice.pattern.getSnapshot().ended?.ending).toBe("failed")
    expect(listed).toHaveLength(SCENE_NOTES_KEPT)
    expect(listed.map(({ id }) => id)).toContain("aside-0")
    expect(await audio.ids()).toEqual([])
  })
})

it("KS1: finds a note said again before the app was killed, and keeps one said on a full phone", async () => {
  vi.useRealTimers()
  const note = (id: string, second: number): KeptSceneNote => ({
    id,
    durationMs: 3_000,
    mimeType: "audio/webm",
    at: new Date(Date.UTC(2026, 11, 23, 12, 0, second)).toISOString(),
  })
  const KEY = "some-ui:scene-voice"
  localStorage.setItem(KEY, JSON.stringify([note("a", 0)]))
  const shelf = memoryShelf()
  onPhone.shelf = shelf
  await shelf.put("a", new Blob(["a"]))
  await shelf.put("b", new Blob(["b"]), { item: note("b", 1), supersedes: "a" })
  const reopen = async (): Promise<typeof SceneVoice> => {
    vi.resetModules()
    const opened = await import("@/lib/scene-voice")
    opened.sweepSceneVoice()
    await new Promise((resolve) => setTimeout(resolve, 20))
    return opened
  }
  const read = ({
    sceneNotes,
  }: typeof SceneVoice): ReadonlyArray<ReadonlyArray<unknown>> =>
    sceneNotes.read().map(({ id, standing }) => [id, standing])
  const both = [
    ["a", "earlier"],
    ["b", undefined],
  ]
  // No room to list it: shown all the same, and found by the next start too.
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
  expect(read(await reopen())).toEqual(both)
  full.mockRestore()
  const again = await reopen()
  expect(read(again)).toEqual(both)
  expect(await again.sceneNotes.audio("b")).not.toBeNull()
  expect(localStorage.getItem(KEY)).toContain('"b"')

  // Home deleted one for good that only the shelf has: gone once it is read.
  await shelf.put("c", new Blob(["c"]), {
    item: note("c", 2),
    supersedes: null,
  })
  vi.resetModules()
  const last = await import("@/lib/scene-voice")
  expect(await last.letGoDeletedScene(new Set(["c"]))).toBe(true)
  expect(read(last)).toEqual(both)
  await vi.waitFor(async () => {
    expect(await shelf.ids()).toEqual(["a", "b"])
  })

  // And one whose note this build can't read, which no list here names (#4416).
  await shelf.put("unread", new Blob(["u"]))
  expect(await last.letGoDeletedScene(new Set(["unread"]))).toBe(true)
  expect(await shelf.get("unread")).toBeNull()
  await shelf.remove((await shelf.ids()).filter((id) => id.endsWith(":unread")))

  // Deleted too while the mark that its sound left is being written.
  const { put } = shelf
  const writes: Array<() => void> = []
  shelf.put = async (...args): Promise<void> => {
    await new Promise<void>((resolve) => writes.push(resolve))
    await put(...args)
  }
  last.phoneSceneVoice().letGo(new Set(["b"]))
  await vi.waitFor(() => {
    expect(writes).toHaveLength(1)
  })
  const deleting = last.letGoDeletedScene(new Set(["b"]))
  await vi.waitFor(() => {
    expect(read(last)).toEqual([["a", "earlier"]])
  })
  writes[0]?.()
  expect(await deleting).toBe(true)
  await vi.waitFor(async () => {
    expect(await shelf.ids()).toEqual(["a"])
  })
  expect(read(await reopen())).toEqual([["a", "earlier"]])
  onPhone.shelf = null
})
