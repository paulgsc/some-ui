import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { STUDIO_INDEX_WORDS } from "@/lib/studio-index"
import { StudioPage } from "@/components/studio/layout"
import { VideoNotesScreen } from "@/components/studio/video-notes"

/** The notes and the player are the phone's alone (`build.paths.ts`). */
const Screen =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? VideoNotesScreen : null

/**
 * Notes on a file (C1671, #4125): a video or an audio file loaded from the
 * phone, watched or listened to and talked over, its notes downloaded as
 * one zip. Reached from Feedback, the family it is a case of.
 */
const VideoNotes = (): JSX.Element => (
  <StudioPage
    heading={STUDIO_INDEX_WORDS.videoNotes.heading}
    intro={STUDIO_INDEX_WORDS.videoNotes.intro}
    back="feedback"
  >
    {Screen !== null && <Screen />}
  </StudioPage>
)

export const Route = createFileRoute("/_dashboard/_apk/journal/video-notes")({
  component: VideoNotes,
})
