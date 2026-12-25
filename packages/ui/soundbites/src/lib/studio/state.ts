/**
 * What the Studio machine (`machine.ts`) holds: its screens, the one
 * activity under way, the shelf of videos as read, the writes waiting
 * (`operation.ts`), and where a Studio starts (`initialStudioState`).
 * Types and the initial value only; `step` is the machine's.
 */
import type { Idea, Look, Review, Voice } from "@some-ui/video-render"
import type { Paired, RecordingFailure } from "@some-ui/voice-capture"
import type { Primer } from "@soundbites/lib/journal/primer"
import type { LetGoStanding } from "@soundbites/lib/project/let-go"
import type { Note, Project } from "@soundbites/lib/project/model"
import type { Friction } from "@soundbites/lib/project/store"

import type { HomeVideos } from "./home-videos"
import { NO_HOME_VIDEOS } from "./home-videos"
import type { Pending } from "./operation"
import type { TimeEvent } from "./time-log"
import type { Went } from "./words"

/** What a take is for, fixed as it opens. */
export type TakeFor = {
  readonly shot: string
  readonly capMs: number
  readonly project: string
}

export type StudioActivity =
  | { readonly kind: "idle" }
  | { readonly kind: "playing"; readonly take: string; readonly seq: number }
  | ({
      readonly kind: "opening"
      /** Done for now came first. */
      readonly letGo?: true
    } & TakeFor)
  | ({
      readonly kind: "recording"
      readonly startedAt: number
      readonly elapsed: number
      readonly level: number
    } & TakeFor)
  /** Stopped, and being kept: until its write lands or is refused. */
  | ({ readonly kind: "saving" } & TakeFor)

export type StudioScreen =
  | { readonly kind: "start" }
  | { readonly kind: "record"; readonly shot: string }
  /** Shape (ST6): a Look, then a Voice plan, one question each. */
  | {
      readonly kind: "shape"
      readonly step: "look" | "voice"
      readonly look: Look
      readonly voice: Voice
    }
  /** Finish (ST7): ready for YouTube, or the one thing missing. */
  | { readonly kind: "finish" }
  /** A show (SHOW SH3): its format and its episodes on this phone, by show name. */
  | { readonly kind: "show"; readonly show: string }
  /** Start's quiet links (ST4): the video's versions, and time spent. */
  | { readonly kind: "history" }
  | {
      readonly kind: "time"
      /** The time log as read; null until it is. */
      readonly log: ReadonlyArray<TimeEvent> | null
    }
  /** Watch (ST5): a review render, with notes pinned to its moments. */
  | {
      readonly kind: "watch"
      /** The review render picked; null until one is. */
      readonly video: Blob | null
      /** The review.json picked with it, once read. */
      readonly review: Review | null
      /** Where the playhead is, in ms. */
      readonly atMs: number
      /** Claude's changes answered on this screen, by note id. */
      readonly answered: ReadonlyArray<string>
      /** Whether the phone can listen for a spoken note; asked on arrival. */
      readonly listen: "checking" | "available" | "unavailable"
      /** A note being said, until it is kept or let go. */
      readonly speaking: Speaking | null
      /** A scene's idea being put right, until it is kept or left. */
      readonly origin: OriginFix | null
      /**
       * A note on an episode, until the owner says whether it is about the
       * take or the show (SHOW SH4): nothing is kept before then.
       */
      readonly asking: NoteDraft | null
      /** The scene the render opens at once read: Finish's first waiting on whose idea it is. */
      readonly startAt: string | null
    }
  | {
      readonly kind: "done"
      readonly step: "how" | "what" | "saved"
      readonly went: Went | null
      /** The video it asks about. */
      readonly project: string
      readonly shot: string
      /** When its close was asked for: the filing it answers (`filings`). */
      readonly at: string
    }

/** How a sitting went, as the person answered. */
type Answer = Pick<Friction, "at" | "went" | "gotInTheWay">

/** A Done for now's close, and the answer waiting on it to be filed. */
type Filing = {
  readonly project: string
  /** When the close was asked for: it names the close. */
  readonly at: string
  /** The sitting the store closed; null until it does, or if it didn't. */
  readonly sitting: string | null
  /** The scene on screen when Done for now was pressed. */
  readonly shot: string
  /** Whether the close has landed or been refused. */
  readonly settled: boolean
  readonly answer: Answer | null
}

type Shelf =
  | { readonly kind: "reading" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "read"; readonly projects: ReadonlyArray<Project> }

/**
 * A note being said in Watch (ST5): pinned to the moment the playhead was
 * at when it was begun, since the render plays on while it is said, and
 * numbered so a late answer from an earlier one is ignored.
 */
export type Speaking = {
  readonly seq: number
  readonly atMs: number
  /** A note at that moment, or the owner's words for a scene's idea (`OriginFix`). */
  readonly for: "note" | "idea"
  /** Listening (getting ready until `ready`), finishing after Done talking, then heard (LS1). */
  readonly phase: "listening" | "finishing" | "heard"
  readonly ready: boolean
  /** The words so far while listening; what was heard after. */
  readonly words: string
}

