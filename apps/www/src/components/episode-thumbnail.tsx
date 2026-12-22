/**
 * An episode's thumbnail, with Save, which hands it to the share sheet so
 * the owner keeps it where they choose (C1025); Save is withdrawn where this
 * build can't share. Its wait is said with a way out (WT1, C2459): "Not now"
 * opens no sheet, and once the sheet had opened, it says the thumbnail may
 * have gone. In a file of its own, so its notice exempts no other control of
 * the episode's files from `check:waits`.
 */
import type { JSX } from "react"
import { isIntentWorking, waiting } from "@some-ui/intent-kit"
import { Button, Notice, WaitingNotice } from "@some-ui/shared"

import type { Feed } from "@/lib/call-videos"
import { ASSET_WORDS, saveThumbnail } from "@/lib/call-videos"
import { useShareIntent } from "@/lib/share-intent"

export const Thumbnail = ({
  feed,
  episodeKey,
  base64,
}: {
  feed: Feed
  episodeKey: string
  base64: string
}): JSX.Element => {
  const save = useShareIntent(
    (bytes: string, wait) => saveThumbnail(feed, episodeKey, bytes, wait),
    ASSET_WORDS.saveMayHaveGone
  )
  const { state } = save
  const saved = state.status === "succeeded" ? state.value : null
  const working = isIntentWorking(state)
  return (
    <>
      {(state.status === "failed" || saved === "failed") && (
        <Notice onDismiss={save.reset}>{ASSET_WORDS.saveFailed}</Notice>
      )}
      {save.said}
      <img
        src={`data:image/png;base64,${base64}`}
        alt={ASSET_WORDS.thumbnail.alt}
        className="aspect-video w-full rounded-md"
      />
      {saved !== "unavailable" && (
        <Button
          size="sm"
          className="self-start"
          disabled={working}
          onClick={() => save.start(base64)}
        >
          {ASSET_WORDS.save}
        </Button>
      )}
      <WaitingNotice
        waiting={working ? waiting(ASSET_WORDS.saving, save.letGo) : null}
      />
    </>
  )
}
