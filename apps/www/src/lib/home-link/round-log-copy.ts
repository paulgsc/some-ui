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

import { COPIES } from "./copy-keys"
import type { HomeCopy } from "./home-copy"
import type { ListedPorts } from "./listed-copy"
import { listedCopy } from "./listed-copy"
import { askRoundSitting, askRoundSittings } from "./logs-read"
import { phoneCopy } from "./phone-copy"
import { whileFront } from "./visibility"

/** `GET /rust-round-log/sessions`: every sitting, by its last revision. */
const LIST = z
  .object({
    sessions: z.array(
      z.object({ id: z.string(), sha256: z.string(), startedAt: z.string() })
    ),
  })
  .transform(({ sessions }) =>
    sessions.map(({ id, sha256, startedAt }) => ({
      id,
      mark: sha256,
      at: startedAt,
    }))
  )

/** `GET /rust-round-log/sessions/:id`: the sitting as its phone sent it. */
const ONE = z.looseObject({ id: z.string() })

/** The copy over `ports`: what the app uses, and what a test hands in. */
export const roundLogCopy = (ports: ListedPorts): HomeCopy =>
  listedCopy({
    ...ports,
    list: LIST,
    one: ONE,
    maxBytes: COPIES.roundLog.bytes,
    order: ({ startedAt }) =>
      typeof startedAt === "string" ? Date.parse(startedAt) || 0 : 0,
  })

const copy = roundLogCopy({
  ...phoneCopy("roundLog"),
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
export const watchRoundLog = (): (() => void) => whileFront(copy.refresh)
