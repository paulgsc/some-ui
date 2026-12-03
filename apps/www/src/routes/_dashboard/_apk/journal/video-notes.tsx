import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { VIDEO_NOTES_WORDS } from "@/lib/episode-feedback/video-notes/words"
import { StudioPage } from "@/components/studio/layout"
import { VideoNotesScreen } from "@/components/studio/video-notes"

/** The notes and the player are the phone's alone (`build.paths.ts`). */
const Screen =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? VideoNotesScreen : null

/**
 * Notes on a video file (C1671): a video loaded from the phone, watched and
 * talked over, its notes downloaded as one zip. Reached from Feedback, the
 * family it is a case of.
 */
const VideoNotes = (): JSX.Element => (
  <StudioPage
    heading={VIDEO_NOTES_WORDS.title}
    intro={VIDEO_NOTES_WORDS.intro}
    back="feedback"
  >
    {Screen !== null && <Screen />}
  </StudioPage>
)

export const Route = createFileRoute("/_dashboard/_apk/journal/video-notes")({
  component: VideoNotes,
})
