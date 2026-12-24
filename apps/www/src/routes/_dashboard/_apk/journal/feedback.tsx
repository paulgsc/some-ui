import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { KIND_WORDS, STUDIO_INDEX_WORDS } from "@/lib/studio-index"
import { CardRoute } from "@/components/card-route"
import { FeedbackNotes } from "@/components/studio/episode-feedback"
import { StudioPage, TileBody } from "@/components/studio/layout"

const WORDS = STUDIO_INDEX_WORDS.feedback

/** The owner's notes, in the phone's build alone (`build.paths.ts`). */
const Notes =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? FeedbackNotes : null

/**
 * Studio's Feedback (SFEED1, #2731; SFEED6, #2745): every note left on an
 * episode, the newest first, with where each goes; and the way to notes on
 * a video or audio loaded on the phone.
 */
const Feedback = (): JSX.Element => (
  <StudioPage
    heading={KIND_WORDS.feedback.name}
    intro={WORDS.intro}
    back="index"
  >
    {Notes !== null && (
      <CardRoute to="/journal/video-notes">
        <TileBody
          title={STUDIO_INDEX_WORDS.videoNotes.open}
          line={STUDIO_INDEX_WORDS.videoNotes.openLine}
        />
      </CardRoute>
    )}
    {Notes !== null && <Notes none={WORDS.none} />}
  </StudioPage>
)

export const Route = createFileRoute("/_dashboard/_apk/journal/feedback")({
  component: Feedback,
})
