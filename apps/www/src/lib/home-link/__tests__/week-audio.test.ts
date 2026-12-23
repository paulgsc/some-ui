/**
 * @vitest-environment jsdom
 *
 * LG1 (#3997): the takes of Rust Rounds' week and of the interview week, on
 * their own desks, from home's word to a play from home. Only the audio of a
 * take home holds leaves this phone, never that of one still waiting for its
 * week's Send; the take stays listed, on home, whatever the pairing says
 * next; and it plays home's copy, or its row says where it is.
 */
import type { BlobShelf } from "@some-ui/voice-capture"
import { takeItemView } from "@some-ui/voice-capture"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { holdOffline } from "@/lib/home-link/voice-held"
import { letGoHeld } from "@/lib/home-link/voice-let-go"
import { interviewDesk } from "@/lib/interview-week"
import { TAKES_KEY } from "@/lib/interview-week/store"
import { rustWeekDesk } from "@/lib/rust-rounds"
import type * as TakesDesk from "@/lib/takes-desk"
import type { Take } from "@/lib/takes-desk"
import { deskList } from "@/lib/takes-desk"
import { INITIAL_VOICE_HOME } from "@/lib/voice-home/model"

type Fakes = {
  readonly shelves: Map<string, BlobShelf>
  held: ReadonlyArray<string>
  /** Home's copy of a take, or null while home can't be reached. */
  home: Blob | null
  readonly asked: Array<string>
}

const fakes = vi.hoisted((): Fakes => ({
  shelves: new Map(),
  held: [],
  home: null,
  asked: [],
}))

// The desks as the weeks make them, their audio on a shelf in memory.
vi.mock("@/lib/takes-desk", async (actual) => {
  const real = await actual<typeof TakesDesk>()
  const { memorySaving, memoryShelf } =
    await import("@some-ui/voice-capture/testing")
  const patternDesk: typeof real.patternDesk = (options) => {
    const shelf = memoryShelf()
    fakes.shelves.set(options.dbName, shelf)
    return real.patternDesk({ ...options, shelf: memorySaving(shelf) })
  }
  return { ...real, patternDesk }
})
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: (): unknown => ({ ...INITIAL_VOICE_HOME, held: fakes.held }),
    subscribe: () => (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link/voice-audio", () => ({
  askAudio: (id: string): Promise<Blob | null> => {
    fakes.asked.push(id)
    return Promise.resolve(fakes.home)
  },
}))

const take = (id: string, line: string, over: Partial<Take> = {}): Take => ({
  id,
  line,
  takenAt: Date.parse("2026-12-22T18:00:00.000Z"),
  durationMs: 40_000,
  mimeType: "audio/webm",
  ...over,
})

const shelfOf = (dbName: string): BlobShelf => {
  const shelf = fakes.shelves.get(dbName)
  if (shelf === undefined) throw new Error(`no desk keeps ${dbName}`)
  return shelf
}

beforeEach(() => {
  fakes.held = []
  fakes.home = null
  fakes.asked.length = 0
  // jsdom plays nothing: a play starts, and lasts until it is stopped.
  URL.createObjectURL = (): string => "blob:take"
  URL.revokeObjectURL = (): void => undefined
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue()
})

describe.each([
  {
    week: "Rust Rounds'",
    desk: rustWeekDesk,
    key: "some-ui:rust-rounds.week-takes",
    db: "some-ui.rust-week-takes",
    line: "2026-w52:T1",
  },
  {
    week: "the interview",
    desk: interviewDesk,
    key: TAKES_KEY,
    db: "some-ui.interview-week-takes",
    line: "2026-w52:about-you",
  },
])(
  "LG1 (#3997): the audio of $week week's takes",
  ({ desk, key, db, line }) => {
    it("leaves only once home holds it, and plays from home after", async () => {
      localStorage.clear()
      const shelf = shelfOf(db)
      const list = deskList(key, Number.POSITIVE_INFINITY)
      for (const each of [
        take("home-has", line),
        take("going", `${line}-2`),
        take("waiting", `${line}-3`, { waits: true }),
      ]) {
        await shelf.put(each.id, new Blob([each.id]))
        list.add(each)
      }
      holdOffline()

      letGoHeld()
      expect((await shelf.ids()).sort()).toEqual([
        "going",
        "home-has",
        "waiting",
      ])

      // `waiting` can't be on home before its Send: were it named, it stays.
      fakes.held = ["home-has", "waiting"]
      holdOffline()
      letGoHeld()
      await vi.waitFor(async () => {
        expect((await shelf.ids()).sort()).toEqual(["going", "waiting"])
      })
      const row = (): unknown => {
        const { pattern, takes } = desk.phone()
        return takeItemView(
          pattern.getSnapshot(),
          takes.getSnapshot(),
          line,
          pattern.options
        ).current[0]
      }
      expect(row()).toMatchObject({
        take: { id: "home-has", kept: { place: "home" }, away: true },
        unplayable: false,
      })

      const { pattern } = desk.phone()
      pattern.play("home-has")
      await vi.waitFor(() => {
        expect(row()).toMatchObject({ unplayable: true })
      })
      fakes.home = new Blob(["home's copy"])
      pattern.play("home-has")
      await vi.waitFor(() => {
        expect(pattern.getSnapshot().playback.kind).toBe("playing")
      })
      expect(fakes.asked).toEqual(["home-has", "home-has"])
      expect(row()).toMatchObject({ unplayable: false })
      pattern.stopPlaying()

      // Unpaired or paired anew, no home is known to hold it (HP1): its audio
      // is still not here, so the row never says it is.
      fakes.held = []
      holdOffline()
      expect(row()).toMatchObject({ take: { kept: { place: "home" } } })
    })
  }
)
