/**
 * What the Studio machine (`machine.ts`) hears and asks for: the person's
 * intents, the signals the page, the clock and the ports report, the
 * effects the runtime runs, and the `Step` that `step` answers with (`stay`
 * is one with no effects). Nothing here exports a `then`: a module that
 * did would be a thenable, which `import()` would call as a promise.
 */
import type { Look, Voice } from "@some-ui/video-render"
import type {
  Listened,
  Paired,
  RecordingFailure,
  Take,
} from "@some-ui/voice-capture"
import type { VideoForHome } from "@soundbites/lib/project/dna"
import type { LetGo } from "@soundbites/lib/project/let-go"
import type { Project } from "@soundbites/lib/project/model"
import type {
  Carried,
  Change,
  Friction,
  StoredNotice,
  Written,
} from "@soundbites/lib/project/store"

import type { HomeVideos } from "./home-videos"
import type { StudioState } from "./state"
import type { TimeEvent } from "./time-log"
import type { Went } from "./words"

/** What the person does. The runtime stamps each with when (`at`). */
export type StudioIntent =
  | { readonly type: "primerPicked"; readonly file: Blob }
  | {
      readonly type: "versionChosen"
      readonly as: "next" | "new" | "cancel"
    }
  | { readonly type: "recordChosen" }
  | { readonly type: "shapeChosen" }
  | { readonly type: "lookPicked"; readonly look: Look }
  | { readonly type: "voicePicked"; readonly voice: Voice }
  | { readonly type: "shapeNext" }
  | { readonly type: "shapeBack" }
  | { readonly type: "shapeKept" }
  | { readonly type: "finishChosen" }
  | { readonly type: "finishBack" }
  /** Finish's button to the one thing missing: the note's or take's scene. */
  | { readonly type: "finishGo" }
  | { readonly type: "readyMarked" }
  | { readonly type: "linkPasted"; readonly text: string }
  /** Finish: have home make the episode, ready (ST33). */
  | { readonly type: "homeAsked" }
  | { readonly type: "watchChosen" }
  | { readonly type: "historyChosen" }
  /** A show on Start (SHOW SH3), by its name. */
  | { readonly type: "showChosen"; readonly show: string }
  | { readonly type: "timeChosen" }
  /** Back to Start from a quiet link's screen. */
  | { readonly type: "quietBack" }
  | { readonly type: "watchBack" }
  /** The review render and its review.json, picked together. */
  | { readonly type: "reviewPicked"; readonly files: ReadonlyArray<Blob> }
  | { readonly type: "playheadAt"; readonly ms: number }
  | { readonly type: "notedHere"; readonly text: string }
  /** On an episode (SHOW SH4): what the note waiting to be kept is about. */
  | { readonly type: "aboutChosen"; readonly about: "take" | "show" }
  /** Say a note at the moment on screen, instead of typing it. */
  | { readonly type: "speakPressed" }
  | { readonly type: "speakStopped" }
  /**
   * Not now while a said note is finishing (WT1, #3972 row 18): stop
   * waiting on the recognizer and take the words heard so far.
   */
  | { readonly type: "finishLetGo" }
  /** Keep the words heard as a note at the moment it was begun. */
  | { readonly type: "spokenKept" }
  | { readonly type: "spokenAgain" }
  | { readonly type: "spokenDropped" }
  | { readonly type: "changeGood"; readonly note: string }
  /** Whose idea the scene playing is (ST5): as it stands, or not quite. */
  | { readonly type: "ideaRight"; readonly shot: string }
  | { readonly type: "ideaNotQuite"; readonly shot: string }
  | { readonly type: "ideaWho"; readonly who: "you" | "agent" }
  /** Yours: in the scene's chosen take, or in words typed now. */
  | { readonly type: "ideaInTake" }
  | { readonly type: "ideaInWords"; readonly text: string }
  | { readonly type: "ideaBack" }
  | { readonly type: "changeNotYet"; readonly note: string }
  | { readonly type: "recordPressed" }
  | { readonly type: "discardPressed" }
  | { readonly type: "keepNextPressed" }
  | { readonly type: "previousPressed" }
  /** A swipe across Record's scene (the shared pager, GES5). */
  | { readonly type: "sceneSwiped"; readonly to: "next" | "prev" }
  | { readonly type: "playPressed" }
  | { readonly type: "doneForNowPressed" }
  | { readonly type: "wentChosen"; readonly went: Went }
  | { readonly type: "snagTold"; readonly text: string }
  | { readonly type: "notYetPressed" }
  | {
      readonly type: "takesArrived"
      readonly project: string
      readonly takes: ReadonlyArray<string>
    }
  | { readonly type: "projectOpened"; readonly project: string }
  | { readonly type: "retryRead" }
  /**
   * The person closed what Studio said: its notice, a pick's problem, or why
   * the microphone didn't open.
   */
  | {
      readonly type: "noticeDismissed"
      readonly what: "notice" | "problem" | "blocked"
    }
  /** When a take home holds leaves the phone (HF11). */
  | { readonly type: "letGoChosen"; readonly letGo: LetGo }
  /** Drive has `take` too, on the owner's word: it may leave. */
  | {
      readonly type: "driveHasIt"
      readonly project: string
      readonly take: string
    }

