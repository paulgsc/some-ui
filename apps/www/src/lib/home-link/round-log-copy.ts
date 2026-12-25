/**
 * The sittings of Rust Rounds' cards other phones on this home played
 * (HOME-STATE HS4, #4050; `./kinds`' `roundLog`, over `./listed-copy`), so
 * the cards played on one phone aren't new on the other. Asked of home as
 * Rust Rounds opens and each time the app comes back to the front while it
 * is open, and kept, so the cards say the same away from home.
 *
 * This phone's own join them as they leave it, once home holds them
 * (`./sittings-let-go`), so the newest played on either are here.
 *
 * `@some-ui/rust-rounds` reads them (its `withHome`), beside its own log,
 * which this never touches: what goes home (`./rust-kept`) is this phone's
 * own sittings alone.
 */
import type { Session } from "@some-ui/rust-rounds"
import { LOG_SCHEMA } from "@some-ui/rust-rounds"
import { z } from "zod"

import { phoneRounds, sendAtOnce } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { COPIES } from "./copy-keys"
import type { HomeCopy } from "./home-copy"
import { pairing } from "./index"
import type { ListedPorts } from "./listed-copy"
import { listedCopy } from "./listed-copy"
import { askRoundSitting, askRoundSittings } from "./logs-read"
import { phoneCopy } from "./phone-copy"
import type { OfferPorts } from "./sittings-offer"
import { offerLost } from "./sittings-offer"
import { whileOpen } from "./visibility"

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

/** What `offerLost` reads and writes on this phone. */
const OFFER: OfferPorts = {
  storage: browserLocalStorage,
  store: phoneRounds(),
  copied: () => copy.held(),
  adopt: (records) => copy.adopt(records),
  askOne: askRoundSitting,
  stands: (under) => {
    const now = pairing()
    return now.kind === "paired" && now.id === under
  },
}

const copy: HomeCopy = roundLogCopy({
  ...phoneCopy("roundLog"),
  askList: askRoundSittings,
  askOne: askRoundSitting,
  // Home's own list says which home those noted as left did leave for (LG2).
  // It names other phones' too, so it notes none itself. And what this phone
  // sent and it lacks goes home again.
  listed: (all, under) => {
    phoneRounds().foundAt(under, new Set(all.map(({ id }) => id)))
    void offerLost(OFFER, all, under).then((isOffered) => {
      if (isOffered) sendAtOnce()
    })
  },
  own: () =>
    new Set(
      phoneRounds()
        .open()
        .log.sessions.map(({ id }) => id)
    ),
})

/** Handed to the cards (`RustRoundsPorts`' `fromHome`). */
export const roundLogFromHome = copy.held

/** Takes in sittings of this phone's own as they leave it (`./sittings-let-go`). */
export const adoptSittings = (sessions: ReadonlyArray<Session>): void =>
  copy.adopt(sessions.map((session) => ({ schema: LOG_SCHEMA, ...session })))

/** Asks home now and as the app comes back to the front, until the returned stop. */
export const watchRoundLog = (): (() => void) => whileOpen(copy.refresh)