/**
 * A scene's idea being put right in Watch (ST5): whose it is, then, for
 * the owner's, where their words are. Pinned to the scene and offset the
 * playhead was at when it began, as a spoken note is.
 */
export type OriginFix = {
  readonly shot: string
  readonly offsetMs: number
  readonly step: "who" | "words"
  /** The idea Not quite was said of. */
  readonly asked: Idea
  /** The owner's words of a correction not kept, back for another try. */
  readonly draft?: string
}

export type WatchScreen = Extract<StudioScreen, { kind: "watch" }>

/** A note of the owner's, as written in Watch, before it is kept. */
export type NoteDraft = Omit<Note, "status" | "reason" | "about">

export type StudioState = {
  readonly page: "new" | "here" | "left"
  readonly visible: boolean
  readonly shelf: Shelf
  /**
   * The video on screen, by id; the one worked on last until one is opened,
   * and null while the one asked for isn't here (OPN1).
   */
  readonly current: string | null
  /** The one asked for isn't here (OPN1): none opens until one is picked. */
  readonly notFound: boolean
  /** The scene a link asked to record, until the first read opens it (#3402). */
  readonly asked: string | null
  readonly screen: StudioScreen
  readonly activity: StudioActivity
  /** Why the microphone last refused, until the next try. */
  readonly blocked: RecordingFailure | null
  readonly notice: string
  /** What is wrong with the primer file last picked, until the next pick. */
  readonly primerProblem: string | null
  /** A primer read while a video is open: a new version of it, or a new one? */
  readonly choosing: { readonly primer: Primer; readonly at: string } | null
  readonly queue: ReadonlyArray<Pending>
  readonly inFlight: Pending | null
  /** Another screen wrote while one of ours was pending: read once ours land. */
  readonly stale: boolean
  /** Whether the Journal tab's episode is carried (or couldn't be): writes wait on it. */
  readonly ready: boolean
  /** Notices from the store already shown, by key, so none is said twice. */
  readonly said: ReadonlyArray<number>
  /** The bytes of audio the phone may still keep, as last read; null unread. */
  readonly roomBytes: number | null
  /**
   * The owner's choice of when a take home holds leaves the phone, as kept
   * (`lib/project/let-go.ts`); null until they make it, `unread` while what
   * is kept can't be read.
   */
  readonly letGo: LetGoStanding
  /**
   * Whether this phone is paired with home, as the home port last said
   * (ST34): a take not on home yet is going home only on a paired phone, and
   * kept on this phone on one known not to be; `unknown` until the port
   * says, when a take's place says nothing of home (PO1, #3157).
   */
  readonly paired: Paired
  /**
   * Whether the home paired with now holds a take, as the home link last
   * said (HP1, #4300): one only an earlier home held isn't on home here, and
   * offers no "Drive has it".
   */
  readonly homeHas: (take: string) => boolean
  /**
   * A Done for now's close waiting on the take under way, and every write asked
   * for after it, in order, so none runs ahead of that close.
   */
  readonly held: ReadonlyArray<Pending>
  /** Whether the Done screen's sitting is saved yet. */
  readonly closed: "saving" | "saved" | "failed" | null
  /** Each Done for now's close not yet settled, or whose answer waits. */
  readonly filings: ReadonlyArray<Filing>
  /**
   * A pull waiting on a read of the phone's videos (SH6), or null. `from` is
   * the first read that may answer it: one asked once Studio's own writes
   * had all landed, so a read already out when the pull came, while a write
   * was still in flight, never does. Null until that read is asked. Whichever
   * read from `from` on is the newest when it lands answers it.
   */
  readonly checking: { readonly from: number | null } | null
  /** What the home link knows of the videos handed to home (ST33). */
  readonly videos: HomeVideos
  readonly readSeq: number
  readonly pickSeq: number
  readonly playSeq: number
  readonly listenSeq: number
}

/** What a link asks Studio to open on: a video, and a scene of it to record, by id. */
export type StudioOpening = {
  readonly video: string
  readonly scene?: string | undefined
}

/**
 * `open`: what to open on once the phone's videos are read; one that isn't
 * there is said (OPN1), and none opens in its place;
 * `letGo`: the owner's choice as kept on the phone.
 */
export function initialStudioState(
  open: StudioOpening | null = null,
  letGo: LetGoStanding = null
): StudioState {
  return {
    page: "new",
    visible: true,
    shelf: { kind: "reading" },
    notFound: false,
    current: open?.video ?? null,
    asked: open?.scene ?? null,
    screen: { kind: "start" },
    activity: { kind: "idle" },
    blocked: null,
    notice: "",
    primerProblem: null,
    choosing: null,
    queue: [],
    inFlight: null,
    stale: false,
    ready: false,
    said: [],
    roomBytes: null,
    letGo,
    paired: "unknown",
    // Until the port says (`takesHome`), what a take's own mark says stands.
    homeHas: (): boolean => true,
    held: [],
    closed: null,
    filings: [],
    checking: null,
    videos: NO_HOME_VIDEOS,
    readSeq: 0,
    pickSeq: 0,
    playSeq: 0,
    listenSeq: 0,
  }
}
