/**
 * A share through Android's share sheet as the Intent family runs it, with
 * its way out (WT1, C2459): `useAsyncIntent` over a share that takes a
 * `ShareWait` (`lib/share-files`). Letting go stops the preparing and opens
 * no sheet. Once a sheet has opened, the files may have gone whatever the
 * share says next, and nothing is marked as shared or arrived after a let
 * go, so it says so: they are offered again next time. Studio's "Share with
 * Claude", an idea's Share and Soundbites' "Share with an agent" use it.
 */
import type { ReactNode } from "react"
import { useCallback, useRef, useState } from "react"
import { Notice } from "@some-ui/shared"

import { useAsyncIntent } from "@/lib/intent"
import type { UseAsyncIntentResult } from "@/lib/intent/use-async-intent"
import type { ShareWait } from "@/lib/share-files"

export const SHARE_WAIT_WORDS = {
  /** Said once a share let go of had opened Android's share sheet. */
  mayHaveGone:
    "Stopped waiting. If you'd already picked where they go, they may have gone. They're offered again next time.",
  /** An earlier share's sheet is still open, a let-go one included (SHR1). */
  behind: "Waiting for the earlier share sheet to close…",
} as const

export type ShareIntent<TVariables, TData> = UseAsyncIntentResult<
  TVariables,
  TData
> & {
  /** What the screen says after a let go, over it; null otherwise. */
  readonly said: ReactNode
  /**
   * What the wait says: `own` while this share prepares or its sheet opens,
   * or that it waits for an earlier share's sheet to close (SHR1).
   */
  readonly waitingSaid: (own: string) => string
}

export function useShareIntent<TVariables, TData>(
  share: (variables: TVariables, wait: ShareWait) => Promise<TData>,
  /** What a let go after the sheet opened says, where these words don't fit. */
  goneWords: string = SHARE_WAIT_WORDS.mayHaveGone
): ShareIntent<TVariables, TData> {
  // The run whose sheet opened, by number: a sheet a let-go run opens late
  // never speaks for a newer run.
  const runRef = useRef(0)
  const [opened, setOpened] = useState(0)
  const [mayHaveGone, setMayHaveGone] = useState(false)
  // This run was told it waits behind an earlier share, until its sheet
  // opens; told at once as the share begins, so never late.
  const [behind, setBehind] = useState(false)
  const intent = useAsyncIntent(
    (variables: TVariables, signal: AbortSignal) => {
      runRef.current += 1
      const run = runRef.current
      setMayHaveGone(false)
      setBehind(false)
      return share(variables, {
        signal,
        onSheet: () => {
          setOpened(run)
          setBehind(false)
        },
        onBehind: () => {
          setBehind(true)
        },
      })
    },
    { presentation: "interactive" }
  )
  const { letGo: abandon } = intent
  const letGo = useCallback((): void => {
    if (opened === runRef.current) setMayHaveGone(true)
    abandon()
  }, [abandon, opened])
  return {
    ...intent,
    letGo,
    waitingSaid: (own) => (behind ? SHARE_WAIT_WORDS.behind : own),
    said: mayHaveGone ? <Notice dismissible>{goneWords}</Notice> : null,
  }
}
