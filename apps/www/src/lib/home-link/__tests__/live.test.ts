/**
 * The game day's live feed over a fake socket and a hand-turned clock
 * (LA21): it opens only paired, in front and watched; pulls on opening;
 * drops the offer the moment home is gone; ignores a stale answer; tries
 * again away and stops on `update` and `unpaired`.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import type {
  Feed,
  FeedChoice,
  FeedPort,
  Game,
  HomeMessage,
} from "@some-ui/game-week"
import { describe, expect, it } from "vitest"

import type { Away, AwayEvent } from "@/lib/home-link/away"
import {
  FIRST_HOLD_MS,
  held as heldAway,
  holdMs,
  stepAway,
} from "@/lib/home-link/away"
import type { LivePorts, LiveWire } from "@/lib/home-link/live"
import { liveFeed } from "@/lib/home-link/live"
import type { LiveSocketEvents } from "@/lib/home-link/live-socket"
import type { Pairing } from "@/lib/home-link/model"
import { UNPAIRED } from "@/lib/home-link/model"
import { OPEN_MS, PING_MS, QUIET_MS } from "@/lib/home-link/socket-machine"

/**
 * The messages as plain JSON of what each one reads as: the recorder's own
 * reader is `@some-ui/game-week`'s, tested there against home's examples,
 * and stubbed out of this build profile.
 */
const SAID = new Map<string, HomeMessage>()

/** What home sends, as a frame the fake wire reads back as `message`. */
function fromHome(message: HomeMessage): string {
  const text = JSON.stringify(message)
  SAID.set(text, message)
  return text
}

const WIRE: LiveWire = {
  read: (text) => SAID.get(text) ?? { kind: "unreadable" },
  hello: (choice, lastSeq, utcOffsetMinutes) =>
    JSON.stringify({ type: "hello", ...choice, lastSeq, utcOffsetMinutes }),
  ping: (phoneAt) => JSON.stringify({ type: "ping", phoneAt }),
}

const GAMES = [
  {
    id: "401873010",
    label: "NE at CHI",
    want: "",
    kickoff: "2026-10-23T00:15:00Z",
  },
  {
    id: "401873023",
    label: "SEA at SF",
    want: "SF win",
    kickoff: "2026-10-26T20:25:00Z",
  },
]

type Socket = {
  url: string
  token: string
  on: LiveSocketEvents
  sent: Array<unknown>
  closed: boolean
}

const CHOICE: FeedChoice = {
  mode: "standard",
  gameId: "401873010",
  watching: { "401873010": true },
}

function offerText(
  seq: number,
  following = true,
  games: ReadonlyArray<Game> = GAMES
): string {
  const message: HomeMessage = {
    kind: "offer",
    seq,
    following,
    games,
    offer: {
      seq,
      gameId: "401873010",
      strip: "8:42 left in the 3rd",
      cards: [],
      justHappened: [],
    },
  }
  return fromHome(message)
}

type Harness = {
  ports: LivePorts
  sockets: Array<Socket>
  state: { paired: boolean; pairingId: Pairing }
  advance: (ms: number) => Promise<void>
  hide: (hidden: boolean) => void
  relink: () => void
  setNow: (to: number) => void
  /** Another request of the phone's found home there again after a silence. */
  back: () => void
  /** A request of the link's finds no answer: a stretch away begins (AW1). */
  silence: () => void
}

type Watched = {
  feed: FeedPort
  unwatch: () => void
  last: () => Feed
}

function harness(paired = true): Harness {
  let now = 1_000_000
  const timers: Array<{ at: number; run: () => void; live: boolean }> = []
  const sockets: Array<Socket> = []
  const linkListeners = new Set<() => void>()
  let visibility: ((hidden: boolean) => void) | null = null
  const state: Harness["state"] = {
    paired,
    pairingId: paired ? { kind: "paired", id: "p1" } : UNPAIRED,
  }
  // The home link's hold away from home (AW1), as `./away` steps it.
  let away: Away | null = null
  let releases = 0
  const toLink = (event: AwayEvent): void => {
    const next = stepAway(away, event)
    if (next === away) return
    away = next
    if (event.type === "unanswered" && next?.heldUntil != null) {
      ports.after(next.heldUntil - now, () => toLink({ type: "lapsed" }))
    }
    for (const listener of linkListeners) listener()
  }
  const ports: LivePorts = {
    wire: WIRE,
    pairing: () =>
      Promise.resolve(
        state.paired
          ? { base: "https://home.example/api/v1", token: "tok" }
          : null
      ),
    onLink: (listener) => {
      linkListeners.add(listener)
      return () => linkListeners.delete(listener)
    },
    pairingId: () => state.pairingId,
    held: () => heldAway(away, now),
    releases: () => releases,
    reached: () => toLink({ type: "answered" }),
    open: (url, token, on) => {
      const socket: Socket = { url, token, on, sent: [], closed: false }
      sockets.push(socket)
      return {
        send: (text): void => {
          const message: unknown = JSON.parse(text)
          socket.sent.push(message)
        },
        close: (): void => {
          socket.closed = true
        },
      }
    },
    now: () => now,
    utcOffsetMinutes: () => -420,
    after: (ms, run) => {
      const timer = { at: now + ms, run, live: true }
      timers.push(timer)
      return () => {
        timer.live = false
      }
    },
    onVisibility: (listener) => {
      visibility = listener
      listener(false)
      return () => {
        visibility = null
      }
    },
    storage: inMemoryStorage(),
  }
  const advance = async (ms: number): Promise<void> => {
    const until = now + ms
    for (;;) {
      const next = timers
        .filter((t) => t.live && t.at <= until)
        .sort((a, b) => a.at - b.at)
        .shift()
      if (next === undefined) break
      now = next.at
      next.live = false
      next.run()
      await Promise.resolve()
    }
    now = until
    await Promise.resolve()
  }
  return {
    ports,
    sockets,
    state,
    advance,
    hide: (hidden): void => visibility?.(hidden),
    relink: (): void => {
      for (const listener of linkListeners) listener()
    },
    setNow: (to): void => {
      now = to
    },
    back: (): void => {
      releases += 1
      for (const listener of linkListeners) listener()
    },
    silence: (): void => toLink({ type: "unanswered", now }),
  }
}

