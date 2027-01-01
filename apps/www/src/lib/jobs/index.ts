/**
 * The phone's Jobs wing (`./runtime`): one runtime per page load, its
 * record in this device's storage, its voice notes on a shelf of their own,
 * its files and notes to home by the home link (`lib/home-link/jobs`,
 * `lib/home-link/voice-copy`). Phone-only (`build.paths.ts`).
 */
import { dayOf } from "@some-ui/core-utils"
import {
  SOUNDBITE_BITS_PER_SECOND,
  SOUNDBITE_TAKE_MAX_BYTES,
} from "@some-ui/soundbites/contract"
import {
  micRecorder,
  onPageVisibility,
  savingShelf,
} from "@some-ui/voice-capture"

import { MOBILE_APP } from "@/lib/build-profile"
import { homeTakesSoon } from "@/lib/home-link/home-takes"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { MESSAGE_EPOCH } from "./board-message"
import { nativeNotice } from "./notice-native"
import type { JobsRuntime } from "./runtime"
import { createJobsRuntime, JOB_VOICE_NOTES } from "./runtime"

/**
 * Room for the voice notes not yet let go: a minute each, up to forty. A
 * note leaves once home holds it (LG1).
 */
export const JOB_VOICE_MAX_BYTES = JOB_VOICE_NOTES * SOUNDBITE_TAKE_MAX_BYTES

const shelf = savingShelf({
  dbName: "some-ui.job-voice",
  maxBytes: JOB_VOICE_MAX_BYTES,
})

/** The voice notes' audio, by note id, for the home link's voice lane. */
export const jobVoiceAudio = shelf.shelf

/** The contract epoch from which home keeps a share's `untouched` (paulgsc/server#1792). */
const UNTOUCHED_EPOCH = 54

let jobs: JobsRuntime | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneJobs(): JobsRuntime {
  if (jobs === null) {
    jobs = createJobsRuntime({
      storage: browserLocalStorage,
      audio: shelf.shelf(),
      saving: shelf.saving,
      isFresh: shelf.isFresh,
      startRecording: micRecorder({
        bitsPerSecond: SOUNDBITE_BITS_PER_SECOND,
      }),
      now: () => new Date(),
      onVisibility: onPageVisibility,
      dayOf,
      newId: () => crypto.randomUUID(),
      homeTakesUntouched: () => homeTakesSoon(UNTOUCHED_EPOCH),
      homeTakesMessages: () => homeTakesSoon(MESSAGE_EPOCH),
      ...(MOBILE_APP ? { notice: nativeNotice } : {}),
    })
    jobs.sweep()
  }
  return jobs
}

export type { JobsSnapshot } from "./runtime"
