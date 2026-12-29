import type { FeedPort } from "@game-week/lib/feed"
import { fixtureFeed } from "@game-week/lib/fixture-feed"
import type { BiteKept, OutboxPort, StoredBite } from "@game-week/lib/ports"
import { NONE_DONE_WAITING, storedPrefs } from "@game-week/lib/ports"
import { BITES_WAITING_MS_MAX } from "@game-week/lib/room"
import type { GameWeekPorts } from "@game-week/lib/runtime"
import {
  noGamesLine,
  noOfferLine,
  atLimitLine,
  NOTICES,
  TIER_TITLES,
  WORDS,
} from "@game-week/lib/words"
import { PLACE_WORDS } from "@some-ui/core-utils"
import {
  ON_PHONE,
  microphoneOwner,
  TAKE_ENDING_WORDS,
  TAKE_WORDS,
} from "@some-ui/voice-capture"
import type {
  SimulatedMicrophone,
  SimulatedPlayer,
} from "@some-ui/voice-capture/testing"
import {
  simulatedMicrophone,
  simulatedPlayer,
  SPEAKING,
} from "@some-ui/voice-capture/testing"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { GameWeek } from "./index"

const NOW = Date.UTC(2026, 10, 1, 21)

/** Home out of reach, with no week yet on this phone. */
const awayFeed: FeedPort = {
  choose: () => undefined,
  watch(listener): () => void {
    listener({ games: [], offer: null, link: "away", offsetMs: null })
    return () => undefined
  },
}

/** The bite store's answers, which a test moves. */
type Store = {
  /** Whether a keep is refused, held by the store to try again. */
  failKeep: boolean
  /** What it keeps, newest last. */
  bites: Array<StoredBite>
  /** Tells the screen the store changed. */
  changed: () => void
}

/** The phone the screen records on: the shared simulated microphone and player. */
type Phone = {
  readonly mic: SimulatedMicrophone
  readonly player: SimulatedPlayer
  readonly store: Store
  readonly ports: GameWeekPorts
}

function phone(feed: FeedPort = fixtureFeed(() => NOW)): Phone {
  // The shared simulated microphone, hearing three seconds of talking.
  const mic = simulatedMicrophone({
    now: () => NOW,
    fallback: { ...SPEAKING, level: 0.4, durationMs: 3_000 },
  })
  const player = simulatedPlayer()
  const listeners = new Set<() => void>()
  const store: Store = {
    failKeep: false,
    bites: [],
    changed: () => {
      for (const listener of listeners) listener()
    },
  }
  return {
    mic,
    player,
    store,
    ports: {
      startRecording: mic.startRecording,
      owner: microphoneOwner(),
      player,
      doneWaiting: NONE_DONE_WAITING,
      store: {
        audio: () => Promise.resolve(new Blob(["said"])),
        keep: (bite): Promise<"kept"> => {
          if (store.failKeep) return Promise.reject(new Error("full"))
          store.bites = [...store.bites, bite]
          store.changed()
          return Promise.resolve("kept")
        },
        amend: () => Promise.resolve("noted"),
        release: () => Promise.resolve(),
        undo: (id): Promise<"undone"> => {
          store.bites = store.bites.filter((bite) => bite.id !== id)
          store.changed()
          return Promise.resolve("undone")
        },
        isKept: () => !store.failKeep,
        getSnapshot: () => store.bites,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      },
      feed,
      prefs: storedPrefs(null),
      now: () => NOW,
      newId: () => "b1",
      onVisibility: () => () => undefined,
    },
  }
}

function ports(feed: FeedPort = fixtureFeed(() => NOW)): GameWeekPorts {
  return phone(feed).ports
}

/** Lets the microphone's and the store's answers land. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
  })

/** Taps the likeliest card, and says it once the microphone listens. */
async function sayTheCard(): Promise<HTMLElement> {
  fireEvent.click(
    screen.getByText("3rd & 9 at the SEA 38", { selector: "span" })
  )
  return screen.findByRole("button", { name: TAKE_WORDS.buttonLabel.recording })
}

