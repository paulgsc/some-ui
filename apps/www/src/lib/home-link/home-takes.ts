/**
 * Whether the paired home takes what came with contract epoch `epoch`, as it
 * last said. An older home drops a part of a request it doesn't know, or
 * refuses it, so the phone asks first: this build asks home for its own epoch
 * (`./serves-model`), and is served only by a home at least as new. False
 * while the build's own snapshot of the server is older still.
 */
import { SERVER_CONTRACT_EPOCH } from "@some-ui/server-routes"

import type { Serves } from "./serves-model"
import { servesNow, servesSoon } from "./serves-now"

// Widened from the snapshot's literal, which moves with each sync.
const SNAPSHOT_EPOCH: number = SERVER_CONTRACT_EPOCH

export const homeTakes = (epoch: number): boolean =>
  SNAPSHOT_EPOCH >= epoch && servesNow() === "fits"

/**
 * Whether to offer what home must take and what is kept here until it does:
 * this build's home takes it, and the paired one hasn't `said` it is older.
 * Not known yet, as with no way to home, is no reason to withhold it.
 */
export const homeMayTake = (epoch: number, said: Serves | null): boolean =>
  SNAPSHOT_EPOCH >= epoch && said !== "not-yet" && said !== "updating"

/** How long a run waits for what home says of this build: its ask is out already. */
const SAID_WITHIN_MS = 10_000

/**
 * The same, for what can't be said later, once home has said it: waits for
 * the ask the app made as it started, or came back, `SAID_WITHIN_MS` at most.
 * False where no answer came by then. Never asks (LA22).
 */
export const homeTakesSoon = async (epoch: number): Promise<boolean> =>
  SNAPSHOT_EPOCH >= epoch && (await servesSoon(SAID_WITHIN_MS)) === "fits"
