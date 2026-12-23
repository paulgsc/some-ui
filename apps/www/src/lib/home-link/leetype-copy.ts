/**
 * The LeetType sessions other phones on this home played (HOME-STATE HS4,
 * #4050; `./kinds`' `leetype`, over `./listed-copy`), so a session file
 * opens on this phone where the person left it on the other. Asked of home
 * as LeetType opens on the phone and each time the app comes back to the
 * front while it is open, and kept, so it says the same away from home.
 *
 * `@some-ui/leetype` reads them (its `withHome`), beside its own log, which
 * this never touches: what goes home (`./leetype-log`), to Drive and in the
 * study-context export is this phone's own sessions alone. The package is
 * handed this and never imported here, so it stays out of the main bundle.
 */
import type { SessionsFromHome } from "@some-ui/leetype"
import { z } from "zod"

import type { HomeCopy } from "./home-copy"
import type { ListedSpec } from "./listed-copy"
import { listedCopy } from "./listed-copy"
import { askLeetypeSession, askLeetypeSessions } from "./logs-read"
import { PHONE_COPY } from "./phone-copy"
import { onFront } from "./visibility"

/**
 * The most this copy keeps, as JSON: some fifty sessions of another
 * phone's. It shares the page's storage with this phone's own log. The
 * sessions longest ago go first: what they left parked is then only said on
 * the phone that played them.
 */
const MAX_BYTES = 512 * 1024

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
export const leetypeCopy = (
  ports: Omit<ListedSpec, "list" | "one" | "order" | "maxBytes">
): HomeCopy =>
  listedCopy({
    ...ports,
    list: LIST,
    one: ONE,
    order: (held) => lastAt(held.events),
    maxBytes: MAX_BYTES,
  })

/** What LeetType's phone surface is handed, made once by its host. */
export function leetypeFromHome(): SessionsFromHome {
  // This phone's own, as LeetType's log says once it is open.
  let own: () => ReadonlySet<string> = () => new Set()
  const copy = leetypeCopy({
    ...PHONE_COPY,
    key: "some-ui:leetype-home-copy",
    askList: askLeetypeSessions,
    askOne: askLeetypeSession,
    own: () => own(),
  })
  return {
    held: copy.held,
    watch: (mine): (() => void) => {
      own = mine
      const refresh = (): void => void copy.refresh()
      refresh()
      return onFront(refresh)
    },
  }
}
