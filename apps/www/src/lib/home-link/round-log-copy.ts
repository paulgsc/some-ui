/**
 * The sittings of Rust Rounds' cards other phones on this home played
 * (HOME-STATE HS4, #4050; `./kinds`' `roundLog`, over `./listed-copy`), so
 * the cards played on one phone aren't new on the other. Asked of home as
 * Rust Rounds opens and each time the app comes back to the front while it
 * is open, and kept, so the cards say the same away from home.
 *
 * `@some-ui/rust-rounds` reads them (its `withHome`), beside its own log,
 * which this never touches: what goes home (`./rust-kept`) is this phone's
 * own sittings alone.
 */
import { z } from "zod"

import { phoneRounds } from "@/lib/rust-rounds"

import type { HomeCopy } from "./home-copy"
import type { ListedSpec } from "./listed-copy"
import { listedCopy } from "./listed-copy"
import { askRoundSitting, askRoundSittings } from "./logs-read"
import { PHONE_COPY } from "./phone-copy"
import { onFront } from "./visibility"

/**
 * The most this copy keeps, as JSON, with what rustc printed for each card.
 * It shares the page's storage with this phone's own log. The sittings
 * longest ago go first: a card played only in those reads as new here.
 */
const MAX_BYTES = 512 * 1024

/** `GET /rust-round-log/sessions`: every sitting, by its last revision. */
const LIST = z
  .object({
    sessions: z.array(
      z.object({ id: z.string(), sha256: z.string(), writtenAt: z.string() })
    ),
  })
  .transform(({ sessions }) =>
    sessions.map(({ id, sha256, writtenAt }) => ({
      id,
      mark: sha256,
      at: writtenAt,
    }))
  )

/** `GET /rust-round-log/sessions/:id`: the sitting as its phone sent it. */
const ONE = z.looseObject({ id: z.string() })

/** The copy over `ports`: what the app uses, and what a test hands in. */
export const roundLogCopy = (
  ports: Omit<ListedSpec, "list" | "one" | "order" | "maxBytes">
): HomeCopy =>
  listedCopy({
    ...ports,
    list: LIST,
    one: ONE,
    order: ({ startedAt }) =>
      typeof startedAt === "string" ? Date.parse(startedAt) || 0 : 0,
    maxBytes: MAX_BYTES,
  })

const copy = roundLogCopy({
  ...PHONE_COPY,
  key: "some-ui:rust-rounds.home-copy",
  askList: askRoundSittings,
  askOne: askRoundSitting,
  own: () =>
    new Set(
      phoneRounds()
        .open()
        .log.sessions.map(({ id }) => id)
    ),
})

/** Handed to the cards (`RustRoundsPorts`' `fromHome`). */
export const roundLogFromHome = copy.held

/** Asks home now and as the app comes back to the front, until the returned stop. */
export function watchRoundLog(): () => void {
  const refresh = (): void => void copy.refresh()
  refresh()
  return onFront(refresh)
}
