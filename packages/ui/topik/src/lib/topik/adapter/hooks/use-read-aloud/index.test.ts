import type { EngagementEvent, PlaceOf } from "@some-ui/engagement"
import type { Speaker, SpeechOutcome } from "@some-ui/speech"
import { act, renderHook } from "@testing-library/react"
import type {
  ReadAloudRecordEvent,
  UseReadAloudOptions,
} from "@topik/lib/topik/adapter/hooks/use-read-aloud"
import { useReadAloud } from "@topik/lib/topik/adapter/hooks/use-read-aloud"
import { STARTER_SET } from "@topik/lib/topik/read-aloud/repo-sets"
import type { SetProgress } from "@topik/lib/topik/read-aloud/set-machine"
import {
  audioWaitMs,
  echoMs,
  speechFallbackMs,
} from "@topik/lib/topik/read-aloud/timing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/** How long the fake voice takes to say anything. */
const SPOKEN_MS = 1000

type FakeSpeech = Speaker & { said: Array<string>; stops: number }

function fakeSpeech(): FakeSpeech {
  const speech: FakeSpeech = {
    available: true,
    said: [],
    stops: 0,
    say: (text, options): Promise<SpeechOutcome> => {
      speech.said.push(text)
      options.onStart?.()
      return new Promise<SpeechOutcome>((resolve) => {
        const timer = setTimeout(() => resolve({ kind: "heard" }), SPOKEN_MS)
        options.signal?.addEventListener("abort", () => {
          clearTimeout(timer)
          resolve({ kind: "cancelled" })
        })
      })
    },
    stop: () => {
      speech.stops += 1
    },
    muted: false,
    subscribe: () => () => undefined,
    describe: () => ({
      platform: "browser",
      voice: null,
      availability: "available",
    }),
  }
  return speech
}

type Harness = {
  speech: FakeSpeech
  records: Array<ReadAloudRecordEvent>
  paces: Array<string>
  progress: Array<SetProgress | null>
  options: UseReadAloudOptions
}

function harness(overrides: Partial<UseReadAloudOptions> = {}): Harness {
  const records: Array<ReadAloudRecordEvent> = []
  const paces: Array<string> = []
  const progress: Array<SetProgress | null> = []
  const speech = fakeSpeech()
  return {
    speech,
    records,
    paces,
    progress,
    options: {
      deck: STARTER_SET,
      level: 1,
      speech,
      seedKey: () => "fixed",
      onRecord: (event) => records.push(event),
      onPace: (wordId) => paces.push(wordId),
      onProgress: (left) => progress.push(left),
      ...overrides,
    },
  }
}

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const setVisibility = (state: "hidden" | "visible"): void => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  })
  document.dispatchEvent(new Event("visibilitychange"))
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  setVisibility("visible")
  vi.useRealTimers()
})

