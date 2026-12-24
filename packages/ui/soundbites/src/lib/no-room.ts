import type { HomeHolds, NoRoom } from "@some-ui/voice-capture"
import { noRoomWhile } from "@some-ui/voice-capture"

import { displacedBy, SOUNDBITE_LIMIT } from "./policy"
import type { Soundbite } from "./types"

/**
 * Why the next soundbite can't be kept: the phone holds its limit and too
 * few may leave for it (`displacedBy`, what the store goes by), or whether
 * they may isn't known yet (PO1). Null while there is room, or it can be made.
 */
export function noRoomFor(
  kept: ReadonlyArray<Soundbite>,
  atHome: (id: string) => HomeHolds
): NoRoom | null {
  if (kept.length < SOUNDBITE_LIMIT) return null
  return noRoomWhile<string>(
    (leaves) => displacedBy(kept, null, leaves) !== null,
    atHome
  )
}