/** The bite's row, by its Play button. */
const playOnRow = (): HTMLElement | null =>
  screen.queryByRole("button", {
    name: TAKE_WORDS.rowLabel(TAKE_WORDS.play, 3_000),
  })

const WAITING = {
  notKept: 0,
  saved: 0,
  unread: { bites: 0, whole: 0 },
  waiting: 2,
  refused: 0,
  sending: true,
  onHome: null,
}

const outbox: OutboxPort = {
  getSnapshot: () => WAITING,
  subscribe: () => () => undefined,
}

describe("GameWeek", () => {
  it("offers the likeliest scenario, and a tap starts saying it", async () => {
    render(<GameWeek ports={ports()} outbox={outbox} />)
    expect(
      screen.getByText("Q2 8:42 · SF 17, SEA 13 · 3rd & 9 at the SEA 38")
    ).toBeTruthy()
    expect(
      screen.getByText("2 bites wait on this phone until home has them.")
    ).toBeTruthy()
    const card = screen.getByText("3rd & 9 at the SEA 38", { selector: "span" })
    fireEvent.click(card)
    const stop = await screen.findByRole("button", {
      name: TAKE_WORDS.buttonLabel.recording,
    })
    expect(stop).toHaveTextContent(TAKE_WORDS.elapsed(0, 60_000))
    expect(screen.getByRole("meter", { name: "Level" })).toBeTruthy()

    // Done keeps it: the bite's row, with Play, and Undo while it is held.
    await act(async () => {
      fireEvent.click(stop)
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
    expect(screen.getByText("Kept, 3 s.")).toBeTruthy()
    const play = screen.getByRole("button", {
      name: TAKE_WORDS.rowLabel(TAKE_WORDS.play, 3_000),
    })
    expect(play).toBeEnabled()
    expect(play.closest("li")).toHaveTextContent(`0:03 · ${PLACE_WORDS.phone}`)
    expect(screen.getByRole("button", { name: WORDS.undo })).toBeTruthy()
  })

  it("GWR1: past the bites' limit, a tap says why each time, though the notice was put away, and starts nothing", () => {
    const full = phone()
    full.store.bites = [
      {
        id: "old",
        gameId: "g0",
        at: new Date(NOW - 86_400_000).toISOString(),
        contentType: "audio/webm",
        durationMs: BITES_WAITING_MS_MAX,
        fields: { how: "offered" },
        holdUntil: NOW - 86_400_000,
      },
    ]
    render(<GameWeek ports={full.ports} outbox={outbox} />)
    const card = (): HTMLElement =>
      screen.getByText("3rd & 9 at the SEA 38", { selector: "span" })
    fireEvent.click(card())
    expect(screen.getByText(atLimitLine(BITES_WAITING_MS_MAX))).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: TAKE_WORDS.buttonLabel.recording })
    ).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.queryByText(atLimitLine(BITES_WAITING_MS_MAX))).toBeNull()
    fireEvent.click(card())
    expect(screen.getByText(atLimitLine(BITES_WAITING_MS_MAX))).toBeTruthy()
    expect(full.store.bites.map(({ id }) => id)).toEqual(["old"])
  })

  it("plays the kept bite back from its row", async () => {
    const on = phone()
    render(<GameWeek ports={on.ports} outbox={outbox} />)
    fireEvent.click(await sayTheCard())
    await settle()
    const play = playOnRow()
    if (play === null) throw new Error("no row to play")
    fireEvent.click(play)
    await settle()
    expect(on.player.playing()).toBe(1)
    expect(
      screen.getByRole("button", {
        name: TAKE_WORDS.rowLabel(TAKE_WORDS.stop, 3_000),
      })
    ).toBeTruthy()
  })

  it("lets a bite go when its button is tapped while the microphone opens", async () => {
    const on = phone()
    on.mic.script({ ...SPEAKING, open: { kind: "cue" } })
    render(<GameWeek ports={on.ports} outbox={outbox} />)
    fireEvent.click(
      screen.getByText("3rd & 9 at the SEA 38", { selector: "span" })
    )
    const opening = await screen.findByRole("button", {
      name: TAKE_WORDS.buttonLabel.opening,
    })
    fireEvent.click(opening)
    await settle()
    expect(screen.getByText(TAKE_ENDING_WORDS.early)).toBeTruthy()
    act(() => on.mic.answer("open"))
    await settle()
    expect(on.mic.open()).toBe(0)
    expect(on.mic.discarded()).toBe(1)
    expect(
      screen.queryByRole("button", { name: TAKE_WORDS.buttonLabel.recording })
    ).toBeNull()
  })

  it("shows no row for a bite the store couldn't keep yet, and still offers Undo", async () => {
    const on = phone()
    on.store.failKeep = true
    render(<GameWeek ports={on.ports} outbox={outbox} />)
    fireEvent.click(await sayTheCard())
    await settle()
    expect(screen.getByText(NOTICES.notKept)).toBeTruthy()
    expect(playOnRow()).toBeNull()
    expect(screen.queryByText(PLACE_WORDS.phone, { exact: false })).toBeNull()
    expect(screen.getByRole("button", { name: WORDS.undo })).toBeTruthy()
  })

  it("says the bite is on home once home holds it, with nothing to play here, and that its sound is gone once home has none (OHS1, #4328)", async () => {
    const on = phone()
    const listeners = new Set<() => void>()
    const kept = {
      now: (_id: string): BiteKept => ({ kept: ON_PHONE, here: true }),
      say(now: BiteKept): void {
        kept.now = (): BiteKept => now
        for (const listener of listeners) listener()
      },
    }
    render(
      <GameWeek
        ports={{
          ...on.ports,
          kept: {
            getSnapshot: () => kept.now,
            subscribe: (listener) => {
              listeners.add(listener)
              return (): void => void listeners.delete(listener)
            },
          },
        }}
        outbox={outbox}
      />
    )
    fireEvent.click(await sayTheCard())
    await settle()
    expect(playOnRow()?.closest("li")).toHaveTextContent(PLACE_WORDS.phone)
    // Under the recorder, among the game's newest bites (GWB14).
    expect(screen.getByText(WORDS.recentBites)).toBeTruthy()
    const say = (now: BiteKept): void => act(() => kept.say(now))
    const at = { place: "home", since: null } as const
    on.store.bites = on.store.bites.map((bite) => ({
      ...bite,
      homeSince: NOW + 60_000,
    }))
    act(() => on.store.changed())
    // Its sound is still here, its let-go under way or having failed.
    say({ kept: at, here: true })
    const play = playOnRow()
    const row = play?.closest("li")
    expect(play).toBeEnabled()
    expect(row).toHaveTextContent(PLACE_WORDS.both)
    say({ kept: at, here: false })
    expect(play).toBeDisabled()
    expect(row).toHaveTextContent(
      `${PLACE_WORDS.home}Plays only on home's network. On home since ${TAKE_WORDS.day(new Date(NOW + 60_000).toISOString())}`
    )
    // Home, asked for it on another screen, answered it has no sound for it.
    say({ kept: { place: "phone", soundless: true }, here: false })
    expect(row).toHaveTextContent(PLACE_WORDS.gone)
    // Paired with another home, which took it since: since when that one says.
    const later = new Date(NOW + 48 * 60 * 60_000).toISOString()
    say({ kept: { place: "home", since: later }, here: false })
    expect(row).toHaveTextContent(`On home since ${TAKE_WORDS.day(later)}`)
    // Paired with another home, which was never sent it (HP1).
    say({ kept: ON_PHONE, here: false })
    expect(row).toHaveTextContent(PLACE_WORDS.sent)
    // Still here, and going to that home.
    say({ kept: { place: "going" }, here: true })
    expect(row).toHaveTextContent(PLACE_WORDS.phone)
  })

  it("away from home, keeps the week it had, says so, and still lets me say it first", () => {
    render(
      <GameWeek
        ports={ports({
          choose: () => undefined,
          watch: (listener): (() => void) => {
            let games: Parameters<typeof listener>[0]["games"] = []
            fixtureFeed(() => NOW).watch((feed) => {
              games = feed.games
            })
            listener({ games, offer: null, link: "away", offsetMs: null })
            return () => undefined
          },
        })}
        outbox={outbox}
      />
    )
    expect(screen.getByText(noOfferLine("away"))).toBeTruthy()
    expect(screen.getByRole("button", { name: WORDS.sayItFirst })).toBeTruthy()
  })

  it("links to choosing the teams home follows live, only when the app gives the way", () => {
    const { unmount } = render(
      <GameWeek ports={ports(awayFeed)} outbox={outbox} />
    )
    expect(screen.queryByText(WORDS.teamsFollowed)).toBeNull()
    expect(screen.queryByText(WORDS.teamsFollowedHow)).toBeNull()
    unmount()
    render(
      <GameWeek
        ports={ports(awayFeed)}
        outbox={outbox}
        teamsLink={(label) => <a href="#teams">{label}</a>}
      />
    )
    expect(
      screen.getByRole("link", { name: WORDS.teamsFollowed })
    ).toHaveAttribute("href", "#teams")
    expect(screen.getByText(WORDS.teamsFollowedHow)).toBeInTheDocument()
  })

  it("with no games yet, says why, and still lets me say it first (GWB22)", () => {
    render(<GameWeek ports={ports(awayFeed)} outbox={outbox} />)
    expect(screen.getByText(noGamesLine("away", "none"))).toBeTruthy()
    expect(screen.getByRole("button", { name: WORDS.sayItFirst })).toBeTruthy()
  })

  it("names who a bite is about while it is said, and one tap moves it on (#3049)", async () => {
    render(<GameWeek ports={ports()} outbox={outbox} />)
    await sayTheCard()
    const chip = screen.getByRole("button", { name: /^SF offense/ })
    expect(chip).toHaveAccessibleName(`SF offense. ${WORDS.unitChange}`)
    fireEvent.click(chip)
    expect(screen.getByRole("button", { name: /^SF defense/ })).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", { name: WORDS.aboutTeam("SEA") })
    )
    expect(screen.getByRole("button", { name: /^SEA defense/ })).toBeTruthy()
    expect(
      screen.getByRole("button", { name: WORDS.aboutTeam("SF") })
    ).toBeTruthy()
    // Each control keeps its place as taps change it (HS1).
    expect(screen.getByRole("button", { name: /^SEA defense/ })).toHaveClass(
      "w-full"
    )
    // A pick from the list would name nothing now: the bubble is away.
    expect(
      screen.queryByRole("button", { name: WORDS.everyScenario })
    ).toBeNull()
  })

  it("names a play that just happened by its own unit, not the list's", async () => {
    render(<GameWeek ports={ports()} outbox={outbox} />)
    fireEvent.click(screen.getByText("SEA corner down, now off"))
    await screen.findByRole("button", {
      name: TAKE_WORDS.buttonLabel.recording,
    })
    expect(screen.getByRole("button", { name: /^SEA defense/ })).toBeTruthy()
  })

  it("ranks the list most plausible first when home ranks it", () => {
    render(<GameWeek ports={ports()} outbox={outbox} />)
    fireEvent.click(screen.getByRole("button", { name: WORDS.everyScenario }))
    const sheet = screen.getByRole("dialog", { name: WORDS.legendTitle })
    const text = sheet.textContent
    expect(text.indexOf(TIER_TITLES.now)).toBeLessThan(
      text.indexOf(TIER_TITLES.always)
    )
    expect(text.indexOf(TIER_TITLES.always)).toBeLessThan(
      text.indexOf(TIER_TITLES.rest)
    )
    expect(text).toContain(WORDS.legendLede(true))
    expect(text).toContain("SF offense")
  })

  it("opens every scenario in a sheet over the screen, and closes it", () => {
    render(<GameWeek ports={ports(awayFeed)} outbox={outbox} />)
    fireEvent.click(screen.getByRole("button", { name: WORDS.everyScenario }))
    const sheet = screen.getByRole("dialog", { name: WORDS.legendTitle })
    expect(sheet.textContent).toContain(WORDS.legendLede(false))
    // Away, every scenario is there, in the catalog's order, all in one tier.
    expect(sheet.textContent).toContain(TIER_TITLES.rest)
    expect(sheet.textContent).not.toContain(TIER_TITLES.now)
    fireEvent.keyDown(sheet, { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
