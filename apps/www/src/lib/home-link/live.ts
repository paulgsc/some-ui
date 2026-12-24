/**
 * The game day's live feed (GWB4, #2078): the recorder's `FeedPort`, over
 * its live socket to the paired home. `./live-machine`'s pure `step` decides,
 * `./socket-runtime` owns the socket, the timers and the pairing read, and
 * this runs what Game day alone does: the pull, and the week it keeps.
 *
 * LA21 (docs/learner-data-authority.md): open only while Game day watches it,
 * in front and paired; this runtime opens, sends and arms timers only as
 * `step`'s effects say.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { assertNever, openRecord, writeRecord } from "@some-ui/core-utils"
import type {
  Feed,
  FeedChoice,
  FeedPort,
  Game,
  HomeMessage,
} from "@some-ui/game-week"

import { browserLocalStorage } from "@/lib/tenant/storage"

import type { LiveEffect, LiveEvent } from "./live-machine"
import { feedOf, initialLive, step } from "./live-machine"
import { parseWeek } from "./live-model"
import type { SocketPorts } from "./socket-runtime"
import { createSocket, phoneSocket } from "./socket-runtime"

const WEEK_KEY = "some-ui:game-week.week"
const WEEK_QUARANTINE = "some-ui:game-week.week.unreadable."

/** The messages, as the recorder reads and writes them (`@some-ui/game-week`). */
export type LiveWire = {
  read: (text: string) => HomeMessage
  hello: (
    choice: FeedChoice,
    lastSeq: number | null,
    utcOffsetMinutes: number
  ) => string
  ping: (phoneAt: number) => string
}

export type LivePorts = SocketPorts & {
  wire: LiveWire
  /** Milliseconds since the epoch. */
  now: () => number
  /** Minutes east of UTC, where the phone is now. */
  utcOffsetMinutes: () => number
  /** Where the week's games are kept between visits; null keeps them for the page. */
  storage: KeyedStorage | null
}

export function liveFeed(ports: LivePorts): FeedPort {
  const listeners = new Set<(feed: Feed) => void>()
  let state = initialLive(readWeek(ports.storage))
  const socket = createSocket(ports, {
    dispatch: (event) => dispatch(event),
    heard: (at, text) =>
      dispatch({
        kind: "heard",
        at,
        message: ports.wire.read(text),
        now: ports.now(),
      }),
    ping: () => ports.wire.ping(ports.now()),
  })

  function dispatch(event: LiveEvent): void {
    const before = feedOf(state)
    const next = step(state, event)
    state = next.state
    for (const effect of next.effects) run(effect)
    const after = feedOf(state)
    if (
      before.games !== after.games ||
      before.offer !== after.offer ||
      before.link !== after.link ||
      before.offsetMs !== after.offsetMs
    ) {
      for (const listener of listeners) listener(after)
    }
  }

  function run(effect: LiveEffect): void {
    switch (effect.kind) {
      case "hello": {
        socket.send(
          ports.wire.hello(
            effect.choice,
            effect.lastSeq,
            ports.utcOffsetMinutes()
          )
        )
        return
      }
      case "keep-week": {
        keepWeek(ports.storage, effect.games)
        return
      }
      case "read-pairing":
      case "open":
      case "close":
      case "ping":
      case "arm":
      case "disarm":
      case "reached": {
        socket.run(effect)
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  return {
    watch(listener): () => void {
      listeners.add(listener)
      if (listeners.size === 1) socket.start()
      listener(feedOf(state))
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) socket.stop()
      }
    },
    choose(choice): void {
      dispatch({ kind: "choose", choice })
    },
  }
}

function readWeek(storage: KeyedStorage | null): ReadonlyArray<Game> {
  if (storage === null) return []
  const opened = openRecord(storage, WEEK_KEY, parseWeek, WEEK_QUARANTINE)
  return opened.kind === "kept" ? opened.value : []
}

function keepWeek(
  storage: KeyedStorage | null,
  games: ReadonlyArray<Game>
): void {
  if (storage !== null)
    writeRecord(storage, WEEK_KEY, JSON.stringify(games), parseWeek)
}

/**
 * The recorder's feed on this phone: the paired home's live socket, reading
 * and writing the messages with `wire` (the recorder's own, which the Game
 * day route hands in: `@some-ui/game-week` is the phone's alone).
 */
export function gameDayFeed(wire: LiveWire): FeedPort {
  return liveFeed({
    ...phoneSocket("game-week.v1"),
    wire,
    now: () => Date.now(),
    utcOffsetMinutes: () => -new Date().getTimezoneOffset(),
    storage: browserLocalStorage,
  })
}
