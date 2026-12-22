/**
 * Ask home to try again (#3339), on a take wherever it shows: the ask where
 * home says it will hear the take again, under it whether home is hearing it
 * or when it can be asked again, and what came of the last ask, over the
 * screen. Renders `lib/hear-again`'s slice of the screen's state and forwards
 * the tap; its words are `lib/hear-again/words.ts`'.
 */
import type { JSX } from "react"
import { Button, Notice } from "@some-ui/shared"
import type {
  HearAgain,
  HearAgainSlice,
} from "@soundbites/lib/hear-again/model"
import { askable, hearAgainOf } from "@soundbites/lib/hear-again/model"
import { HEAR_AGAIN_WORDS } from "@soundbites/lib/hear-again/words"

const WORDS = HEAR_AGAIN_WORDS

type Take = { readonly id: string; readonly hearAgain?: HearAgain | null }

/** The ask itself, among a take's acts; nothing where home won't hear it again. */
export const HearAgainButton = ({
  take,
  state,
  busy = false,
  onAsk,
}: {
  take: Take
  state: HearAgainSlice
  /** Another act on the screen is under way. */
  busy?: boolean
  onAsk: () => void
}): JSX.Element | null => {
  const hearAgain = hearAgainOf(state, take)
  if (hearAgain === null) return null
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="self-start"
      disabled={busy || state.hearAgain.asking !== null || !askable(hearAgain)}
      onClick={onAsk}
    >
      {WORDS.ask}
    </Button>
  )
}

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
  only,
  onDismiss,
}: {
  state: HearAgainSlice
  /** Only what is said of this take; absent, of any. */
  only?: string | undefined
  onDismiss: () => void
}): JSX.Element | null => {
  const { asking, said } = state.hearAgain
  const mine = only === undefined || said?.id === only ? said : null
  return (
    <>
      {asking !== null && (only === undefined || asking === only) && (
        <Notice>{WORDS.asking}</Notice>
      )}
      {mine !== null && (
        <Notice
          tone={
            mine.kind === "asked" ||
            mine.kind === "settled" ||
            mine.kind === "waiting"
              ? undefined
              : "danger"
          }
          onDismiss={onDismiss}
        >
          {WORDS.said[mine.kind]}
        </Notice>
      )}
    </>
  )
}

/** Under a take: its note, and what the last ask about it came to. */
export const HearAgainLines = ({
  take,
  state,
  onDismiss,
}: {
  take: Take
  state: HearAgainSlice
  onDismiss: () => void
}): JSX.Element => (
  <>
    <HearAgainNote take={take} state={state} />
    <HearAgainNotices state={state} only={take.id} onDismiss={onDismiss} />
  </>
)
