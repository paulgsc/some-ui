import type { KeyedStorage } from "@some-ui/core-utils"
import { createListeners } from "@some-ui/core-utils"
import { ROOM_PAGE_WORDS } from "@some-ui/shared"
import type { Speaker, SpeechOutcome } from "@some-ui/speech"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { ReadAloudScreen } from "@topik/components/topik/read-aloud/read-aloud-screen"
import type { LensRecordRefusal } from "@topik/lib/topik/adapter/lens-record-store"
import type { ReadAloudStore } from "@topik/lib/topik/adapter/read-aloud-store"
import {
  createReadAloudStore,
  READ_ALOUD_STORAGE_KEYS,
} from "@topik/lib/topik/adapter/read-aloud-store"
import { LENS_NO_ROOM } from "@topik/lib/topik/read-aloud/lens/no-room-words"
import {
  REPO_SETS as DECK,
  LEVEL_ONE_LENS_SET,
  LEVEL_ONE_SET,
  REPO_LENS,
} from "@topik/lib/topik/read-aloud/repo-sets"
import { buildSet } from "@topik/lib/topik/read-aloud/set-builder"
import type { Tally } from "@topik/lib/topik/read-aloud/tally"
import { tallyKey } from "@topik/lib/topik/read-aloud/tally"
import { SITTING_MS } from "@topik/lib/topik/read-aloud/timing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

function fakeSpeech(): Speaker {
  return {
    available: true,
    say: (_text, options): Promise<SpeechOutcome> => {
      options.onStart?.()
      return new Promise<SpeechOutcome>((resolve) => {
        const timer = setTimeout(() => resolve({ kind: "heard" }), 600)
        options.signal?.addEventListener("abort", () => {
          clearTimeout(timer)
          resolve({ kind: "cancelled" })
        })
      })
    },
    stop: () => undefined,
    muted: false,
    subscribe: () => () => undefined,
    describe: () => ({
      platform: "browser",
      voice: null,
      availability: "available",
    }),
  }
}

/** 28 September 2026, midday, local time. */
const NOON = new Date(2026, 8, 28, 12).getTime()

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const glyphs = (): string | null =>
  document
    .querySelector('[data-slot="read-aloud-glyphs"]')
    ?.getAttribute("aria-label") ?? null

beforeEach(() => {
  vi.useFakeTimers({ now: NOON })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("ReadAloudScreen, at the end of a sitting", () => {
  /** Reaches the end of a sitting, with the screen mounted on `store`. */
  async function sittingOver(store: ReadAloudStore): Promise<void> {
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={fakeSpeech()}
        deck={DECK}
        store={store}
        onExit={() => undefined}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /^read aloud$/i }))
    expect(screen.queryByRole("group", { name: ANSWERS })).toBeNull()
    // Every screen ends within two minutes (Rem. 4.10): the sitting is over
    // soon after its thirty.
    await advance(SITTING_MS + 3 * 60_000)
    expect(screen.getByRole("group", { name: ANSWERS })).toBeTruthy()
  }
  const ANSWERS = "About the sentences"
  const saved = (): string | null =>
    document.querySelector('[data-slot="read-aloud-feedback-saved"]')
      ?.textContent || null

  it("asks for the two answers, keeps each on the phone with its own date, and takes one back", async () => {
    const store = createReadAloudStore(memoryStorage())
    await sittingOver(store)
    const easy = screen.getByRole("button", { name: "Too easy" })
    const repeats = screen.getByRole("button", { name: "Too many repeats" })
    expect(easy.getAttribute("aria-pressed")).toBe("false")
    expect(saved()).toBeNull()

    fireEvent.click(easy)
    const first = new Date(Date.now()).toISOString()
    expect(easy.getAttribute("aria-pressed")).toBe("true")
    expect(saved()).toMatch(/^Saved on this phone: Too easy\./)
    expect(store.feedback()).toEqual({
      tooEasy: { at: first },
      tooManyRepeats: null,
    })

    await advance(60_000)
    fireEvent.click(repeats)
    const second = new Date(Date.now()).toISOString()
    expect(saved()).toMatch(/Too easy and Too many repeats/)
    expect(store.feedback()).toEqual({
      tooEasy: { at: first },
      tooManyRepeats: { at: second },
    })

    fireEvent.click(easy)
    fireEvent.click(repeats)
    expect(saved()).toBeNull()
    expect(store.feedback()).toBeNull()
  })

  it("shows an answer given at an earlier sitting, still pressed", async () => {
    const store = createReadAloudStore(memoryStorage())
    store.saveFeedback({
      tooEasy: null,
      tooManyRepeats: { at: new Date(NOON).toISOString() },
    })
    await sittingOver(store)
    expect(
      screen
        .getByRole("button", { name: "Too many repeats" })
        .getAttribute("aria-pressed")
    ).toBe("true")
    expect(
      screen
        .getByRole("button", { name: "Too easy" })
        .getAttribute("aria-pressed")
    ).toBe("false")
  })

  it("says so when the phone cannot keep an answer, and shows what it holds", async () => {
    const base = memoryStorage()
    const held = createReadAloudStore(base)
    held.saveFeedback({
      tooEasy: { at: new Date(NOON).toISOString() },
      tooManyRepeats: null,
    })
    const storage: KeyedStorage = {
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (key === READ_ALOUD_STORAGE_KEYS.feedback) throw new Error("quota")
        base.setItem(key, value)
      },
      removeItem: (key) => base.removeItem(key),
    }
    await sittingOver(createReadAloudStore(storage))
    const pressed = (name: string): string | null =>
      screen.getByRole("button", { name }).getAttribute("aria-pressed")
    expect(pressed("Too easy")).toBe("true")

    fireEvent.click(screen.getByRole("button", { name: "Too many repeats" }))
    expect(saved()).toBe("This phone couldn't keep that.")
    // The buttons show the answer the phone still holds, not the one tapped.
    expect(pressed("Too many repeats")).toBe("false")
    expect(pressed("Too easy")).toBe("true")
    expect(held.feedback()).toMatchObject({ tooManyRepeats: null })
  })
})

