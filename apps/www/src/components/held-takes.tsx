/**
 * What was said and isn't kept yet (FP1, `@some-ui/voice-capture`'s
 * `heldTakes`), over whatever screen is open: Keep it, the page that makes
 * room, or Throw it away, which asks once more. It has no close: what is held
 * goes only when it is kept or thrown away.
 */
import type { JSX } from "react"
import { useState, useSyncExternalStore } from "react"
import { Notice, RoomPageLink } from "@some-ui/shared"
import type { HeldTakes } from "@some-ui/voice-capture"
import { heldTakes } from "@some-ui/voice-capture"

import { HELD_TAKES } from "@/lib/held-takes-words"

export const HeldTakesNotice = ({
  held = heldTakes,
}: {
  /** The phone's own unless a test gives one. */
  held?: HeldTakes
}): JSX.Element | null => {
  const takes = useSyncExternalStore(held.subscribe, held.getSnapshot)
  /** The take whose Throw away was tapped once. */
  const [asked, setAsked] = useState<number | null>(null)
  const oldest = takes.at(0)
  if (oldest === undefined) return null
  const { id, why, trying } = oldest
  return (
    <Notice
      tone="warning"
      action={{
        label: trying ? HELD_TAKES.keeping : HELD_TAKES.keep,
        disabled: trying,
        onClick: (): void => held.keep(id),
      }}
    >
      <span className="block">{HELD_TAKES.said[why](takes.length > 1)}</span>
      {why === "full" && (
        <RoomPageLink page="phoneStorage" className="block text-left" />
      )}
      {!trying && (
        <button
          type="button"
          className="text-muted-foreground block min-h-11 text-left underline underline-offset-2"
          onClick={() => {
            if (asked === id) held.discard(id)
            else setAsked(id)
          }}
        >
          {asked === id ? HELD_TAKES.throwAwaySure : HELD_TAKES.throwAway}
        </button>
      )}
    </Notice>
  )
}
