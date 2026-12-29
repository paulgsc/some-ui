/**
 * The study list's "Let it go" in the Android app (LA23,
 * docs/learner-data-authority.md): the confirm, the tap and what the row
 * says after. On a paired phone the confirm says home keeps the session, and
 * the tap copies it home and lets the phone's copy go only once home holds
 * it as it is (`lib/home-link/study-let-go`); anything short of that keeps
 * it here, said in the row. On a phone known to be unpaired the confirm says
 * it can't be brought back, and the tap deletes it as it always did. Every
 * word is `lib/home-link/words`' `LET_GO`.
 *
 * `useSessionLetGo` is that flow without its confirm, which the phone-full
 * offer's "Remove it" (`components/settings/device-storage.tsx`, PF1) asks
 * in its own words.
 *
 * Device build only, like this module (`build.paths.ts`): the study list
 * (`./phone-study-list`) picks `useHomeLetGo` behind an inline
 * `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX, ReactNode } from "react"
import type { Intent } from "@some-ui/intent-kit"
import { matchIntent, waiting } from "@some-ui/intent-kit"
import { Notice, useConfirmSheet, WaitingNotice } from "@some-ui/shared"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { hostOf, useHomeLink } from "@/lib/home-link"
import type { LetGoPromise, LetGoRun } from "@/lib/home-link/study-let-go"
import {
  leftPhone,
  letSessionGoFor,
  promiseOf,
} from "@/lib/home-link/study-let-go"
import { LET_GO } from "@/lib/home-link/words"
import { useAsyncIntent } from "@/lib/intent"
import { IntentFailure } from "@/lib/intent/render"
import type { SessionRecord } from "@/lib/tenant"
import { sessionsKey } from "@/lib/tenant"

/** What a session row needs of "Let it go": the confirm, and what to show. */
export type LetGoControl = {
  /** Opens the confirm. */
  readonly ask: () => void
  /**
   * What the row says, over the screen (`Notice`): working, why it stayed,
   * or a failure to retry.
   */
  readonly lines: ReactNode
  /** The confirm sheet, rendered once in the row. */
  readonly sheet: ReactNode
}

/**
 * "Let it go"'s flow, for a control that asks in its own words: what it may
 * promise now, who keeps it, and the run. The promise and the host travel
 * with `start`: what the question said is what runs, and its end names the
 * host the question did, however the pairing moved while it was shown. `start` asks nothing itself, so only a caller that asks first
 * may import this module (LA23; `LET_GO_CALLERS` in
 * `lib/serving-privacy/__tests__/egress-choke-points.test.ts`).
 */
export type SessionLetGo = {
  /** What a question asked now may promise (`promiseOf`). */
  readonly promise: LetGoPromise
  /** Who keeps it: the paired host, or "home" while the pairing is unsure. */
  readonly host: string
  readonly state: Intent<LetGoRun>
  /** Counts runs, for `useIntentEffect`. */
  readonly attempt: number
  readonly start: (id: string, promised: LetGoPromise, host: string) => void
  /**
   * Stops waiting (WT1, C2456): the link's run stops, and the session stays
   * on this phone unless it had already begun to leave.
   */
  readonly letGo: () => void
}

export function useSessionLetGo(): SessionLetGo {
  const queryClient = useQueryClient()
  const link = useHomeLink()
  const host = link.link.kind === "paired" ? hostOf(link.link.base) : "home"
  // Said from the flow, not an effect: a row unmounts once the list it
  // refreshes no longer holds the session.
  const letGo = useAsyncIntent(
    (
      asked: { id: string; promised: LetGoPromise; host: string },
      signal: AbortSignal
    ) =>
      letSessionGoFor(
        asked.host,
        asked.id,
        asked.promised,
        (end) => {
          if (end.kind === "kept-home" || end.kind === "off-list") {
            toast.success(LET_GO.ended(end, asked.host))
          }
          void queryClient.invalidateQueries({ queryKey: sessionsKey })
        },
        undefined,
        signal
      ),
    { presentation: "interactive" }
  )
  return {
    promise: promiseOf(link),
    host,
    state: letGo.state,
    attempt: letGo.attempt,
    start: (id, promised, asked) => letGo.start({ id, promised, host: asked }),
    letGo: letGo.letGo,
  }
}

export function useHomeLetGo(
  session: SessionRecord,
  /** Whether home alone has it, and this phone only lists it. */
  isAtHome: boolean
): LetGoControl {
  const { ask, sheet } = useConfirmSheet()
  const letGo = useSessionLetGo()
  const { host, promise } = letGo

  const lines = matchIntent(letGo.state, {
    idle: (): JSX.Element | null => null,
    working: (): JSX.Element | null =>
      // One home alone has isn't sent there: nothing to wait on.
      promise === "home" && !isAtHome ? (
        <WaitingNotice
          waiting={waiting(LET_GO.working(host), letGo.letGo)}
          letGoLabel={LET_GO.keepHere}
        />
      ) : null,
    succeeded: (run): JSX.Element | null =>
      leftPhone(run.end) ? null : (
        <Notice role="alert" tone="warning" dismissible>
          <span className="break-words">{LET_GO.ended(run.end, run.host)}</span>
        </Notice>
      ),
    failed: (error, retry): JSX.Element => (
      <IntentFailure error={error} onRetry={retry} />
    ),
  })

  return {
    ask: (): void => {
      const promised = promise
      const asked = host
      ask({
        title: LET_GO.title,
        description: isAtHome
          ? LET_GO.offList(session.name, asked)
          : LET_GO.question(session.name, promised, asked),
        confirm: LET_GO.confirm,
        onConfirm: () => letGo.start(session.id, promised, asked),
      })
    },
    lines,
    sheet,
  }
}