async function watched(h: Harness): Promise<Watched> {
  const feed = liveFeed(h.ports)
  const seen: Array<Feed> = []
  const unwatch = feed.watch((each) => seen.push(each))
  feed.choose(CHOICE)
  await Promise.resolve()
  await Promise.resolve()
  return { feed, unwatch, last: () => seen[seen.length - 1] }
}

describe("liveFeed", () => {
  it("opens over wss with the token offered, pulls at once and checks the clocks", async () => {
    const h = harness()
    const { last } = await watched(h)
    expect(last().link).toBe("asking")
    const socket = h.sockets[0]
    expect([socket.url, socket.token]).toEqual([
      "wss://home.example/ws/game-week",
      "tok",
    ])
    socket.on.opened()
    expect(socket.sent).toEqual([
      {
        type: "hello",
        lastSeq: null,
        mode: "standard",
        gameId: "401873010",
        watching: { "401873010": true },
        utcOffsetMinutes: -420,
      },
      { type: "ping", phoneAt: 1_000_000 },
    ])
    socket.on.message(offerText(42))
    expect(last()).toMatchObject({ link: "live", offer: { seq: 42 } })
    expect(last().games.map((game) => game.label)).toEqual([
      "NE at CHI",
      "SEA at SF",
    ])
    h.setNow(1_000_200)
    socket.on.message(
      fromHome({ kind: "pong", phoneAt: 1_000_000, homeAt: 1_005_100 })
    )
    expect(last().offsetMs).toBe(5_000)
    await h.advance(PING_MS)
    expect(socket.sent.at(-1)).toMatchObject({ type: "ping" })
  })

  it("ignores an answer no newer than the last, and says a new choice again", async () => {
    const h = harness()
    const { feed, last } = await watched(h)
    const socket = h.sockets[0]
    socket.on.opened()
    socket.on.message(offerText(42))
    socket.on.message(offerText(41))
    expect(last().offer?.seq).toBe(42)
    feed.choose({ ...CHOICE, mode: "full" })
    expect(socket.sent.at(-1)).toMatchObject({
      type: "hello",
      lastSeq: 42,
      mode: "full",
    })
  })

  it("drops the offer the moment home is gone, keeps the week, and tries again", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.sockets[0].on.opened()
    h.sockets[0].on.message(offerText(42))
    h.sockets[0].on.closed(1006)
    expect(last()).toMatchObject({ link: "away", offer: null })
    expect(last().games).toHaveLength(2)
    expect(h.sockets).toHaveLength(1)
    await h.advance(1_000)
    expect(h.sockets).toHaveLength(2)
    h.sockets[1].on.opened()
    expect(h.sockets[1].sent[0]).toMatchObject({ type: "hello", lastSeq: 42 })
  })

  it("treats a quiet home as gone", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.sockets[0].on.opened()
    h.sockets[0].on.message(offerText(42))
    await h.advance(QUIET_MS)
    expect(last()).toMatchObject({ link: "away", offer: null })
  })

  it("counts a socket that never opens as home out of reach, and tries again", async () => {
    const h = harness()
    const { last } = await watched(h)
    await h.advance(OPEN_MS)
    expect([last().link, h.sockets[0].closed]).toEqual(["away", true])
    await h.advance(1_000)
    expect(h.sockets).toHaveLength(2)
  })

  it("while the link holds the phone away from home, tries only as each hold ends, and an open socket ends the stretch (AW1)", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.silence()
    await h.advance(OPEN_MS)
    expect([last().link, h.sockets.length]).toEqual(["away", 1])
    await h.advance(FIRST_HOLD_MS - OPEN_MS - 1)
    expect(h.sockets).toHaveLength(1)
    await h.advance(1)
    expect(h.sockets).toHaveLength(2)
    h.silence()
    h.sockets[1].on.closed(1006)
    await h.advance(holdMs(1) - 1)
    expect(h.sockets).toHaveLength(2)
    await h.advance(1)
    expect(h.sockets).toHaveLength(3)
    h.sockets[2].on.opened()
    h.sockets[2].on.message(offerText(42))
    expect(last().link).toBe("live")
    // Home answered: the next drop tries again on the socket's own time.
    h.sockets[2].on.closed(1006)
    await h.advance(1_000)
    expect(h.sockets).toHaveLength(4)
  })

  it("tries again at once when home is heard again, and only while a try waits", async () => {
    const h = harness()
    await watched(h)
    h.sockets[0].on.opened()
    // An open socket needs no other.
    h.back()
    await h.advance(0)
    expect(h.sockets).toHaveLength(1)
    // Two drops, so the next try is two seconds off.
    h.sockets[0].on.closed(1006)
    await h.advance(1_000)
    h.sockets[1].on.closed(1006)
    await h.advance(500)
    expect(h.sockets).toHaveLength(2)
    h.back()
    await h.advance(0)
    expect(h.sockets).toHaveLength(3)
    // Its own wait was dropped with it: one try, not two.
    await h.advance(3_000)
    expect(h.sockets).toHaveLength(3)
  })

  it("asks for nothing on home being heard again when hidden, or once it has stopped trying", async () => {
    for (const end of [
      (h: Harness): void => h.hide(true),
      (h: Harness): void => h.sockets[0].on.closed(4426),
      (h: Harness): void => h.sockets[0].on.closed(4401),
    ]) {
      const h = harness()
      await watched(h)
      h.sockets[0].on.opened()
      end(h)
      h.back()
      await h.advance(60_000)
      expect(h.sockets).toHaveLength(1)
    }
  })

  it("stops trying when this build can't read home, or the phone isn't paired", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.sockets[0].on.closed(4426)
    await h.advance(60_000)
    expect([last().link, h.sockets.length]).toEqual(["update", 1])

    const u = harness(false)
    const unpaired = await watched(u)
    expect([unpaired.last().link, u.sockets.length]).toEqual(["unpaired", 0])
    u.state.paired = true
    u.state.pairingId = { kind: "paired", id: "p2" }
    u.relink()
    await Promise.resolve()
    await Promise.resolve()
    expect(u.sockets).toHaveLength(1)
  })

  it("on a 4400 after telling home a lastSeq, says hello again at once without it", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.sockets[0].on.opened()
    h.sockets[0].on.message(offerText(42))
    h.sockets[0].on.closed(1006)
    await h.advance(1_000)
    h.sockets[1].on.opened()
    expect(h.sockets[1].sent[0]).toMatchObject({ type: "hello", lastSeq: 42 })
    h.sockets[1].on.closed(4400)
    expect(last()).toMatchObject({ link: "asking", offer: null })
    await Promise.resolve()
    await Promise.resolve()
    expect(h.sockets).toHaveLength(3)
    h.sockets[2].on.opened()
    expect(h.sockets[2].sent[0]).toMatchObject({ type: "hello", lastSeq: null })
  })

  it("says so, and stops, when home speaks a version this build can't read", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.sockets[0].on.opened()
    h.sockets[0].on.message(fromHome({ kind: "version" }))
    await h.advance(60_000)
    expect([last().link, h.sockets.length, h.sockets[0].closed]).toEqual([
      "update",
      1,
      true,
    ])
  })

  it("follows a home that follows no games", async () => {
    const h = harness()
    const { last } = await watched(h)
    h.sockets[0].on.opened()
    h.sockets[0].on.message(offerText(41))
    h.sockets[0].on.message(offerText(42, false, []))
    expect(last()).toMatchObject({ link: "not-following", offer: null })
    // The week kept on the phone stays for when home is out of reach.
    const again = liveFeed(h.ports)
    let kept: Feed | null = null
    again.watch((feed) => {
      kept ??= feed
    })
    expect(kept!.games).toHaveLength(2)
  })

  it("closes in the background and when nobody watches, and keeps the week for next time", async () => {
    const h = harness()
    const { unwatch } = await watched(h)
    h.sockets[0].on.opened()
    h.sockets[0].on.message(offerText(42))
    h.hide(true)
    expect(h.sockets[0].closed).toBe(true)
    h.hide(false)
    await Promise.resolve()
    await Promise.resolve()
    expect(h.sockets).toHaveLength(2)
    unwatch()
    expect(h.sockets[1].closed).toBe(true)
    const again = liveFeed(h.ports)
    let first: Feed | null = null
    again.watch((feed) => {
      first ??= feed
    })
    expect(first!.games).toHaveLength(2)
    expect(first!.offer).toBeNull()
  })
})
