/**
 * @vitest-environment jsdom
 *
 * **SBP1 (promise, #4370): a soundbite is in one place, whichever screen
 * says it.** The Soundbites page went (#4724), so these are its two others,
 * over those it left.
 *
 * - _Claim:_ Takes and My data each say where a soundbite's recording is by
 *   what this phone has heard from home of it. That home doesn't have its
 *   record yet, which keeps it from leaving, never changes it: it is why both
 *   say it stays (`noted`).
 * - _Family:_ what home has said of the recording (going, held, refused, its
 *   sound lost, nothing yet) × whether home has its record × whether its
 *   audio is still here × the pairing (paired, none, still being read).
 * - _Proof:_ here, from the phone's own wiring: home's word as the voice lane
 *   keeps it, the records home has, and a store of soundbites in memory.
 * - _Tolerance:_ My data doesn't list one whose audio has left while home's
 *   list doesn't name it.
 */
import { PLACE_WORDS, placeSaid, placeWhy } from "@some-ui/core-utils"
import { TakeLibrary } from "@some-ui/soundbites"
import type { LibraryTake } from "@some-ui/soundbites"
import { bite, memorySoundbiteStore } from "@some-ui/soundbites/fixtures"
import { simulatedPlayer } from "@some-ui/voice-capture/testing"
import { act, cleanup, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { readSent, rememberSent } from "@/lib/home-link/sent"
import { tellWhereKept } from "@/lib/home-link/voice-held"
import { keptHereBy, letGoHeld } from "@/lib/home-link/voice-let-go"
import { readPhone } from "@/lib/my-data"
import { homeNoteOf, kindOf } from "@/lib/my-data/model"
import { keepSoundbites } from "@/lib/soundbite-keeping"
import { phoneOnlyTakes } from "@/lib/take-library"
import type { VoiceHomeState } from "@/lib/voice-home/model"
import { INITIAL_VOICE_HOME } from "@/lib/voice-home/model"

const HOME = "home-a"
const ID = "b1"

const fakes = vi.hoisted(
  (): {
    link: { kind: "paired"; id: string } | { kind: "unpaired" | "reading" }
    voice: Partial<VoiceHomeState>
    lacks: boolean
  } => ({ link: { kind: "unpaired" }, voice: {}, lacks: false })
)
// The phone's alone, so the build these tests run under leaves it out
// (AUDIENCES.md): the built package itself.
vi.mock("@some-ui/soundbites", async () => {
  const { createRequire } = await import("node:module")
  const at = createRequire(import.meta.url).resolve("@some-ui/soundbites")
  const built: object = await import(/* @vite-ignore */ at)
  return built
})
vi.mock("@some-ui/soundbites/fixtures", async () => {
  const { createRequire } = await import("node:module")
  const at = createRequire(import.meta.url).resolve(
    "@some-ui/soundbites/fixtures"
  )
  const built: object = await import(/* @vite-ignore */ at)
  return built
})
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  pairing: (): unknown => fakes.link,
}))
// One record until it moves, as the phone's is.
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: (): unknown => fakes.voice,
    subscribe: () => (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link/home-sound", () => ({
  onHomeSound: () => (): void => undefined,
  homeLacksSound: (): boolean => fakes.lacks,
}))

/** What home has said of the recording, and whether its list names it. */
type Said = {
  readonly link: typeof fakes.link
  readonly voice?: Partial<VoiceHomeState>
  readonly lacks?: true
  readonly listed: boolean
}
const PAIRED = { kind: "paired", id: HOME } as const
const SAID = {
  going: {
    link: PAIRED,
    voice: {
      waiting: [
        {
          id: ID,
          of: "soundbite",
          ref: "direct",
          at: "2026-10-01T12:00:00.000Z",
          contentType: "audio/webm",
        },
      ],
    },
    listed: false,
  },
  held: { link: PAIRED, voice: { held: [ID] }, listed: true },
  refused: {
    link: PAIRED,
    voice: { refused: [{ id: ID, why: "", because: "too-long" }] },
    listed: false,
  },
  lost: { link: PAIRED, lacks: true, listed: false },
  "nothing yet": { link: PAIRED, listed: false },
  "held by a home this phone left": {
    link: { kind: "unpaired" },
    voice: { held: [ID] },
    listed: false,
  },
  "not read yet": {
    link: { kind: "reading" },
    voice: { held: [ID] },
    listed: false,
  },
} as const satisfies Record<string, Said>

const LISTED: LibraryTake = {
  id: ID,
  of: "soundbite",
  ref: "direct",
  recordedAt: "2026-10-01T12:00:00.000Z",
  storedAt: "2026-10-01T12:01:00.000Z",
  size: 1,
  setAsideAt: null,
  heard: null,
}

// One store for the file: `keepSoundbites` keeps the first handed in.
const { store, kept } = memorySoundbiteStore()

/** The one place a screen's words say, or null when it doesn't list it. */
function placeIn(row: HTMLElement | null): string | null {
  if (row === null) return null
  const said = Object.values(PLACE_WORDS).filter((words) =>
    row.textContent.includes(words)
  )
  expect(said).toHaveLength(1)
  return said[0] ?? null
}

/** Why one waits here for what was noted with it, as each screen says it. */
const STAYS = placeWhy({ at: "both", since: null, keeps: "noted" }) ?? ""
const why = (row: HTMLElement | null): boolean =>
  row?.textContent.includes(STAYS) ?? false

