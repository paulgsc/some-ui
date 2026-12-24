/**
 * The LeetType sessions other phones on this home played (HOME-STATE HS4,
 * #4050; `./kinds`' `leetype`, over `./listed-copy`), so a session file
 * opens on this phone where the person left it on the other.
 * `@some-ui/leetype` reads them (its `withHome`), beside its own log; it is
 * handed this and never imported here, so it stays out of the main bundle.
 */
import type { SessionsFromHome } from "@some-ui/leetype"
import { z } from "zod"

import { COPIES } from "./copy-keys"
import type { HomeCopy } from "./home-copy"
import type { ListedPorts } from "./listed-copy"
import { listedCopy } from "./listed-copy"
import { askLeetypeSession, askLeetypeSessions } from "./logs-read"
import { phoneCopy } from "./phone-copy"
import { whileFront } from "./visibility"

/** `GET /leetype/sessions`: at most the newest thousand. */
const LIST = z
  .object({
    sessions: z.array(
      z.object({ session: z.string(), lastAt: z.string(), events: z.number() })
    ),
  })
  .transform(({ sessions }) =>
    sessions.map(({ session, lastAt, events }) => ({
      id: session,
      mark: String(events),
      at: lastAt,
    }))
  )

/** `GET /leetype/sessions/:session/events`, its events as home gave them. */
const ONE = z
  .object({ session: z.string(), events: z.array(z.unknown()) })
  .transform(({ session, events }) => ({ id: session, session, events }))

const Dated = z.object({ at: z.string() })

const lastAt = (events: unknown): number => {
  const last = Dated.safeParse(Array.isArray(events) ? events.at(-1) : null)
  return last.success ? Date.parse(last.data.at) : 0
}

/** The copy over `ports`: what the app uses, and what a test hands in. */
export const leetypeCopy = (ports: ListedPorts): HomeCopy =>
  listedCopy({
    ...ports,
    list: LIST,
    one: ONE,
    maxBytes: COPIES.leetype.bytes,
    order: (held) => lastAt(held.events),
  })

/** What LeetType's phone surface is handed, made once by its host. */
export function leetypeFromHome(): SessionsFromHome {
  // This phone's own, as LeetType's log says once it is open.
  let own: () => ReadonlySet<string> = () => new Set()
  const copy = leetypeCopy({
    ...phoneCopy("leetype"),
    askList: askLeetypeSessions,
    askOne: askLeetypeSession,
    own: () => own(),
  })
  return {
    held: copy.held,
    watch: (mine): (() => void) => {
      own = mine
      return whileFront(copy.refresh)
    },
  }
}