describe("ReadAloudScreen", () => {
  it("starts the grammar lens beside read-aloud, and comes back from it", () => {
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={fakeSpeech()}
        deck={DECK}
        lensDeck={REPO_LENS}
        store={createReadAloudStore(memoryStorage())}
        onExit={() => undefined}
      />
    )
    expect(screen.getByRole("button", { name: /^read aloud$/i })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /grammar lens/i }))
    expect(document.querySelector('[data-slot="lens-card"]')).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /back to read-aloud/i }))
    expect(screen.getByRole("button", { name: /^read aloud$/i })).toBeTruthy()
  })

  it("says on its start screen why the lens record keeps no new answers, and follows it by itself (Rem. 4.18, PO1)", () => {
    let why: LensRecordRefusal | null = null
    const listeners = createListeners()
    const now = (next: LensRecordRefusal | null): void => {
      act(() => {
        why = next
        listeners.notify()
      })
    }
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={null}
        deck={DECK}
        lensDeck={REPO_LENS}
        store={createReadAloudStore(memoryStorage())}
        lensRecord={{
          add: () => undefined,
          noRoom: () => why,
          subscribe: listeners.add,
        }}
        onExit={() => undefined}
      />
    )
    const line = (): string | undefined =>
      document.querySelector('[data-slot="lens-record-room"]')?.textContent
    expect(line()).toBeUndefined()
    // Which home the phone is paired with isn't read yet.
    now("checking")
    expect(line()).toContain(LENS_NO_ROOM.record.checking)
    expect(line()).not.toContain("until a home")
    now("untilHome")
    expect(line()).toContain(LENS_NO_ROOM.record.untilHome)
    expect(line()).toContain(ROOM_PAGE_WORDS.sendHome.where)
    // Home has no part in a record this phone couldn't write.
    now("notKept")
    expect(line()).toContain(LENS_NO_ROOM.record.notKept)
    expect(line()).toContain(ROOM_PAGE_WORDS.phoneStorage.where)
    now(null)
    expect(line()).toBeUndefined()
  })

  it("offers the grammar lens where nothing can speak (Cor. 4.8)", () => {
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={null}
        deck={DECK}
        lensDeck={REPO_LENS}
        store={createReadAloudStore(memoryStorage())}
        onExit={() => undefined}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /grammar lens/i }))
    expect(document.querySelector('[data-slot="lens-card"]')).not.toBeNull()
  })

  it("opens a lens set on the grammar lens, and leaves to where it came from", () => {
    const onExit = vi.fn()
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={fakeSpeech()}
        deck={LEVEL_ONE_LENS_SET}
        store={createReadAloudStore(memoryStorage())}
        onExit={onExit}
      />
    )
    expect(document.querySelector('[data-slot="lens-card"]')).not.toBeNull()
    expect(screen.queryByRole("button", { name: /^read aloud$/i })).toBeNull()
    fireEvent.click(
      screen.getByRole("button", { name: /stop the grammar lens/i })
    )
    expect(onExit).toHaveBeenCalledOnce()
  })

  it("offers a read-aloud set no grammar lens", () => {
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={fakeSpeech()}
        deck={LEVEL_ONE_SET}
        lensDeck={REPO_LENS}
        store={createReadAloudStore(memoryStorage())}
        onExit={() => undefined}
      />
    )
    expect(screen.getByRole("button", { name: /^read aloud$/i })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /grammar lens/i })).toBeNull()
    expect(
      document.querySelector('[data-slot="read-aloud-lens-about"]')
    ).toBeNull()
  })

  it("records what ran and keeps each word's pace", async () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={fakeSpeech()}
        deck={DECK}
        store={store}
        onExit={() => undefined}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /^read aloud$/i }))
    for (let tick = 0; tick < 2000; tick += 1) {
      if (document.querySelector('[data-slot="read-aloud-summary"]')) break
      await advance(200)
    }
    const saved = createReadAloudStore(storage)
    expect(saved.record().totals.reps).toBe(10)
    expect(saved.record().totals.sets).toBe(1)
    expect(saved.record().days.map((day) => day.day)).toEqual(["2026-09-28"])
    expect(Object.keys(saved.paces()).length).toBeGreaterThan(0)
    // The set finished, so there is nothing to resume.
    expect(saved.progress(1, DECK.id)).toBeNull()
  })

  it("shows the record on its start screen", () => {
    const store = createReadAloudStore(memoryStorage())
    store.count({ type: "rep", creditMs: 90_000 }, "2026-09-28")
    store.count({ type: "set" }, "2026-09-20")
    render(
      <ReadAloudScreen
        topikLevel={5}
        speech={fakeSpeech()}
        deck={DECK}
        store={store}
        onExit={() => undefined}
      />
    )
    expect(
      document.querySelector('[data-slot="read-aloud-level"]')?.textContent
    ).toBe("TOPIK 3")
    const record = screen.getByLabelText("Your reading aloud")
    expect(record.textContent).toContain("Today1 read · 0 sets · 2 min")
    expect(record.textContent).toContain("In all1 read · 1 set · 2 min")
  })

  it("picks an unfinished set up at its next rep in a later sitting", async () => {
    const storage = memoryStorage()
    const first = render(
      <ReadAloudScreen
        topikLevel={2}
        speech={fakeSpeech()}
        deck={DECK}
        store={createReadAloudStore(storage)}
        onExit={() => undefined}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /^read aloud$/i }))
    const firstItem = glyphs()
    // Let the first rep run to the end, then leave.
    for (let tick = 0; tick < 500 && glyphs() === firstItem; tick += 1) {
      await advance(200)
    }
    const secondItem = glyphs()
    expect(secondItem).not.toBe(firstItem)
    first.unmount()

    render(
      <ReadAloudScreen
        topikLevel={2}
        speech={fakeSpeech()}
        deck={DECK}
        store={createReadAloudStore(storage)}
        onExit={() => undefined}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /continue/i }))
    expect(glyphs()).toBe(secondItem)
  })

  it("starts afresh when the unfinished set was drawn from an earlier copy of the deck", () => {
    const store = createReadAloudStore(memoryStorage())
    store.saveProgress(2, DECK.id, {
      queue: [
        {
          role: "rep",
          item: {
            kind: "word",
            key: "w:gone:없어요",
            wordId: "gone",
            text: "없어요",
            lineId: "a-line-since-replaced",
            syllables: 3,
          },
        },
      ],
      returns: {},
      counted: 1,
      reported: false,
    })
    render(
      <ReadAloudScreen
        topikLevel={2}
        speech={fakeSpeech()}
        deck={DECK}
        store={store}
        onExit={() => undefined}
      />
    )
    expect(screen.queryByRole("button", { name: /continue/i })).toBeNull()
    expect(screen.getByRole("button", { name: /^read aloud$/i })).toBeTruthy()
  })
})

