/**
 * @vitest-environment jsdom
 *
 * SBP1 (#4370): one soundbite is in one place, whichever screen says it. Its
 * own page, Takes and My data each say it from the phone's own wiring: home's
 * word as the voice lane keeps it, the records home has, and a store of
 * soundbites in memory.
 */
import { PLACE_WORDS, placeSaid, placeWhy } from "@some-ui/core-utils"
import {
  Soundbites,
  soundbitesAtHome,
  soundbitesKeptWhere,
  TakeLibrary,
} from "@some-ui/soundbites"
import type { LibraryTake } from "@some-ui/soundbites"
import { bite, memorySoundbiteStore } from "@some-ui/soundbites/fixtures"
import { microphoneOwner } from "@some-ui/voice-capture"
import {
  simulatedMicrophone,
  simulatedPlayer,
  SPEAKING,
} from "@some-ui/voice-capture/testing"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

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

/** Its page, Takes and My data, each asked where it is. */
async function asked(
  said: Said,
  record: boolean,
  away: boolean
): Promise<{
  readonly page: string | null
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
    atHome: soundbitesAtHome,
    keptWhere: soundbitesKeptWhere,
    audioFrom: () => undefined,
  })
  tellWhereKept()

  const settle = async (): Promise<void> => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  }
  const player = simulatedPlayer()
  render(
    <Soundbites
      situation={() => ({
        lastSessionAt: null,
        openSessions: 0,
        timeZone: "UTC",
      })}
      ports={{
        store,
        player,
        owner: microphoneOwner(),
        startRecording: simulatedMicrophone({
          now: Date.now,
          fallback: SPEAKING,
        }).startRecording,
      }}
    />
  )
  await settle()
  const ownRow = within(
    screen.getByRole("region", { name: "Your soundbites" })
  ).getByRole("listitem")
  const page = placeIn(ownRow)
  const pageWhy = why(ownRow)
  cleanup()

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
    page,
    takes,
    myData: row === undefined ? null : placeSaid(row.place),
    stays: [
      pageWhy,
      takesWhy,
      row !== undefined && placeWhy(row.place) === STAYS,
    ],
  }
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(cleanup)

describe("SBP1: a soundbite's page, Takes and My data say one place", () => {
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
        page: where,
        takes: where,
        myData: where,
        // Each says why, the while home hasn't what was noted with it.
        stays: Array(3).fill(here === "both" && !record),
      })
      // My data lists what is here or on home's list alone.
      const gone = PLACE_WORDS[left]
      expect(await asked(SAID[word], record, true)).toEqual({
        page: gone,
        takes: gone,
        myData: SAID[word].listed ? gone : null,
        stays: [false, false, false],
      })
    }
  })

  it("one home lists that this phone hasn't heard it has: Takes and My data give one reason too", async () => {
    // The page doesn't ask for home's list (SBP1's Tolerance, #4370).
    for (const record of [false, true]) {
      const said = { ...SAID["nothing yet"], listed: true }
      expect(await asked(said, record, false)).toEqual({
        page: PLACE_WORDS.phone,
        takes: PLACE_WORDS.both,
        myData: PLACE_WORDS.both,
        stays: [false, !record, !record],
      })
    }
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
