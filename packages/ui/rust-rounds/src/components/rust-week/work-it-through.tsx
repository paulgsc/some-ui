import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { CopyFallback } from "@rust-rounds/components/copy-fallback"
import type { Ticket } from "@rust-rounds/lib/formats/week"
import type { HandOffRuntime } from "@rust-rounds/lib/week-play/hand-off"
import { handOffsOf, lastReturn } from "@rust-rounds/lib/week-play/hand-off"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { CAME_BACK_WITH } from "@some-ui/core-utils"
import { Button } from "@some-ui/shared"

const PARTNER = WEEK_WORDS.flow.partner

/**
 * "Work it through with any model" on a ticket's read step (RR35, #4057):
 * the copy for any chat, the owner's picks in it only when they switch them
 * on, and what they worked it through with. The runtime
 * (`lib/week-play/hand-off`) owns the clipboard and what is kept; this
 * reads its snapshot and dispatches.
 *
 * It holds still (HS1): the return's choices are always there, waiting on
 * a copy of this ticket before they take a tap, and the one kept reads as
 * pressed; what was just done is said over the screen (`HandOffNotice`).
 * Only a refused copy adds a fold, which the owner opens.
 */
export const WorkItThrough = ({
  ticket,
  handOff,
}: {
  ticket: Ticket
  handOff: HandOffRuntime
}): JSX.Element => {
  const state = useSyncExternalStore(handOff.subscribe, handOff.getSnapshot)
  const handOffs = handOffsOf(state.made)
  const copied = handOffs.some((each) => each.ticket === ticket.id)
  const came = lastReturn(handOffs, ticket.id)
  const { copy } = state
  const repos = new Set((ticket.code ?? []).map(({ repo }) => repo)).size
  return (
    <section
      aria-label={PARTNER.heading}
      className="flex min-w-0 flex-col gap-2 border-t pt-3"
    >
      <h3 className="text-sm font-semibold">{PARTNER.heading}</h3>
      <p className="text-muted-foreground text-sm">{PARTNER.line(repos)}</p>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="size-5"
          checked={state.prediction}
          onChange={(event) =>
            handOff.dispatch({
              type: "prediction",
              on: event.currentTarget.checked,
            })
          }
        />
        {PARTNER.prediction}
      </label>
      <Button
        variant="outline"
        onClick={() => handOff.dispatch({ type: "copy", ticket: ticket.id })}
      >
        {copy.kind === "copying" && copy.what === ticket.id
          ? PARTNER.copying
          : PARTNER.copy}
      </Button>
      <p className="text-muted-foreground text-xs">{PARTNER.only}</p>
      {copy.kind === "failed" && copy.what === ticket.id && (
        <CopyFallback label={PARTNER.showText} text={copy.text} />
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{PARTNER.back}</legend>
        <div className="flex flex-wrap gap-2">
          {CAME_BACK_WITH.map((each) => (
            <Button
              key={each}
              variant={came?.with === each ? "default" : "outline"}
              size="sm"
              aria-pressed={came?.with === each}
              // Input: the choices wait on a copy of this ticket, never on a call.
              disabled={!copied}
              onClick={() =>
                handOff.dispatch({
                  type: "cameBack",
                  ticket: ticket.id,
                  with: each,
                })
              }
            >
              {PARTNER.with[each]}
            </Button>
          ))}
        </div>
      </fieldset>
    </section>
  )
}
