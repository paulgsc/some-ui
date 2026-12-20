/**
 * Share to YouTube on a feed episode's page (ST38): hands the episode's video
 * on the phone to Android's share sheet, one share at a time, and says the
 * wait with a way out (WT1, C2459): "Not now" lets the share go, and once
 * the sheet had opened, the page says the video may have gone. In a file of
 * its own, so its notice exempts no other control from `check:waits`.
 */
import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { waiting } from "@some-ui/intent-kit"
import { Button, WaitingNotice } from "@some-ui/shared"
import type { Cut } from "@some-ui/video-render"

import type { FeedVideos } from "@/lib/call-videos"
import { VIDEOS_WORDS } from "@/lib/call-videos"

export const ShareToYouTube = ({
  episodeKey,
  cut,
  videos,
}: {
  episodeKey: string
  /** The cut shown, or none named. */
  cut: Cut | null
  videos: FeedVideos
}): JSX.Element | null => {
  const { sharing, shareWithdrawn } = useSyncExternalStore(
    videos.subscribe,
    videos.getSnapshot
  )
  // No share sheet in this build: withdrawn, and the page says why (F1).
  if (shareWithdrawn) return null
  return (
    <>
      <Button
        size="sm"
        disabled={sharing !== null}
        onClick={() => void videos.share(episodeKey, cut)}
      >
        {VIDEOS_WORDS.share}
      </Button>
      {/* Any share under way grays the button, here or another
          episode's, so the wait is said wherever the button is gray. */}
      <WaitingNotice
        waiting={
          sharing === null
            ? null
            : waiting(
                sharing.behind
                  ? VIDEOS_WORDS.sharingBehind
                  : VIDEOS_WORDS.sharing,
                () => {
                  videos.letGoShare(sharing.key)
                }
              )
        }
      />
    </>
  )
}