/** What the page, the clock and the ports report. */
type StudioSignal =
  | { readonly type: "entered"; readonly at: string }
  /** A pull down to check again (SHOW SH6, the shell's refresh port). */
  | { readonly type: "checkAgain" }
  | { readonly type: "left" }
  | { readonly type: "hidden" }
  | { readonly type: "shown" }
  | { readonly type: "carried"; readonly carried: Carried }
  | { readonly type: "carryFailed" }
  /** The home port says whether this phone is paired (ST34). */
  | { readonly type: "paired"; readonly paired: Paired }
  /** The home link says what the home paired with now holds (#4300). */
  | {
      readonly type: "homeSaid"
      readonly holds: (take: string) => boolean
    }
  | { readonly type: "storeChanged" }
  | { readonly type: "ticked"; readonly now: number; readonly level: number }
  | { readonly type: "micOpened"; readonly at: number }
  | { readonly type: "micFailed"; readonly reason: RecordingFailure }
  | {
      readonly type: "taken"
      readonly take: Take
      readonly at: string
      /** The take's id, the runtime's: unique across runtimes. */
      readonly id: string
    }
  | { readonly type: "takeFailed" }
  | {
      readonly type: "listed"
      readonly seq: number
      readonly projects: ReadonlyArray<Project>
      /** What screens that had gone away couldn't keep. */
      readonly notices: ReadonlyArray<StoredNotice>
      readonly roomBytes: number
      readonly at: string
    }
  | { readonly type: "listFailed"; readonly seq: number }
  | {
      readonly type: "primerRead"
      readonly seq: number
      readonly text: string
      readonly at: string
    }
  | { readonly type: "primerUnreadable"; readonly seq: number }
  | {
      readonly type: "reviewRead"
      readonly seq: number
      readonly text: string
    }
  | { readonly type: "reviewUnreadable"; readonly seq: number }
  | { readonly type: "timeLogRead"; readonly log: ReadonlyArray<TimeEvent> }
  /** What the home link knows of the videos handed to it, now (ST33). */
  | { readonly type: "videosHeard"; readonly videos: HomeVideos }
  | { readonly type: "written"; readonly written: Written }
  | { readonly type: "writeFailed"; readonly reason: "full" | "failed" }
  | { readonly type: "reported" }
  | { readonly type: "reportFailed" }
  | { readonly type: "letGoKept"; readonly letGo: LetGo }
  | { readonly type: "letGoNotKept" }
  | { readonly type: "audioLoaded"; readonly seq: number; readonly audio: Blob }
  | { readonly type: "audioMissing"; readonly seq: number }
  | { readonly type: "audioUnreadable"; readonly seq: number }
  | { readonly type: "playbackEnded"; readonly seq: number }
  | { readonly type: "voiceChecked"; readonly available: boolean }
  | { readonly type: "noteReady"; readonly seq: number }
  | { readonly type: "noteWords"; readonly seq: number; readonly words: string }
  | {
      readonly type: "noteListened"
      readonly seq: number
      readonly result: Listened
    }

export type StudioEvent =
  | (StudioIntent & { readonly at: string })
  | StudioSignal

export type StudioEffect =
  | { readonly type: "openMic" }
  | { readonly type: "finishTake" }
  | { readonly type: "discardTake" }
  | { readonly type: "startClock" }
  | { readonly type: "stopClock" }
  | { readonly type: "carry"; readonly at: string }
  | { readonly type: "read"; readonly seq: number }
  | { readonly type: "readTimeLog" }
  | {
      readonly type: "readFile"
      readonly file: Blob
      readonly seq: number
      /** What the text is read as: a primer (or project file), or a review. */
      readonly as: "primer" | "review"
    }
  | {
      readonly type: "write"
      readonly project: string
      readonly change: Change
      /** The take the change adds, with its audio, kept in the same write. */
      readonly audio?: { readonly take: string; readonly blob: Blob }
    }
  | { readonly type: "remember"; readonly notice: string }
  /** Let go of notices the store kept, now that a screen has shown them. */
  | { readonly type: "forget"; readonly keys: ReadonlyArray<number> }
  | { readonly type: "report"; readonly friction: Friction }
  /** Keep the owner's choice of when a take home holds leaves the phone. */
  | { readonly type: "keepLetGo"; readonly letGo: LetGo; readonly at: string }
  | {
      readonly type: "loadAudio"
      readonly project: string
      readonly take: string
      readonly seq: number
    }
  | {
      readonly type: "startPlayback"
      readonly audio: Blob
      readonly seq: number
    }
  | { readonly type: "stopPlayback" }
  /** Ask whether the phone's recognizer can listen (ST5's spoken notes). */
  | { readonly type: "checkVoice" }
  | { readonly type: "listen"; readonly seq: number }
  | { readonly type: "stopListening" }
  | { readonly type: "cancelListening" }
  /** A pull's read landed (`ok`) or could not be read. */
  | { readonly type: "checked"; readonly ok: boolean }
  /** Hand a video kept for home to make to the home link (ST33). */
  | { readonly type: "handHome"; readonly video: VideoForHome }

export type Step = {
  readonly state: StudioState
  readonly effects: ReadonlyArray<StudioEffect>
}

export const stay = (state: StudioState): Step => ({ state, effects: [] })
