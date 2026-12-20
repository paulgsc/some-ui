/**
 * Where Video notes' download stands, over the screen (HS1): while the zip
 * is made and Android's share sheet waits, a `WaitingNotice` with "Not
 * now" (WT1, C2459), which lets the download go and marks nothing
 * downloaded; then what it came to. In its own file so the notes screen's
 * other controls stay counted by `check:waits`.
 */
import type { JSX } from "react"
import { assertNever } from "@some-ui/core-utils"
import { waiting } from "@some-ui/intent-kit"
import { Notice, WaitingNotice } from "@some-ui/shared"

import { SHARE_WAIT_WORDS } from "@/lib/share-intent"

import type { Sending } from "@/lib/episode-feedback/video-notes"
import { VIDEO_NOTES_WORDS as WORDS } from "@/lib/episode-feedback/video-notes"

export const SendingNotice = ({
  sending,
  letGo,
}: {
  sending: Sending
  letGo: () => void
}): JSX.Element | null => {
  switch (sending.kind) {
    case "idle": {
      return null
    }
    case "making": {
      return (
        <WaitingNotice
          waiting={waiting(
            sending.behind ? SHARE_WAIT_WORDS.behind : WORDS.sending.making,
            letGo
          )}
        />
      )
    }
    case "sent": {
      return <Notice>{WORDS.sending.sent(sending.count, sending.left)}</Notice>
    }
    case "cancelled": {
      return <Notice>{WORDS.sending.cancelled}</Notice>
    }
    case "letGo": {
      return (
        <Notice>
          {sending.mayHaveGone
            ? WORDS.sending.mayHaveGone
            : WORDS.sending.letGo}
        </Notice>
      )
    }
    case "failed": {
      return (
        <Notice tone="danger">{WORDS.sending.failed(sending.summary)}</Notice>
      )
    }
    default: {
      return assertNever(sending)
    }
  }
}
