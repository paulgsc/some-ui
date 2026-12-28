/**
 * Whether the paired home takes what came with contract epoch `epoch`, as it
 * last said. An older home drops a part of a request it doesn't know, or
 * refuses it, so the phone asks first: this build asks home for its own epoch
 * (`./serves-model`), and is served only by a home at least as new. False
 * while the build's own snapshot of the server is older still.
 */
import { SERVER_CONTRACT_EPOCH } from "@some-ui/server-routes"

import { servesNow } from "./serves-now"

// Widened from the snapshot's literal, which moves with each sync.
const SNAPSHOT_EPOCH: number = SERVER_CONTRACT_EPOCH

export const homeTakes = (epoch: number): boolean =>
  SNAPSHOT_EPOCH >= epoch && servesNow() === "fits"