/** When the other phone showed it. */
const AT_HOME = "2026-08-01T09:00:00.000Z"

describe("ReadAloudScreen's tally (Rem. 7.5)", () => {
  const YESTERDAY = new Date(2026, 8, 27, 12).toISOString()
  /** Every sentence of the deck shown once, read to the end, yesterday. */
  const SEEN_YESTERDAY: Tally = Object.fromEntries(
    DECK.lines.map((line) => [
      tallyKey({ lineId: line.id, text: line.korean }),
      { first: YESTERDAY, last: YESTERDAY, shown: 1, read: 1 },
    ])
  )

  const show = (store: ReadAloudStore): ReturnType<typeof render> =>
    render(
      <ReadAloudScreen
        topikLevel={1}
        speech={fakeSpeech()}
        deck={DECK}
        store={store}
        onExit={() => undefined}
      />
    )
  const rep = (): HTMLElement | null =>
    document.querySelector<HTMLElement>('[data-slot="read-aloud-rep"]')
  const chip = (): HTMLElement | null =>
    document.querySelector<HTMLElement>('[data-slot="read-aloud-mark"]')

  /** Run until the set's summary shows. */
  async function toSummary(): Promise<void> {
    for (let tick = 0; tick < 3000; tick += 1) {
      if (document.querySelector('[data-slot="read-aloud-summary"]')) return
      await advance(100)
    }
    throw new Error("the set never ended")
  }

  /** Run until a sentence's rep is on its first step. */
  async function toSentence(): Promise<void> {
    fireEvent.click(screen.getByRole("button", { name: /^read aloud$/i }))
    for (let tick = 0; tick < 3000; tick += 1) {
      if (rep()?.dataset["kind"] === "sentence") return
      await advance(100)
    }
    throw new Error("no sentence came")
  }

  it("keeps a sentence's first showing and its reading to the end on the phone, as the rep runs", async () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    show(store)
    await toSentence()
    expect(chip()?.textContent).toBe("New")
    const shown = store.tally()
    const [lineId] = Object.keys(shown)
    expect(Object.keys(shown)).toHaveLength(1)
    expect(shown[lineId ?? ""]).toEqual({
      first: new Date(NOON).toISOString(),
      last: new Date(NOON).toISOString(),
      shown: 1,
      read: 0,
    })
    // The rep runs to the end: it is read once, and shown no more.
    for (let tick = 0; tick < 3000; tick += 1) {
      if ((store.tally()[lineId ?? ""]?.read ?? 0) > 0) break
      await advance(100)
    }
    expect(store.tally()[lineId ?? ""]).toMatchObject({ shown: 1, read: 1 })
  })

  it("calls a sentence Seen before in a later sitting, from what the phone kept, across a restart", async () => {
    const storage = memoryStorage()
    createReadAloudStore(storage).saveTally(SEEN_YESTERDAY)
    show(createReadAloudStore(storage))
    await toSentence()
    expect(chip()?.textContent).toBe("Seen before")
    const rows = createReadAloudStore(storage).tally()
    const counts = Object.values(rows).map((row) => row.shown)
    expect(counts.filter((n) => n === 2)).toHaveLength(1)
    expect(counts.filter((n) => n === 1)).toHaveLength(DECK.lines.length - 1)
  })

  it("dates the facts against today", async () => {
    const storage = memoryStorage()
    createReadAloudStore(storage).saveTally(SEEN_YESTERDAY)
    show(createReadAloudStore(storage))
    await toSentence()
    fireEvent.click(screen.getByRole("button", { name: /^seen before/i }))
    const sheet = screen.getByRole("dialog").textContent
    expect(sheet).toContain("First shownyesterday")
    expect(sheet).toContain("Last showntoday")
    expect(sheet).toContain("Kept on this phone, since yesterday.")
  })

  it("runs the drill on when the phone cannot keep the tally, and says so in the sheet", async () => {
    const base = memoryStorage()
    const storage: KeyedStorage = {
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (key === READ_ALOUD_STORAGE_KEYS.tally) throw new Error("quota")
        base.setItem(key, value)
      },
      removeItem: (key) => base.removeItem(key),
    }
    show(createReadAloudStore(storage))
    await toSentence()
    // The mark and the sheet still work from what the screen holds.
    expect(chip()?.textContent).toBe("New")
    fireEvent.click(screen.getByRole("button", { name: /^new/i }))
    expect(screen.getByRole("dialog").textContent).toContain(
      "This phone couldn't keep this, so it lasts only until you close it."
    )
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    await toSummary()
    expect(createReadAloudStore(base).tally()).toEqual({})
    expect(createReadAloudStore(base).record().totals.reps).toBe(10)
  })

  it("clears the tally on a second press and leaves the practice record alone", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.saveTally(SEEN_YESTERDAY)
    store.count({ type: "rep", creditMs: 90_000 }, "2026-09-28")
    show(store)
    fireEvent.click(
      screen.getByRole("button", { name: "Clear what is kept about sentences" })
    )
    expect(Object.keys(store.tally())).toHaveLength(DECK.lines.length)
    fireEvent.click(screen.getByRole("button", { name: "Clear it" }))
    expect(store.tally()).toEqual({})
    expect(createReadAloudStore(storage).tally()).toEqual({})
    expect(store.record().totals.reps).toBe(1)
    expect(screen.getByRole("status").textContent).toContain("Cleared.")
  })

  it("says as it asks how much a clear takes, home's joined since the screen opened among it (KPT1)", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.saveTally({
      "other:1": { shown: 1, read: 1, first: AT_HOME, last: AT_HOME },
    })
    show(store)
    expect(screen.getByText(/1 sentence was shown/)).toBeTruthy()
    const row = { shown: 7, read: 5, first: AT_HOME, last: AT_HOME }
    store.joinTally({ "other:2": row, "other:3": row }, null)
    fireEvent.click(
      screen.getByRole("button", { name: "Clear what is kept about sentences" })
    )
    expect(
      screen.getByText(/This clears when 3 sentences were shown/)
    ).toBeTruthy()
  })

  it("keeps what it holds, and says so, when the phone cannot clear it", () => {
    const base = memoryStorage()
    createReadAloudStore(base).saveTally(SEEN_YESTERDAY)
    const storage: KeyedStorage = {
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (key === READ_ALOUD_STORAGE_KEYS.tallyCleared)
          throw new Error("quota")
        base.setItem(key, value)
      },
      removeItem: (key) => base.removeItem(key),
    }
    show(createReadAloudStore(storage))
    fireEvent.click(
      screen.getByRole("button", { name: "Clear what is kept about sentences" })
    )
    fireEvent.click(screen.getByRole("button", { name: "Clear it" }))
    expect(screen.getByRole("alert").textContent).toContain(
      "This phone couldn't clear it."
    )
    expect(Object.keys(createReadAloudStore(base).tally())).toHaveLength(
      DECK.lines.length
    )
    expect(
      screen.getByRole("button", { name: "Clear what is kept about sentences" })
    ).toBeTruthy()
  })

  it("keeps a reading and the next showing, though both come in one step before the screen renders", async () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    // Two sentences side by side: the first ends and the second begins in one step.
    const [one, two] = buildSet(DECK, { level: 1, seedKey: "tally" }).filter(
      (item) => item.kind === "sentence"
    )
    if (!one || !two) throw new Error("the deck has too few sentences")
    store.saveProgress(1, DECK.id, {
      queue: [one, two].map((item) => ({ item, role: "rep" as const })),
      returns: {},
      counted: 0,
      reported: false,
    })
    show(store)
    fireEvent.click(screen.getByRole("button", { name: /continue/i }))
    await toSummary()
    const rows = store.tally()
    expect(Object.keys(rows).sort()).toEqual(
      [tallyKey(one), tallyKey(two)].sort()
    )
    for (const row of Object.values(rows)) {
      expect(row).toMatchObject({ shown: 1, read: 1 })
    }
  })

  it("counts on from what home's joined while the lesson was open (KPT1)", async () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    const [one] = buildSet(DECK, { level: 1, seedKey: "tally" }).filter(
      (item) => item.kind === "sentence"
    )
    if (!one) throw new Error("the deck has no sentence")
    store.saveProgress(1, DECK.id, {
      queue: [{ item: one, role: "rep" }],
      returns: {},
      counted: 0,
      reported: false,
    })
    show(store)
    // Home's come in with the lesson on screen, before its first showing...
    const row = { shown: 7, read: 5, first: AT_HOME, last: AT_HOME }
    store.joinTally({ [tallyKey(one)]: row, "other:1": row }, null)
    fireEvent.click(screen.getByRole("button", { name: /continue/i }))
    expect(store.tally()[tallyKey(one)]).toMatchObject({ shown: 8, read: 5 })
    // ...and more as the sentence is being read.
    store.joinTally({ "other:2": row }, null)
    await toSummary()
    expect(store.tally()["other:2"]).toEqual(row)
    expect(store.tally()[tallyKey(one)]).toMatchObject({ shown: 8, read: 6 })
    expect(store.tally()["other:1"]).toEqual(row)
  })

  it("keeps what is shown though this phone's clock is behind the clear (KPT1)", async () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    const [one] = buildSet(DECK, { level: 1, seedKey: "tally" }).filter(
      (item) => item.kind === "sentence"
    )
    if (!one) throw new Error("the deck has no sentence")
    store.saveProgress(1, DECK.id, {
      queue: [{ item: one, role: "rep" }],
      returns: {},
      counted: 0,
      reported: false,
    })
    store.clearTally("2040-01-01T00:00:00.000Z")
    show(store)
    fireEvent.click(screen.getByRole("button", { name: /continue/i }))
    await toSummary()
    expect(store.tally()[tallyKey(one)]).toMatchObject({ shown: 1, read: 1 })
  })
})
