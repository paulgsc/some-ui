/**
 * A week's published readings (RR40, #4156), asked of `paulgsc/testing`,
 * where the Monday routine puts them: one public `GET`, carrying no account,
 * as Studio's clips are read (`lib/studio-clips`). Home isn't asked and
 * keeps no copy. The host serves JSON as text, so it is read as JSON
 * whatever its type says.
 */
import { apiClient } from "@some-ui/fetch-kit"
import type { AskReadings } from "@some-ui/rust-rounds"
import { readingsPath } from "@some-ui/rust-rounds"
import { TESTING_DATA } from "@some-ui/video-render"

import { PUBLIC_READ } from "@/lib/file-host-config"

/** Every failure is the same to the reader: the readings aren't here yet. */
export const askReadings: AskReadings = async (week) => {
  try {
    const body = await apiClient.get<unknown>(
      new URL(`${TESTING_DATA}/${readingsPath(week)}`),
      { ...PUBLIC_READ, responseAs: "json" }
    )
    return { kind: "file", body }
  } catch {
    return { kind: "missed" }
  }
}