describe("useReadAloud", () => {
  it("starts nothing before the learner's first tap", async () => {
    const { options, speech } = harness()
    const { result } = renderHook(() => useReadAloud(options))
    await advance(60_000)
    expect(result.current.started).toBe(false)
    expect(result.current.state.phase.name).toBe("idle")
    expect(speech.said).toEqual([])
  })

  it("begins on mount once when the learner already picked the set, a double mount included", () => {
    const { options, progress } = harness({ initialBegin: true })
    const { result } = renderHook(() => useReadAloud(options), {
      reactStrictMode: true,
    })
    expect(result.current.started).toBe(true)
    expect(result.current.state.phase.name).toBe("glyphs")
    const drawn = progress.at(-1)?.queue
    expect(drawn).toHaveLength(10)
    // A tap on Start after it began draws nothing new.
    const told = progress.length
    act(() => result.current.begin())
    expect(progress).toHaveLength(told)
    expect(progress.at(-1)?.queue).toBe(drawn)
  })

  it("draws a set on begin and runs it to its summary", async () => {
    const { options, records, progress } = harness()
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    expect(result.current.state.phase.name).toBe("glyphs")
    expect(progress.at(-1)?.queue).toHaveLength(10)
    for (let tick = 0; tick < 400; tick += 1) {
      if (result.current.state.phase.name === "summary") break
      await advance(500)
    }
    expect(result.current.state.phase.name).toBe("summary")
    expect(records.filter((event) => event.type === "rep")).toHaveLength(10)
    expect(records.filter((event) => event.type === "set")).toHaveLength(1)
    expect(progress.at(-1)).toBeNull()
  })

  it("speaks the item and sets the echo from what was heard", async () => {
    const { options, speech } = harness()
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    const item = result.current.entry?.item
    while (result.current.state.phase.name !== "audio") await advance(50)
    expect(speech.said).toEqual([item?.text])
    await advance(SPOKEN_MS)
    expect(result.current.state.phase.name).toBe("echo")
    expect(result.current.step?.ms).toBe(
      echoMs(SPOKEN_MS, item?.kind ?? "word")
    )
  })

  it("starts a rep over when the page is hidden and shown", async () => {
    const { options, speech, records } = harness()
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    act(() => setVisibility("hidden"))
    expect(result.current.state.phase).toMatchObject({
      name: "paused",
      by: "hidden",
    })
    expect(speech.stops).toBeGreaterThan(0)
    await advance(10 * 60_000)
    act(() => setVisibility("visible"))
    expect(result.current.state.phase.name).toBe("glyphs")
    expect(result.current.state.cursor).toBe(0)
    expect(records).toEqual([])
  })

  it("holds while the host's session is paused, even with the page shown", async () => {
    const { options, speech } = harness()
    const { result, rerender } = renderHook(
      (paused: boolean) => useReadAloud({ ...options, paused }),
      { initialProps: false }
    )
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)

    rerender(true)
    expect(result.current.state.phase).toMatchObject({
      name: "paused",
      by: "session",
    })
    expect(speech.stops).toBeGreaterThan(0)
    // Back from another app with the session still paused: still held.
    act(() => setVisibility("hidden"))
    act(() => setVisibility("visible"))
    expect(result.current.state.phase.name).toBe("paused")

    rerender(false)
    expect(result.current.state.phase.name).toBe("glyphs")
    expect(result.current.state.cursor).toBe(0)
  })

  it("lets nothing the learner taps run it while the session holds it", () => {
    const { options, speech } = harness({ paused: true })
    const { result } = renderHook(() => useReadAloud(options))

    // The session's Pause leaves the drill's own controls reachable.
    act(() => result.current.begin())
    expect(result.current.state.phase).toMatchObject({ by: "session" })
    act(() => result.current.resume())
    expect(result.current.state.phase).toMatchObject({ by: "session" })
    expect(speech.said).toEqual([])
  })

  it("resumes an unfinished set at its next rep", () => {
    const first = harness()
    const { result: before } = renderHook(() => useReadAloud(first.options))
    act(() => before.current.begin())
    const left = first.progress.at(-1)
    const resume = left ? { ...left, queue: left.queue.slice(3) } : null
    const { options } = harness({ resume })
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    expect(result.current.entry).toEqual(resume?.queue[0])
    expect(result.current.state.queue).toHaveLength(7)
  })

  it("marks the audio as playing only once the voice starts", async () => {
    const { options, speech } = harness()
    let begin: (() => void) | undefined
    const slow: typeof speech = {
      ...speech,
      say: (text, speakOptions): Promise<SpeechOutcome> =>
        new Promise<SpeechOutcome>((resolve) => {
          // A server voice: synthesis first, then playback.
          begin = (): void => {
            speakOptions.onStart?.()
            setTimeout(() => resolve({ kind: "heard" }), SPOKEN_MS)
          }
          void text
        }),
    }
    const { result } = renderHook(() =>
      useReadAloud({ ...options, speech: slow })
    )
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    expect(result.current.playing).toBeNull()
    act(() => begin?.())
    expect(result.current.playing).toBe(result.current.state.seq)
  })

  it("lets a slow voice synthesise, then times the audio from playback", async () => {
    const { options, speech } = harness()
    let play: (() => void) | undefined
    const slow: typeof speech = {
      ...speech,
      say: (_text, speakOptions): Promise<SpeechOutcome> =>
        new Promise<SpeechOutcome>((resolve) => {
          play = (): void => {
            speakOptions.onStart?.()
            setTimeout(() => resolve({ kind: "heard" }), SPOKEN_MS)
          }
        }),
    }
    const { result } = renderHook(() =>
      useReadAloud({ ...options, speech: slow })
    )
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    const syllables = result.current.entry?.item.syllables ?? 0
    // Longer than the fallback alone: a request-timed wait would cut it off.
    await advance(speechFallbackMs(syllables) + 1000)
    expect(result.current.state.phase.name).toBe("audio")
    act(() => play?.())
    expect(result.current.step?.ms).toBe(speechFallbackMs(syllables))
    await advance(SPOKEN_MS)
    expect(result.current.state.phase.name).toBe("echo")
  })

  it("never lets a late start stretch the audio past its first deadline", async () => {
    const { options, speech } = harness()
    let play: (() => void) | undefined
    const late: typeof speech = {
      ...speech,
      say: (_text, speakOptions): Promise<SpeechOutcome> =>
        // Never resolves: the fallback alone must end the step.
        new Promise<SpeechOutcome>(() => {
          play = (): void => speakOptions.onStart?.()
        }),
    }
    const { result } = renderHook(() =>
      useReadAloud({ ...options, speech: late })
    )
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    const syllables = result.current.entry?.item.syllables ?? 0
    const bound = audioWaitMs(syllables)
    // Playback starts a second before the first wait would end.
    await advance(bound - 1000)
    act(() => play?.())
    expect(result.current.step?.ms).toBeLessThanOrEqual(1000)
    await advance(1000)
    expect(result.current.state.phase.name).toBe("echo")
  })

  it("says so when the deck has nothing at or below the level", () => {
    const { options } = harness({
      deck: {
        ...STARTER_SET,
        lines: STARTER_SET.lines.filter((line) => line.level === 3),
      },
    })
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    expect(result.current.empty).toBe(true)
    expect(result.current.state.phase.name).toBe("idle")
  })

  it("says whether audio is available", () => {
    const { options } = harness({ speech: null })
    const { result } = renderHook(() => useReadAloud(options))
    expect(result.current.audio).toBe(false)
  })

  it("stops its timers and speech when unmounted", async () => {
    const { options, speech } = harness()
    const { result, unmount } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    unmount()
    const said = speech.said.length
    await advance(10 * 60_000)
    expect(speech.said).toHaveLength(said)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe("CLP1: read-aloud tells ENGAGE where the set is", () => {
  const OF: PlaceOf = {
    pipeline: "topik",
    affordance: "ready-set",
    surface: "apk",
  }

  /** What was told, each as its kind and the place it names. */
  const told = (engaged: ReadonlyArray<EngagementEvent>): Array<string> =>
    engaged.map((event) =>
      event.kind === "left"
        ? `left ${event.place} > ${event.next ?? "away"}`
        : event.kind
    )

  const flushHandoff = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve()
    })
  }

  it("takes each step's place, keeps it through a pause, and leaves it as the drill goes", async () => {
    const engaged: Array<EngagementEvent> = []
    const { options } = harness({
      placesOf: OF,
      engage: (event) => engaged.push(event),
    })
    const { result, unmount } = renderHook(() => useReadAloud(options))
    // The start screen is no place.
    expect(engaged).toEqual([])
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    expect(told(engaged)).toEqual([
      "taken",
      "left letters > your-turn",
      "taken",
      "left your-turn > listening",
      "taken",
    ])
    expect(engaged.every((event) => event.affordance === "ready-set")).toBe(
      true
    )

    // A pause is not a stop: nothing is told until the rep starts over.
    act(() => result.current.pause())
    await advance(60_000)
    expect(engaged).toHaveLength(5)
    act(() => result.current.resume())
    expect(told(engaged).slice(5)).toEqual([
      "left listening > letters",
      "taken",
    ])

    unmount()
    await flushHandoff()
    expect(told(engaged).slice(7)).toEqual(["left letters > elsewhere"])
  })

  it("leaves the place while the app is put away, and takes it again on coming back", async () => {
    const engaged: Array<EngagementEvent> = []
    const { options } = harness({
      placesOf: OF,
      engage: (event) => engaged.push(event),
    })
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    const before = engaged.length
    act(() => setVisibility("hidden"))
    expect(told(engaged).slice(before)).toEqual(["left listening > away"])
    const away = engaged.length
    act(() => setVisibility("visible"))
    // Shown again, the rep starts over from its letters: one take, of them,
    // with no visit to where it was put away.
    expect(told(engaged).slice(away)).toEqual(["taken"])
    expect(result.current.state.phase.name).toBe("glyphs")
    act(() => setVisibility("hidden"))
    expect(told(engaged).at(-1)).toBe("left letters > away")
  })

  it("is time up once the sitting ran its time", async () => {
    const engaged: Array<EngagementEvent> = []
    const { options } = harness({
      placesOf: OF,
      engage: (event) => engaged.push(event),
    })
    const { result } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    for (let tick = 0; tick < 2000; tick += 1) {
      if (result.current.state.phase.name === "sitting-over") break
      await advance(2_000)
    }
    expect(result.current.state.phase.name).toBe("sitting-over")
    expect(told(engaged).at(-2)).toMatch(/ > time-up$/)
  })

  it("leaving as a rep runs past the sitting's bound leaves the rep's place, never a time-up it didn't show", async () => {
    const engaged: Array<EngagementEvent> = []
    let clock = Date.parse("2026-12-07T19:00:00.000Z")
    const { options } = harness({
      placesOf: OF,
      engage: (event) => engaged.push(event),
      now: () => clock,
    })
    const { result, unmount } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    // The bound passes while the rep is on screen, then the drill goes.
    clock += 2 * 60 * 60 * 1000
    unmount()
    await flushHandoff()
    const said = told(engaged)
    expect(said.some((line) => line.includes("time-up"))).toBe(false)
    expect(said.at(-1)).toMatch(/^left listening/)
  })

  it("tells nothing of a set opened as no affordance", async () => {
    const engaged: Array<EngagementEvent> = []
    const { options } = harness({ engage: (event) => engaged.push(event) })
    const { result, unmount } = renderHook(() => useReadAloud(options))
    act(() => result.current.begin())
    while (result.current.state.phase.name !== "audio") await advance(50)
    unmount()
    await flushHandoff()
    expect(engaged).toEqual([])
  })
})