/** Takes and My data, each asked where it is. */
async function asked(
  said: Said,
  record: boolean,
  away: boolean
): Promise<{
  readonly takes: string | null
  readonly myData: string | null
  /** Which of them say it stays for what was noted with it. */
  readonly stays: ReadonlyArray<boolean>
}> {
  fakes.link = said.link
  fakes.lacks = said.lacks === true
  fakes.voice = { ...INITIAL_VOICE_HOME, pairing: HOME, ...said.voice }
  if (record)
    rememberSent(localStorage, readSent(localStorage, HOME), {
      notes: { [`soundbite:${ID}`]: "sha" },
    })
  const one = bite(ID, 0)
  kept.set(ID, {
    bite: away ? { ...one, onHome: true } : one,
    audio: new Blob(["x"]),
  })
  keepSoundbites({
    store,
    audioFrom: () => undefined,
  })
  tellWhereKept()

  const settle = async (): Promise<void> => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  }
  const player = simulatedPlayer()
  const onList = said.listed ? [LISTED] : []
  render(
    <TakeLibrary
      ports={{
        home: {
          hearAgain: () => Promise.resolve({ kind: "notTaken" }),
          takes: () =>
            Promise.resolve({
              kind: "read",
              page: {
                takes: onList,
                total: onList.length,
                matched: null,
                by: "newest",
              },
            }),
          audio: () => Promise.resolve(null),
        },
        onPhone: phoneOnlyTakes(),
        player,
      }}
      pair={null}
      compartment="all"
    />
  )
  await settle()
  const takesRow = screen.queryByRole("listitem")
  const takes = placeIn(takesRow)
  const takesWhy = why(takesRow)
  cleanup()

  const row = kindOf(
    null,
    null,
    {
      kind: "read",
      kept: {
        kinds: onList.map(({ storedAt, size }) => ({
          of: "soundbite" as const,
          notes: 1,
          bytes: size,
          setAside: 0,
          since: storedAt,
        })),
        weeks: [],
        notes: null,
      },
    },
    await readPhone(),
    new Date("2026-10-01T13:00:00.000Z"),
    undefined,
    { notes: onList.flatMap(homeNoteOf) }
  ).items.at(0)
  return {
    takes,
    myData: row === undefined ? null : placeSaid(row.place),
    stays: [takesWhy, row !== undefined && placeWhy(row.place) === STAYS],
  }
}

beforeEach(() => {
  localStorage.clear()
})
describe("SBP1: Takes and My data say one place for a soundbite", () => {
  it.each([
    ["going", "phone", "sent"],
    ["held", "both", "home"],
    ["refused", "phone", "sent"],
    ["lost", "phone", "gone"],
    ["nothing yet", "phone", "sent"],
    ["held by a home this phone left", "phone", "sent"],
    ["not read yet", "checking", "checking"],
  ] as const)("home's word: %s", async (word, here, left) => {
    for (const record of [false, true]) {
      const where = PLACE_WORDS[here]
      expect(await asked(SAID[word], record, false)).toEqual({
        takes: where,
        myData: where,
        // Each says why, the while home hasn't what was noted with it.
        stays: Array(2).fill(here === "both" && !record),
      })
      // My data lists what is here or on home's list alone.
      const gone = PLACE_WORDS[left]
      expect(await asked(SAID[word], record, true)).toEqual({
        takes: gone,
        myData: SAID[word].listed ? gone : null,
        stays: [false, false],
      })
    }
  })

  it("one home lists that this phone hasn't heard it has: Takes and My data give one reason too", async () => {
    for (const record of [false, true]) {
      const said = { ...SAID["nothing yet"], listed: true }
      expect(await asked(said, record, false)).toEqual({
        takes: PLACE_WORDS.both,
        myData: PLACE_WORDS.both,
        stays: [!record, !record],
      })
    }
  })

  it.each(["going", "refused", "nothing yet"] as const)(
    "one home hasn't said it holds (%s) plays in Takes, from this phone (C3202)",
    async (word) => {
      await asked(SAID[word], false, false)
      const take = phoneOnlyTakes()
      const stop = take.subscribe(() => undefined)
      await vi.waitFor(() => {
        expect(take.getSnapshot().map(({ id }) => id)).toEqual([ID])
      })
      const sound = await take.getSnapshot().at(0)?.audio()
      stop()
      expect(sound?.size).toBe(1)
    }
  )

  it("is said not to be listed while its store can't be read, and is once read again", async () => {
    await asked(SAID.going, false, false)
    const list = vi
      .spyOn(store, "list")
      .mockRejectedValue(new Error("unreadable"))
    const takes = phoneOnlyTakes()
    const stop = takes.subscribe(() => undefined)
    await vi.waitFor(() => {
      expect(takes.couldNotRead()).toBe(true)
    })
    expect(takes.getSnapshot()).toEqual([])
    list.mockRestore()
    takes.readAgain()
    await vi.waitFor(() => {
      expect(takes.couldNotRead()).toBe(false)
    })
    expect(takes.getSnapshot().map(({ id }) => id)).toEqual([ID])
    stop()
  })

  it("isn't said to have stayed too long, home having got its record since the last let-go", async () => {
    await asked(SAID.held, false, false)
    letGoHeld()
    await new Promise((resolve) => setTimeout(resolve, 0))
    rememberSent(localStorage, readSent(localStorage, HOME), {
      notes: { [`soundbite:${ID}`]: "sha" },
    })
    expect(keptHereBy()({ of: "soundbite", id: ID })).toBe("leaving")
    letGoHeld()
    await vi.waitFor(() => {
      expect(keptHereBy()({ of: "soundbite", id: ID })).toBeNull()
    })
  })
})
