/**
 * One home and its phones' watches for what moved (`lib/home-link/moved`), over fake
 * sockets and one hand-turned clock: what paulgsc/server's `/ws/moved` does,
 * as agreed on #4277. A write by one phone is told to every other phone's
 * open socket, by its route alone.
 */
import type { LiveSocketEvents } from "@/lib/home-link/live-socket"
import type { Pairing } from "@/lib/home-link/model"
import type { Moved, MovedPorts } from "@/lib/home-link/moved"
import { createMoved, kindsOf } from "@/lib/home-link/moved"
import { PING_TEXT } from "@/lib/home-link/moved-machine"

type Socket = {
  readonly phone: string
  readonly url: string
  readonly on: LiveSocketEvents
  readonly sent: Array<string>
  closed: boolean
}

type PhoneSocket = {
  readonly moved: Moved
  readonly hide: (isHidden: boolean) => void
  /** Another request of this phone's found home there again after a silence. */
  readonly back: () => void
  /** The home link holds the phone away from home, or no more (AW1). */
  readonly hold: (is: boolean) => void
  /** How often a socket told the link home answered. */
  readonly reached: () => number
  /** The phone's record of its pairing is still being read, as the app starts. */
  readonly reading: () => void
  /** The pairing changes: null unpairs it. */
  readonly pair: (id: string | null) => void
  /** Its sockets home hasn't closed and it hasn't let go. */
  readonly open: () => ReadonlyArray<Socket>
}

export type MovedWorld = {
  readonly sockets: ReadonlyArray<Socket>
  /** `by` wrote by `route`: every other phone is told. */
  readonly wrote: (by: string, route: string) => void
  /** Home says `text` on every open socket. */
  readonly says: (text: string) => void
  /** Home closes every open socket with `code`. */
  readonly closes: (code: number) => void
  /** Whether home answers a handshake. */
  readonly reachable: (is: boolean) => void
  readonly phone: (name: string, over?: Partial<MovedPorts>) => PhoneSocket
  readonly advance: (ms: number) => Promise<void>
}

/** Lets every promise already owed resolve, a lazy import among them. */
const settle = async (): Promise<void> => {
  await kindsOf([])
  for (let n = 0; n < 10; n += 1) await Promise.resolve()
}

export function movedWorld(): MovedWorld {
  let now = 1_000
  let isUp = true
  const timers: Array<{ at: number; run: () => void; live: boolean }> = []
  const sockets: Array<Socket> = []
  const open = (): ReadonlyArray<Socket> => sockets.filter((s) => !s.closed)
  const after = (ms: number, run: () => void): (() => void) => {
    const timer = { at: now + ms, run, live: true }
    timers.push(timer)
    return () => {
      timer.live = false
    }
  }
  const says = (text: string, to = open()): void => {
    for (const socket of to) socket.on.message(text)
  }
  return {
    sockets,
    says: (text) => says(text),
    wrote: (by, route) =>
      says(
        JSON.stringify({ type: "moved", v: 1, routes: [route] }),
        open().filter((s) => s.phone !== by)
      ),
    closes: (code): void => {
      for (const socket of open()) {
        socket.closed = true
        socket.on.closed(code)
      }
    },
    reachable: (is): void => {
      isUp = is
      if (is) return
      for (const socket of open()) {
        socket.closed = true
        socket.on.closed(1006)
      }
    },
    phone: (name, over = {}): PhoneSocket => {
      let pairing: Pairing = { kind: "paired", id: `${name}-p1` }
      let releases = 0
      let isHeld = false
      let reached = 0
      const link = new Set<() => void>()
      const seen = new Set<(isHidden: boolean) => void>()
      const relink = (): void => {
        for (const listener of link) listener()
      }
      const moved = createMoved({
        pairing: () =>
          Promise.resolve(
            pairing.kind === "paired"
              ? { base: "https://home.example/api/v1", token: name }
              : null
          ),
        onLink: (listener) => {
          link.add(listener)
          return (): boolean => link.delete(listener)
        },
        held: () => isHeld,
        releases: () => releases,
        reached: (): void => {
          reached += 1
        },
        pairingId: () => pairing,
        open: (url, token, on) => {
          const socket: Socket = {
            phone: token,
            url,
            on,
            sent: [],
            closed: false,
          }
          sockets.push(socket)
          after(0, () => {
            if (socket.closed) return
            if (isUp) on.opened()
            else {
              socket.closed = true
              on.closed(1006)
            }
          })
          return {
            send: (text): void => {
              socket.sent.push(text)
              if (text !== PING_TEXT || !isUp) return
              after(0, () => {
                if (!socket.closed)
                  on.message(JSON.stringify({ type: "pong", v: 1 }))
              })
            },
            close: (): void => {
              socket.closed = true
            },
          }
        },
        after,
        onVisibility: (listener) => {
          seen.add(listener)
          listener(false)
          return (): boolean => seen.delete(listener)
        },
        now: () => now,
        kindsOf,
        ...over,
      })
      return {
        moved,
        hide: (isHidden): void => {
          for (const listener of seen) listener(isHidden)
        },
        back: (): void => {
          releases += 1
          relink()
        },
        hold: (is): void => {
          isHeld = is
          if (!is) releases += 1
          relink()
        },
        reached: () => reached,
        reading: (): void => {
          pairing = { kind: "reading" }
        },
        pair: (id): void => {
          pairing = id === null ? { kind: "unpaired" } : { kind: "paired", id }
          relink()
        },
        open: () => open().filter((s) => s.phone === name),
      }
    },
    advance: async (ms): Promise<void> => {
      const until = now + ms
      for (;;) {
        await settle()
        const next = timers
          .filter((t) => t.live && t.at <= until)
          .sort((a, b) => a.at - b.at)
          .shift()
        if (next === undefined) break
        now = next.at
        next.live = false
        next.run()
      }
      now = until
      await settle()
    },
  }
}
