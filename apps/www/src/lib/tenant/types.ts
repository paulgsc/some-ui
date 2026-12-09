import type { SessionActivity, TopikLevel } from "@some-ui/activity-catalog"
import type { SessionRecord as WireSessionRecord } from "@some-ui/server-routes"
import type { SceneConfig, SlotId } from "@some-ui/types"
import type { LayoutNode } from "wireframes"

import type { AudioPreferences } from "@/lib/audio-preferences"
import type { NudgePreferences } from "@/lib/study-nudge"

/**
 * Re-exported: profile and activity levels must be the same strings
 * (`rankActivities` compares them), and the catalogue package owns them.
 */
export type { TopikLevel }

export type UserProfile = {
  id: string
  displayName: string
  avatar: string
  targetTopikLevel: TopikLevel
}

export type UserSettings = {
  /**
   * The Android app's voice, as the phone's engine names it
   * (`ko-kr-x-ism-local`). Empty means the phone's default Korean voice.
   */
  deviceVoiceId: string
  /** What this app may play, per channel. */
  audio: AudioPreferences
  /** When this app may interrupt to say a session is waiting. */
  notifications: NudgePreferences
}

/** A session's state, as the server serialises it (its generated type). */
export type SessionStatus = WireSessionRecord["status"]

/**
 * One activity as a stored session holds it. The id is a `string`, not an
 * `ActivityId`: the record outlives the catalogue it was composed from, so a
 * session can name an activity that has since been retired. Narrow it with
 * `findActivity` / `isActivityId` before treating it as a live one.
 */
export type StoredSessionActivity = Omit<SessionActivity, "activityId"> & {
  activityId: string
}

/**
 * A stored session: the server's record (`@some-ui/server-routes`, generated
 * from file_host by `dump-types`), with the fields it keeps opaque given the
 * shapes this client owns. Every other field, its name, type and optionality,
 * is the server's, so a change there reaches here as a type error on the
 * route snapshot's PR (the server's own PR checks server-routes alone).
 * `finalElapsedMs` is how far playback actually got, in ms, set when the
 * session reaches a terminal state.
 */
export type SessionRecord = Omit<
  WireSessionRecord,
  "origin" | "activities" | "scenes" | "layout"
> & {
  /**
   * Who made it: the person (`user`), or home proposing it (`system`, until
   * the person opens or edits it). Home always sends it; a session this
   * device kept before it did has none.
   */
  origin?: WireSessionRecord["origin"]
  /** Friendly source config - lets a draft/scheduled session round-trip back into the composer. */
  activities: Array<StoredSessionActivity>
  /** Finalized, playable scenes - the source of truth once Advanced editing may have touched them. */
  scenes: Array<SceneConfig>
  /**
   * The session's own `Layout(t)`, one tree for its lifetime. Absent means a
   * single leaf filling `V`; only the live editor sets it. Scenes bind leaves
   * (`ui.panels`), never topology.
   */
  layout?: LayoutNode<SlotId>
}
