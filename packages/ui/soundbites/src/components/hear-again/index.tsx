/**
 * Ask home to try again (#3339), on a take wherever it shows: the ask is the
 * list's own act on it; here is what is said under it, whether home is hearing it
 * or when it can be asked again, and what came of the last ask, over the
 * screen. Renders `lib/hear-again`'s slice of the screen's state and forwards
 * the tap; its words are `lib/hear-again/words.ts`'.
 */
import type { JSX } from "react"
import { Notice } from "@some-ui/shared"
import type {
  HearAgain,
  HearAgainSlice,
} from "@soundbites/lib/hear-again/model"
import { hearAgainOf } from "@soundbites/lib/hear-again/model"
import { HEAR_AGAIN_WORDS } from "@soundbites/lib/hear-again/words"

const WORDS = HEAR_AGAIN_WORDS

type Take = { readonly id: string; readonly hearAgain?: HearAgain | null }

/** Under a take: whether home is hearing it again, or when it can be asked again. */
export const HearAgainNote = ({
  take,
  state,
}: {
  take: Take
  state: HearAgainSlice
}): JSX.Element | null => {
  const hearAgain = hearAgainOf(state, take)
  if (hearAgain === null) return null
  if (hearAgain.hearing) {
    return (
      <span className="text-muted-foreground block text-xs">
        {WORDS.hearing}
      </span>
    )
  }
  // A span, so it can sit in a row's words wherever they are drawn.
  return hearAgain.askAgainAt === null ? null : (
    <span className="text-muted-foreground block text-xs">
      {WORDS.askAgainAt(hearAgain.askAgainAt)}
    </span>
  )
}

/** What the last ask came to, or that one is under way, over the screen. */
export const HearAgainNotices = ({
  state,
  onDismiss,
}: {
  state: HearAgainSlice
  onDismiss: () => void
}): JSX.Element | null => {
  const { asking, said } = state.hearAgain
  return (
    <>
      {asking !== null && <Notice>{WORDS.asking}</Notice>}
      {said !== null && (
        <Notice
          tone={
            said.kind === "asked" ||
            said.kind === "settled" ||
            said.kind === "waiting"
              ? undefined
              : "danger"
          }
          onDismiss={onDismiss}
        >
          {WORDS.said[said.kind]}
        </Notice>
      )}
    </>
  )
}
