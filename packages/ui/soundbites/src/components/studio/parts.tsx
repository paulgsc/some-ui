/**
 * What two or more Studio screens share: the words, the slots the app hands
 * in (share, copy, New idea, Your ideas), the dispatch every screen forwards
 * taps to, and the share slot with "they reached Drive" told to the machine.
 */
import type { ReactNode } from "react"
import type { Project } from "@soundbites/lib/project/model"
import type { StudioIntent } from "@soundbites/lib/studio/events"
import type { StudioPorts } from "@soundbites/lib/studio/runtime"
import { STUDIO_WORDS } from "@soundbites/lib/studio/words"

export const WORDS = STUDIO_WORDS

export type StudioShare = (props: {
  project: Project
  /** The person says the takes that went out arrived where they sent them. */
  onArrived: (takes: ReadonlyArray<string>) => void
}) => ReactNode

/** A button that copies `text`, where this build can (the clipboard); `what` names it. */
export type StudioCopy = (props: { text: string; what: string }) => ReactNode

export type StudioProps = {
  /** The phone's ports unless a test says otherwise. Read once, on mount. */
  ports?: Partial<StudioPorts>
  /** Sending the project to Claude, where this build can (the share sheet). */
  share?: StudioShare
  /** Copying an episode's upload copy, where this build can (SH5). */
  copy?: StudioCopy
  /**
   * The way to New idea (ST18), as the app links it: the one big button
   * while there is no video, a quiet link beside the sittings once there is.
   */
  newIdea?: { big: ReactNode; quiet: ReactNode }
  /**
   * The way to Your ideas (ST19), as the app links it: the loop's second
   * step while there is no video, a quiet link beside New idea once there is.
   */
  ideas?: { step: ReactNode; quiet: ReactNode }
  /**
   * The video to open on, by id (one an idea became, from Your ideas); one
   * not on the phone is said, and the phone's videos listed (OPN1).
   * Without it, the one touched last. Read once, on mount.
   */
  initialProject?: string | undefined
  /**
   * The scene of `initialProject` to record, by id, as a take's way back to
   * what it was said for asks (#3402); one gone from the video is said, on
   * the video's Start. Read once, on mount.
   */
  initialScene?: string | undefined
}

export type Dispatch = (intent: StudioIntent) => void

/** The share slot for `project`, with "they reached Drive" told to the machine. */
export function shareFor(
  share: StudioShare,
  project: Project,
  dispatch: Dispatch
): ReactNode {
  return share({
    project,
    onArrived: (takes) =>
      dispatch({ type: "takesArrived", project: project.id, takes }),
  })
}
