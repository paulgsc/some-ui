/**
 * The Studio screens as one state machine: Start, Record and Done for now
 * (STUDIO ST4) over a project (`lib/project/model.ts`). `step(state, event)`
 * returns the next state and the effects to run, and does nothing else;
 * `runtime.ts` runs the effects against the store, the microphone, `Audio`
 * and the picked file, and the component renders a state and turns taps into
 * events (docs/monorepo-boundaries.md, "Inside a React package").
 *
 * This file is the machine's transition table: `step`, whose switch is
 * exhaustive over `StudioEvent` (`assertNever`), and the transitions its
 * arms share. What it runs over lives beside it, one job each: the state
 * (`state.ts`), the events and effects (`events.ts`), the write operation
 * and the change it makes (`operation.ts`), the write queue (`queue.ts`),
 * what a write says (`write-notice.ts`), and reads of a state
 * (`selectors.ts`).
 *
 * Rules that hold by structure:
 *
 * - **A write is an operation, never a copy.** A change is a `Pending`
 *   operation naming its project, queued in order; its turn hands the store a
 *   pure `Change`, which the store applies to the project as it holds it, in
 *   the transaction that writes (`ProjectStore.update`). The screen's copy is
 *   only a view: it takes the store's answer to each write, and a change
 *   notice from another screen while one of ours is pending is kept (`stale`)
 *   and read once ours are done, never dropped.
 * - **Only a full phone refuses a take**, and the take's audio goes in the
 *   same write as the take, so nothing is half kept. The room left is read
 *   with the projects, and a take that couldn't fit is not started.
 * - **Writes don't wait on reads.** Once the Journal tab's episode is
 *   carried (or couldn't be), queued writes go on whether or not a read of
 *   the store succeeds, and on after the screen has gone; a read that fails
 *   once the screen shows the store leaves it showing, with a notice.
 * - **What wasn't kept is said, even to a screen that has gone.** A refusal
 *   after the screen left is kept in the store (`remember`), and a notice
 *   the store keeps is let go only once a read carrying it is shown
 *   (`forget`), so a failed or overtaken read loses none.
 * - **How a sitting went is filed against the sitting the store closed**, as
 *   its close returns it, never against the screen's copy. The answer waits
 *   in `filings`, not on the Done screen, so leaving that screen or the page
 *   loses none: it is filed when the close lands, or said lost if it fails.
 * - **Every video held can be reached.** Start lists
 *   the others and opens any of them, so each one's takes can be shared and
 *   let go. An old Journal episode Studio can't move is no video: its notice
 *   says the room it takes, each time Studio opens.
 * - **A video asked for that isn't here is never swapped for another**
 *   (OPN1). When a read lands without the one asked for (`?project=`) or on
 *   screen, none opens (`notFound`): Start says so and lists the phone's
 *   videos, until one is opened. Record is never a tap from another video.
 *   A take or a spoken note under way on one that went ends with its screen,
 *   as on leaving.
 * - **What lands never takes the Stop away** (STP1). Claim: when a new video,
 *   a next version or a picked video's file lands, Start comes up, or another
 *   video opens, only with nothing under way; a new video then waits on
 *   Start's list. A version without the scene on Record shows the one the
 *   video resumes at: a take goes on there with its Stop, for the scene it
 *   began on, and a playback ends. Family: what lands (a new video, a next
 *   version with the scene or without it, written here or read, a video's
 *   file) × what is under way
 *   (nothing, a take opening, recording or being kept, a playback, a spoken
 *   note). Proof: "STP1" in `__tests__/studio.test.ts`.
 * - **A link to a scene opens it once** (#3402): the first read opens Record
 *   there, as Record on Start does; a scene gone from the video, or an
 *   episode's, is said on the video's Start.
 * - **One activity at a time.** Playing, opening the microphone, recording
 *   and keeping a take are arms of one union.
 * - **A scene runs its take and a breath.** Keeping a take writes, in the
 *   same write, a revision fitting its scene to it (`project/script.ts`).
 * - **Done for now keeps the take under way first.** The sitting closes
 *   after the take is kept or has failed, so its log counts it, and it
 *   records the scene on screen: the next sitting opens there. A microphone
 *   still opening is let go when it opens (`letGo`).
 * - **Whose idea a scene is, one scene at a time** (ST5). Watch asks it of
 *   the scene playing, after any change of Claude's there (`ideaAsking`);
 *   the answer is one write (`Pending` `idea`): the owner's words it cites,
 *   a version carrying it where it differs, and the mark
 *   (`project/origin.ts`). It keeps nothing once another screen has changed
 *   the idea it answered, and the scene is asked again; one not kept asks
 *   again too, with any words of the owner's back where they were typed.
 * - **A take home holds leaves as the owner chose** (HF11, LG1). The
 *   choice is kept on the phone (`letGo`, `keepLetGo`) and is in force only
 *   once kept; with none made, home's word is enough (#4276), which the
 *   home link acts on (`letGoHeldTakes`). Choosing "once home has
 *   them" lets go every take home holds (`leave`); "until Drive has it too"
 *   drops any such let-go not yet begun, and only the owner's "Drive has it"
 *   on a take (`driveHasIt`) then lets that one go.
 * - **A video handed to home is kept first** (ST33). Finish's offer
 *   writes the mark (`Pending` `queue`), its DNA made once in that write
 *   (`queueMark`), and only once that write lands is the DNA the mark keeps
 *   handed to the home link (`handHome`): a mark not kept hands nothing over.
 * - **Nothing records while the page is off screen.** A take recording when
 *   the page is hidden or left is finished and kept; a microphone that opens
 *   then, or once the Record screen is gone, is let go.
 */
import { assertNever, isRecord, jsonOf, youtubeLink } from "@some-ui/core-utils"
import type { Idea } from "@some-ui/video-render"
import { EPISODE_SCHEMA, readReview } from "@some-ui/video-render"
import type { TakePhase } from "@some-ui/voice-capture"
// oxlint-disable-next-line one-owner/no-local-microphone -- Studio runs its own take until its machine embeds the take kit (#2442)
import {
  discardTake,
  finishTake,
  openTake,
  stepTake,
} from "@some-ui/voice-capture"
import { isIdeaReply } from "@soundbites/lib/idea/reply"
import { readPrimer } from "@soundbites/lib/journal/primer"
import {
  SOUNDBITE_BITS_PER_SECOND,
  SOUNDBITE_MIN_MS,
} from "@soundbites/lib/policy"
import { queueMark, videoForHome } from "@soundbites/lib/project/dna"
import { isProjectFile, readProjectFile } from "@soundbites/lib/project/file"
import { finishOf, queuedOf } from "@soundbites/lib/project/finish"
import type { LetGo } from "@soundbites/lib/project/let-go"
import { waitingTakes } from "@soundbites/lib/project/let-go"
import { mergeIn } from "@soundbites/lib/project/merge"
import type { Project } from "@soundbites/lib/project/model"
import {
  canHear,
  latest,
  step as stepProject,
} from "@soundbites/lib/project/model"
import {
  capFor,
  chosenTake,
  currentOf,
  projectIdFor,
  resumeAt,
} from "@soundbites/lib/project/script"
import type { Written } from "@soundbites/lib/project/store"

import type { Step, StudioEffect, StudioEvent } from "./events"
import { stay } from "./events"
import { finishHome } from "./home-videos"
import type { IdeaAnswer, OwnWords, Pending } from "./operation"
import { answers, enqueue, pump, read, writesSettled } from "./queue"
import {
  ideasAnswering,
  isSettled,
  projectOf,
  projectsOf,
  stillHearing,
  underWay,
  waiting,
} from "./selectors"
import type {
  NoteDraft,
  OriginFix,
  Speaking,
  StudioActivity,
  StudioScreen,
  StudioState,
  TakeFor,
  WatchScreen,
} from "./state"
import { originView, sceneBeside } from "./view"
import { askedAt, changesIn, ideaAsking, isReviewOf, shotAt } from "./watch"
import type { Went } from "./words"
import { STUDIO_WORDS } from "./words"
import {
  keptHere,
  landedNotice,
  lostBy,
  refusedNotice,
  unchangedNotice,
} from "./write-notice"

const WORDS = STUDIO_WORDS

/**
 * A spoken note in Watch (ST5), as ST18's questions are said: one listening
 * at a time, numbered, and the words heard shown back before they are kept.
 * A phone that can't listen, or stops being able to, takes typed notes.
 */
function speak(
  state: StudioState,
  screen: WatchScreen,
  event: Extract<
    StudioEvent,
    {
      type:
        | "voiceChecked"
        | "speakPressed"
        | "speakStopped"
        | "finishLetGo"
        | "noteReady"
        | "noteWords"
        | "noteListened"
        | "spokenAgain"
        | "spokenDropped"
    }
  >
): Step {
  const { speaking } = screen
  const withScreen = (
    next: Partial<WatchScreen>,
    notice = state.notice
  ): StudioState => ({
    ...state,
    notice,
    screen: { ...screen, ...next },
  })
  const listen = (atMs: number, purpose: Speaking["for"]): Step => {
    const seq = state.listenSeq + 1
    return {
      state: {
        ...withScreen(
          {
            speaking: {
              seq,
              atMs,
              for: purpose,
              phase: "listening",
              ready: false,
              words: "",
            },
          },
          ""
        ),
        listenSeq: seq,
      },
      effects: [{ type: "listen", seq }],
    }
  }
  switch (event.type) {
    case "voiceChecked": {
      return stay(
        withScreen({ listen: event.available ? "available" : "unavailable" })
      )
    }
    case "speakPressed": {
      if (
        screen.listen !== "available" ||
        speaking !== null ||
        screen.review === null
      )
        return stay(state)
      // Putting a scene's idea right, the words said are where it came from.
      if (screen.origin !== null)
        return screen.origin.step === "words"
          ? listen(screen.atMs, "idea")
          : stay(state)
      return shotAt(screen.review, screen.atMs) === null
        ? stay(state)
        : listen(screen.atMs, "note")
    }
    case "speakStopped": {
      return speaking?.phase === "listening"
        ? {
            state: withScreen({
              speaking: { ...speaking, phase: "finishing" },
            }),
            effects: [{ type: "stopListening" }],
          }
        : stay(state)
    }
    case "finishLetGo": {
      // The words so far are what the stop's own bound would answer with;
      // taking them now ends the wait, and nothing is kept until confirmed.
      if (speaking?.phase !== "finishing") return stay(state)
      const words = speaking.words.trim()
      return {
        state:
          words === ""
            ? withScreen({ speaking: null }, WORDS.watch.finishLetGo)
            : withScreen({ speaking: { ...speaking, phase: "heard", words } }),
        effects: [{ type: "cancelListening" }],
      }
    }
    case "noteReady": {
      return speaking?.seq === event.seq && speaking.phase === "listening"
        ? stay(withScreen({ speaking: { ...speaking, ready: true } }))
        : stay(state)
    }
    case "noteWords": {
      return speaking?.seq === event.seq && stillHearing(speaking)
        ? stay(withScreen({ speaking: { ...speaking, words: event.words } }))
        : stay(state)
    }
    case "noteListened": {
      if (speaking?.seq !== event.seq || !stillHearing(speaking))
        return stay(state)
      const { result } = event
      switch (result.kind) {
        case "heard": {
          // A recognizer that answers nothing after partial words: those
          // are the words, as the idea machine takes them.
          const words = result.words.trim() || speaking.words.trim()
          return words === ""
            ? stay(withScreen({ speaking: null }, WORDS.watch.heardNothing))
            : stay(
                withScreen({ speaking: { ...speaking, phase: "heard", words } })
              )
        }
        case "unavailable": {
          return stay(
            withScreen(
              { speaking: null, listen: "unavailable" },
              WORDS.watch.typeInstead
            )
          )
        }
        case "notStarted": {
          return stay(withScreen({ speaking: null }, WORDS.watch.notStarted))
        }
        // Only home's hearing ends the last three (`lib/idea/hearing`), which
        // Watch's spoken notes don't use: said as any listening that failed.
        case "failed":
        case "kept":
        case "notKept":
        case "refused": {
          return stay(withScreen({ speaking: null }, WORDS.watch.notHeard))
        }
        default: {
          return assertNever(result)
        }
      }
    }
    case "spokenAgain": {
      return speaking?.phase === "heard"
        ? listen(speaking.atMs, speaking.for)
        : stay(state)
    }
    case "spokenDropped": {
      if (speaking === null) return stay(state)
      return {
        state: withScreen({ speaking: null }),
        effects: stillHearing(speaking) ? [{ type: "cancelListening" }] : [],
      }
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * The owner's word on scene `shot`'s idea, as it was asked (`asked`),
 * queued: any correction under way is done, and the scene isn't asked
 * again while it is on its way (`ideasAnswering`).
 */
function ideaSaid(
  state: StudioState,
  screen: WatchScreen,
  project: Project,
  shot: string,
  asked: Idea,
  answer: IdeaAnswer,
  at: string
): Step {
  return enqueue(
    { ...state, notice: "", screen: { ...screen, origin: null } },
    { kind: "idea", project: project.id, shot, asked, answer, at }
  )
}

/** `pending`'s answer, by what the owner said the scene is instead. */
const instead = (idea: Idea, words?: OwnWords): IdeaAnswer => ({
  kind: "instead",
  idea,
  ...(words === undefined ? {} : { words }),
})

/**
 * After an answer about a scene's idea that kept nothing: the owner's words
 * of a correction back where they were typed, if Watch is free to take
 * them, so they can keep them again. Without words the scene is simply
 * asked again, as nothing is on its way about it.
 */
function ideaUnkept(state: StudioState, pending: Pending): StudioState {
  const { screen } = state
  if (
    pending.kind !== "idea" ||
    pending.answer.kind !== "instead" ||
    pending.answer.words === undefined ||
    screen.kind !== "watch" ||
    screen.origin !== null ||
    screen.speaking !== null ||
    state.current !== pending.project
  )
    return state
  const project = projectOf(state)
  const view = project === null ? null : originView(project, pending.shot)
  if (view === null) return state
  const { offsetMs, text } = pending.answer.words
  return {
    ...state,
    screen: {
      ...screen,
      origin: {
        shot: pending.shot,
        offsetMs,
        step: "words",
        asked: view.idea,
        draft: text,
      },
    },
  }
}

/** Yours, in words the owner typed or said now: kept as their note, and cited. */
function yoursInWords(
  state: StudioState,
  fix: OriginFix,
  project: Project,
  text: string,
  at: string
): Step {
  const { screen } = state
  const words = text.trim()
  if (screen.kind !== "watch" || words === "") return stay(state)
  const id = noteIdAt(at)
  return ideaSaid(
    state,
    screen,
    project,
    fix.shot,
    fix.asked,
    instead(
      { origin: "you", from: { kind: "note", id } },
      { id, offsetMs: fix.offsetMs, text: words }
    ),
    at
  )
}

/** Watch, opened on `project`'s review render, at scene `startAt` once it is read. */
function watchOpened(
  state: StudioState,
  project: Project,
  startAt: string | null,
  at: string
): Step {
  const opened = enqueue(
    {
      ...state,
      screen: {
        kind: "watch",
        video: null,
        review: null,
        atMs: 0,
        answered: [],
        listen: "checking",
        speaking: null,
        origin: null,
        asking: null,
        startAt,
      },
      notice: "",
      choosing: null,
    },
    { kind: "open", project: project.id, at }
  )
  return { ...opened, effects: [...opened.effects, { type: "checkVoice" }] }
}

/** A note's id from when it was made: letters, digits and dashes. */
function noteIdAt(at: string): string {
  return `n-${at.replace(/[^0-9A-Za-z]/g, "")}`
}

/** A project file picked: Claude's version of a video kept here, merged (ST8). */
function pickedProject(state: StudioState, text: string): Step {
  const read = readProjectFile(text)
  if (!read.ok) return stay({ ...state, primerProblem: WORDS.merge.unreadable })
  const file = read.value
  const kept = projectsOf(state).find((each) => each.id === file.id)
  if (kept === undefined)
    return stay({ ...state, primerProblem: WORDS.merge.notHere })
  const merged = mergeIn(kept, file)
  if (merged.kind === "kept")
    return stay({
      ...state,
      primerProblem: null,
      notice: WORDS.merge.kept(keptHere(kept, merged.clashes)),
    })
  if (merged.kind !== "merged")
    return stay({
      ...state,
      primerProblem: null,
      notice: WORDS.merge[merged.kind],
    })
  return enqueue(
    {
      ...state,
      // What began while the file was read keeps its video (STP1).
      current: underWay(state) ? state.current : kept.id,
      primerProblem: null,
      choosing: null,
    },
    { kind: "merge", project: kept.id, file }
  )
}

/**
 * The owner's choice, now kept, in force: "once home has them" lets go
 * every take home holds, video by video; "until Drive has it too" drops
 * each such let-go not yet begun (one under way lands as it was asked).
 */
function chosen(state: StudioState, letGo: LetGo): Step {
  const said = { ...state, letGo, notice: WORDS.letGo.chosen[letGo] }
  if (letGo === "drive") {
    const keep = (pending: Pending): boolean => pending.kind !== "leave"
    return stay({
      ...said,
      queue: said.queue.filter(keep),
      held: said.held.filter(keep),
    })
  }
  return projectsOf(said)
    .filter((project) => waitingTakes(project).length > 0)
    .reduce<Step>(
      (at, project) =>
        then(at, (next) =>
          enqueue(next, { kind: "leave", project: project.id })
        ),
      stay(said)
    )
}

/**
 * `state` saying `notice`. With the screen gone, `lost` (what wasn't kept,
 * if anything) is kept by the store for the next Start to say.
 */
function told(state: StudioState, notice: string, lost: string | null): Step {
  return {
    state: { ...state, notice },
    effects:
      lost !== null && state.page === "left"
        ? [{ type: "remember", notice: lost }]
        : [],
  }
}

/**
 * Files each waiting answer once the sitting the store closed for it is
 * known, whatever screen is up; for a close that closed none, says the
 * answer wasn't kept (and keeps saying so for the next Start, with the screen
 * gone). Lets go of a settled filing no answer waits on once its Done screen
 * is gone.
 */
function fileAnswers(state: StudioState): Step {
  const effects: Array<StudioEffect> = state.filings.flatMap((filing) =>
    filing.answer !== null && filing.sitting !== null
      ? [
          {
            type: "report" as const,
            friction: {
              project: filing.project,
              sitting: filing.sitting,
              shot: filing.shot,
              ...filing.answer,
            },
          },
        ]
      : []
  )
  const lost = state.filings.some(
    (filing) =>
      filing.answer !== null && filing.sitting === null && filing.settled
  )
  const left = state.filings.filter((filing) => {
    if (filing.answer !== null)
      return filing.sitting === null && !filing.settled
    const asked = state.screen.kind === "done" && state.screen.at === filing.at
    return !filing.settled || asked
  })
  const filed = { ...state, filings: left }
  if (!lost) return { state: filed, effects }
  const said = told(filed, WORDS.done.answerNotKept, WORDS.done.answerNotKept)
  return { state: said.state, effects: [...effects, ...said.effects] }
}

/**
 * A close landed, closing `sitting`, or closed none (null): its filing learns
 * which, the Done screen asking about it says so, and with that screen gone
 * a close that closed none is said wherever the person is.
 */
function closeSettled(
  state: StudioState,
  pending: Pending,
  sitting: string | null
): Step {
  if (pending.kind !== "close") return stay(state)
  const asked = state.screen.kind === "done" && state.screen.at === pending.at
  const next: StudioState = {
    ...state,
    filings: state.filings.map((filing) =>
      filing.project === pending.project && filing.at === pending.at
        ? { ...filing, sitting, settled: true }
        : filing
    ),
    closed: asked ? (sitting === null ? "failed" : "saved") : state.closed,
    notice: sitting === null && !asked ? WORDS.done.notSaved : state.notice,
  }
  return fileAnswers(next)
}

/** The sitting a landed close closed, as the store returned it. */
function closedSitting(pending: Pending, written: Written): string | null {
  if (pending.kind !== "close" || !written.changed) return null
  return (
    written.project?.sittings.find(
      (each) => each.closedAt === pending.at && each.shot === pending.shot
    )?.id ?? null
  )
}

/**
 * A kept mark's DNA handed to the home link, once its write has landed
 * (ST33); nothing for any other write, or one that kept nothing.
 */
function handHome(
  state: StudioState,
  pending: Pending,
  written: Written
): Step {
  if (pending.kind !== "queue" || !written.changed || written.project === null)
    return stay(state)
  const mark = queuedOf(written.project, pending.rev)
  return mark === null
    ? stay(state)
    : {
        state,
        effects: [
          { type: "handHome", video: videoForHome(written.project, mark) },
        ],
      }
}

/**
 * `first`, then `then` from its state, effects in order. Keep it private:
 * a module that exports `then` is a thenable, and `import()` of it waits on
 * this function instead of resolving.
 */
function then(first: Step, next: (state: StudioState) => Step): Step {
  const second = next(first.state)
  return {
    state: second.state,
    effects: [...first.effects, ...second.effects],
  }
}

/** The recording came to nothing; the screen gone, the next Start says so (VC6). */
function recordingLost(state: StudioState): Step {
  const { notKept } = WORDS.notice
  return then(
    told({ ...state, activity: { kind: "idle" } }, notKept, notKept),
    pump
  )
}

/** A note of the owner's from Watch: kept now, or held as `asking` on an episode. */
function noted(state: StudioState, project: Project, note: NoteDraft): Step {
  const { screen } = state
  if (screen.kind !== "watch") return stay(state)
  if (project.episode !== undefined)
    return stay({ ...state, notice: "", screen: { ...screen, asking: note } })
  return enqueue(
    { ...state, notice: "" },
    { kind: "note", project: project.id, note }
  )
}

/** Whether `raw` says it is an episode file, whole or not. */
function saysEpisode(raw: unknown): boolean {
  return isRecord(raw) && isRecord(raw["episode"])
    ? raw["episode"]["schema"] === EPISODE_SCHEMA
    : false
}

/** The screen once the project changed under it: its scene, if still there. */
function placed(screen: StudioScreen, project: Project | null): StudioScreen {
  if (screen.kind !== "record") return screen
  if (project === null) return { kind: "start" }
  const there = latest(project).cutList.shots.some(
    (shot) => shot.id === screen.shot
  )
  return there ? screen : { kind: "record", shot: resumeAt(project) }
}

/** `state` holding `projects`, on `current` if it is among them. */
function withProjects(
  state: StudioState,
  projects: ReadonlyArray<Project>,
  current: string | null
): StudioState {
  const shown = projects.find((each) => each.id === current) ?? null
  return {
    ...state,
    shelf: { kind: "read", projects },
    current: shown?.id ?? null,
    notFound: state.notFound && shown === null,
    screen: placed(state.screen, shown),
  }
}

/** `projects` with `project` in place of its kept copy, or added. */
function replaced(
  projects: ReadonlyArray<Project>,
  project: Project
): ReadonlyArray<Project> {
  return projects.some((each) => each.id === project.id)
    ? projects.map((each) => (each.id === project.id ? project : each))
    : [...projects, project]
}

function finishRecording(state: StudioState): Step {
  if (state.activity.kind !== "recording") return stay(state)
  const next = finishTake(state.activity)
  return next.kind === "taking"
    ? taking(state, takeFor(state.activity), next.phase, next.effects)
    : stay(state)
}

function takeFor(activity: TakeFor): TakeFor {
  return {
    shot: activity.shot,
    capMs: activity.capMs,
    project: activity.project,
  }
}

function taking(
  state: StudioState,
  take: TakeFor,
  phase: TakePhase,
  effects: Step["effects"]
): Step {
  const shown: StudioActivity =
    phase.kind === "finishing"
      ? { kind: "saving", ...take }
      : phase.kind === "opening"
        ? { kind: "opening", ...take }
        : { ...phase, ...take }
  return { state: { ...state, activity: shown }, effects }
}

const FINISHING: TakePhase = { kind: "finishing" }

function limitsOf(take: TakeFor): { minMs: number; maxMs: number } {
  return { minMs: SOUNDBITE_MIN_MS, maxMs: take.capMs }
}

function stopPlay(state: StudioState, notice?: string): Step {
  return {
    state: {
      ...state,
      activity: { kind: "idle" },
      notice: notice ?? state.notice,
    },
    effects: [{ type: "stopPlayback" }],
  }
}

/**
 * `state`, whose video changed under `screen`: a version without the scene on
 * Record shows another, whose row has no Stop for what the old one played, so
 * that ends (STP1).
 */
function endedUnseen(state: StudioState, screen: StudioScreen): Step {
  return state.activity.kind === "playing" &&
    screen.kind === "record" &&
    state.screen.kind === "record" &&
    state.screen.shot !== screen.shot
    ? stopPlay(state)
    : stay(state)
}

/**
 * `state`, moved to Start from `screen` since its video went: Start has no
 * Stop, so what played or listened there ends, as when the page is left. A
 * microphone still opening is let go at once.
 */
function endedWith(state: StudioState, screen: StudioScreen): Step {
  const speaking = screen.kind === "watch" ? screen.speaking : null
  const ended: Step =
    state.activity.kind === "playing"
      ? stopPlay(state)
      : state.activity.kind === "opening"
        ? {
            state: { ...state, activity: { kind: "idle" } },
            effects: [{ type: "discardTake" }],
          }
        : finishRecording(state)
  return {
    state: ended.state,
    effects: [
      ...(speaking !== null && stillHearing(speaking)
        ? [{ type: "cancelListening" } as const]
        : []),
      ...ended.effects,
    ],
  }
}

function isCurrentPlay(state: StudioState, seq: number): boolean {
  return state.activity.kind === "playing" && state.activity.seq === seq
}

/** `then` from `state` once any playback is stopped; nothing while taking. */
function settledOnly(
  state: StudioState,
  then: (settled: StudioState) => Step
): Step {
  if (!isSettled(state.activity)) return stay(state)
  if (state.activity.kind !== "playing") return then(state)
  const stopped = stopPlay(state)
  const next = then(stopped.state)
  return { state: next.state, effects: [...stopped.effects, ...next.effects] }
}

/** Record, opened on scene `shot` of `project`: its sitting opens too. */
function recordOn(
  state: StudioState,
  project: Project,
  shot: string,
  at: string
): Step {
  return enqueue(
    {
      ...state,
      screen: { kind: "record", shot },
      primerProblem: null,
      choosing: null,
    },
    { kind: "open", project: project.id, at }
  )
}

/**
 * The scene a link asked for (`asked`), opened to record now that `video`,
 * the one it named, is read (null: it isn't here, which is said already).
 * A screen that has gone opens nothing.
 */
function openAsked(
  state: StudioState,
  video: Project | null,
  at: string
): Step {
  const { asked } = state
  if (asked === null) return stay(state)
  const answered: StudioState = { ...state, asked: null }
  if (video === null || state.page !== "here") return stay(answered)
  const said = (line: string): Step =>
    stay({
      ...answered,
      notice: [line, state.notice].filter(Boolean).join(" "),
    })
  // An episode is never voiced here (FEED6 #2649).
  if (video.episode !== undefined) return said(WORDS.notice.sceneSaid)
  return latest(video).cutList.shots.some((shot) => shot.id === asked)
    ? recordOn(answered, video, asked, at)
    : said(WORDS.notice.sceneGone)
}

/** Moves the Record screen to another scene, if there is one. */
function moveTo(state: StudioState, shot: string | null): Step {
  if (shot === null || state.screen.kind !== "record") return stay(state)
  return settledOnly(state, (settled) =>
    stay({
      ...settled,
      screen: { kind: "record", shot },
      notice: "",
      blocked: null,
    })
  )
}

function doneForNow(state: StudioState, at: string): Step {
  const project = projectOf(state)
  if (state.screen.kind !== "record" || project === null) return stay(state)
  const screen: StudioScreen = {
    kind: "done",
    step: "how",
    went: null,
    project: project.id,
    shot: state.screen.shot,
    at,
  }
  const base: StudioState = {
    ...state,
    screen,
    closed: "saving",
    filings: [
      ...state.filings,
      {
        project: project.id,
        at,
        sitting: null,
        shot: state.screen.shot,
        settled: false,
        answer: null,
      },
    ],
    held: [
      ...state.held,
      { kind: "close", project: project.id, at, shot: state.screen.shot },
    ],
  }
  if (state.activity.kind === "recording") {
    const finished = finishRecording(base)
    const next = pump(finished.state)
    return {
      state: next.state,
      effects: [...finished.effects, ...next.effects],
    }
  }
  if (state.activity.kind === "opening") {
    return pump({ ...base, activity: { ...state.activity, letGo: true } })
  }
  if (state.activity.kind === "playing") {
    const stopped = stopPlay(base)
    const next = pump(stopped.state)
    return {
      state: next.state,
      effects: [...stopped.effects, ...next.effects],
    }
  }
  return pump(base)
}

function report(
  state: StudioState,
  went: Went,
  text: string | null,
  at: string
): Step {
  const { screen } = state
  if (screen.kind !== "done") return stay(state)
  return fileAnswers({
    ...state,
    screen: { ...screen, step: "saved", went },
    filings: state.filings.map((filing) =>
      filing.at === screen.at && filing.project === screen.project
        ? { ...filing, answer: { at, went, gotInTheWay: text } }
        : filing
    ),
  })
}

export function step(state: StudioState, event: StudioEvent): Step {
  const { activity, screen } = state
  const project = projectOf(state)

  switch (event.type) {
    case "entered": {
      if (state.page !== "new") return stay({ ...state, page: "here" })
      return {
        state: { ...state, page: "here" },
        effects: [{ type: "carry", at: event.at }],
      }
    }

    case "carried": {
      const { carried } = event
      return read({
        ...state,
        ready: true,
        notice:
          carried.kind === "carried"
            ? WORDS.notice.carried(
                latest(carried.project).cutList.title,
                carried.cleared,
                carried.gone
              )
            : carried.kind === "stays"
              ? WORDS.notice.carryStays(carried.bytes)
              : carried.kind === "unread"
                ? WORDS.notice.carryUnread
                : carried.cleared > 0
                  ? WORDS.notice.cleared(carried.cleared)
                  : state.notice,
      })
    }

    case "storeChanged": {
      // Ours re-read as they land; this is a write from elsewhere.
      if (state.page !== "here" || state.shelf.kind !== "read")
        return stay(state)
      // Ours first: the notice waits for them, and is never dropped.
      if (
        state.inFlight !== null ||
        state.queue.length > 0 ||
        state.held.length > 0
      )
        return stay({ ...state, stale: true })
      return read(state)
    }

    case "carryFailed": {
      // Writes go on: the episode stays in the Journal tab's stores.
      return read({
        ...state,
        ready: true,
        notice: WORDS.notice.carryFailed,
      })
    }

    case "left": {
      const gone = { ...state, page: "left" as const }
      if (activity.kind === "recording") return finishRecording(gone)
      if (activity.kind === "playing") return stopPlay(gone)
      // A note being said has no screen left to show it back on.
      if (screen.kind === "watch" && screen.speaking !== null)
        return {
          state: { ...gone, screen: { ...screen, speaking: null } },
          effects: stillHearing(screen.speaking)
            ? [{ type: "cancelListening" }]
            : [],
        }
      return stay(gone)
    }

    case "hidden": {
      // VC4: a take whose audio is still being read never starts on return.
      const hidden = { ...state, visible: false }
      if (state.activity.kind === "playing") return stopPlay(hidden)
      return finishRecording(hidden)
    }

    case "shown": {
      return stay({ ...state, visible: true })
    }

    case "checkAgain": {
      const waiting = { ...state, checking: { from: null } }
      // Ours first, as for a write from elsewhere: the read after them
      // answers the pull, and one already out does not.
      if (!writesSettled(state)) return stay({ ...waiting, stale: true })
      // A read is out already, with nothing of ours before it: it answers.
      if (state.shelf.kind === "reading")
        return stay({ ...state, checking: { from: state.readSeq } })
      return read(
        state.shelf.kind === "unreadable"
          ? { ...waiting, shelf: { kind: "reading" } }
          : waiting
      )
    }

    case "retryRead": {
      return read({ ...state, shelf: { kind: "reading" } })
    }

    case "noticeDismissed": {
      switch (event.what) {
        case "notice": {
          return stay({ ...state, notice: "" })
        }
        case "problem": {
          return stay({ ...state, primerProblem: null })
        }
        case "blocked": {
          return stay({ ...state, blocked: null })
        }
        default: {
          return assertNever(event.what)
        }
      }
    }

    case "listed": {
      if (event.seq !== state.readSeq) return stay(state)
      const kept = event.projects.some((each) => each.id === state.current)
      // Only a screen on view shows the store's notices, and so lets them go.
      const onView = state.page === "here"
      const fresh = onView
        ? event.notices.filter((each) => !state.said.includes(each.key))
        : []
      const keys = onView ? event.notices.map((each) => each.key) : []
      // The one asked for, or on screen, isn't here: none opens in its place.
      const missing = state.current !== null && !kept
      const current = kept
        ? state.current
        : missing || state.notFound
          ? null
          : (currentOf(event.projects)?.id ?? null)
      const shown = withProjects(
        {
          ...state,
          notFound: missing || state.notFound,
          screen: missing ? { kind: "start" } : screen,
          roomBytes: event.roomBytes,
          said: [...state.said, ...fresh.map((each) => each.key)],
          notice: [...fresh.map((each) => each.text), state.notice]
            .filter(Boolean)
            .join(" "),
        },
        event.projects,
        current
      )
      const answered = answers(state, event.seq)
      const ended = missing
        ? endedWith(shown, screen)
        : endedUnseen(shown, screen)
      // Shown, so the store may let them go.
      return then(
        then(
          {
            state: answered ? { ...ended.state, checking: null } : ended.state,
            effects: [
              ...ended.effects,
              ...(keys.length === 0 ? [] : [{ type: "forget" as const, keys }]),
              ...(answered ? [{ type: "checked" as const, ok: true }] : []),
            ],
          },
          (now) => openAsked(now, kept ? projectOf(now) : null, event.at)
        ),
        pump
      )
    }

    case "listFailed": {
      if (event.seq !== state.readSeq) return stay(state)
      const answered: Step["effects"] = answers(state, event.seq)
        ? [{ type: "checked", ok: false }]
        : []
      const unasked = answered.length > 0 ? { ...state, checking: null } : state
      // Once the store is on screen, a failed read leaves it there: Record
      // and its Stop stay, and the writes queued go on regardless.
      if (state.shelf.kind === "read")
        return {
          state: { ...unasked, notice: WORDS.notice.behind },
          effects: answered,
        }
      return {
        state: { ...unasked, shelf: { kind: "unreadable" } },
        effects: answered,
      }
    }

    case "primerPicked": {
      if (!isSettled(activity) || screen.kind !== "start") return stay(state)
      const seq = state.pickSeq + 1
      return {
        state: { ...state, pickSeq: seq, primerProblem: null, choosing: null },
        effects: [{ type: "readFile", file: event.file, seq, as: "primer" }],
      }
    }

    case "primerUnreadable": {
      if (event.seq !== state.pickSeq) return stay(state)
      return stay({ ...state, primerProblem: WORDS.notice.unreadableFile })
    }

    case "primerRead": {
      if (event.seq !== state.pickSeq) return stay(state)
      if (isProjectFile(event.text)) return pickedProject(state, event.text)
      if (isIdeaReply(event.text))
        return stay({ ...state, primerProblem: WORDS.start.ideaReply })
      const raw = jsonOf(event.text)
      const reading = readPrimer(event.text)
      // An episode is said by home now, never by you (FEED6 #2649): its file
      // is no video of your own either.
      if (saysEpisode(raw))
        return stay({ ...state, primerProblem: WORDS.start.episodeSaid })
      // What is wrong names cuts and fields: for the session that wrote the
      // file (`PrimerReading`), never the screen (SW1).
      if (!reading.ok)
        return stay({ ...state, primerProblem: WORDS.start.sentProblem })
      // Scenes naming an idea cite its answers as the owner's, which only the
      // shelf, holding the idea, can check (ST19).
      if (reading.primer.idea !== undefined)
        return stay({ ...state, primerProblem: WORDS.start.ideaReply })
      // A primer is never a next version of an episode: its scenes are the format's.
      if (project === null || project.episode !== undefined)
        return enqueue(state, {
          kind: "create",
          project: projectIdFor(reading.primer.title, event.at),
          primer: reading.primer,
          at: event.at,
        })
      return stay({
        ...state,
        choosing: { primer: reading.primer, at: event.at },
      })
    }

    case "versionChosen": {
      const { choosing } = state
      if (choosing === null) return stay(state)
      const cleared = { ...state, choosing: null }
      if (event.as === "cancel" || (event.as === "next" && project === null))
        return stay(cleared)
      // An episode that landed while this was asked takes no primer's version.
      if (
        event.as === "next" &&
        project !== null &&
        project.episode === undefined
      )
        return enqueue(cleared, {
          kind: "revise",
          project: project.id,
          primer: choosing.primer,
          at: choosing.at,
        })
      return enqueue(cleared, {
        kind: "create",
        project: projectIdFor(choosing.primer.title, choosing.at),
        primer: choosing.primer,
        at: choosing.at,
      })
    }

    case "recordChosen": {
      // An episode is never voiced here (FEED6 #2649).
      if (
        project === null ||
        project.episode !== undefined ||
        screen.kind !== "start"
      )
        return stay(state)
      return recordOn(
        { ...state, notice: "" },
        project,
        resumeAt(project),
        event.at
      )
    }

    case "shapeChosen": {
      // No Shape for an episode (`model.ts`, SH3).
      if (
        project === null ||
        project.episode !== undefined ||
        screen.kind !== "start" ||
        !isSettled(activity)
      )
        return stay(state)
      const { look, voice } = latest(project).cutList
      return enqueue(
        {
          ...state,
          screen: { kind: "shape", step: "look", look, voice },
          notice: "",
          choosing: null,
        },
        { kind: "open", project: project.id, at: event.at }
      )
    }

    case "lookPicked": {
      return screen.kind === "shape" && screen.step === "look"
        ? stay({ ...state, screen: { ...screen, look: event.look } })
        : stay(state)
    }

    case "voicePicked": {
      return screen.kind === "shape" && screen.step === "voice"
        ? stay({ ...state, screen: { ...screen, voice: event.voice } })
        : stay(state)
    }

    case "shapeNext": {
      return screen.kind === "shape" && screen.step === "look"
        ? stay({ ...state, screen: { ...screen, step: "voice" } })
        : stay(state)
    }

    case "shapeBack": {
      if (screen.kind !== "shape") return stay(state)
      return stay({
        ...state,
        screen:
          screen.step === "voice"
            ? { ...screen, step: "look" }
            : { kind: "start" },
      })
    }

    case "shapeKept": {
      if (
        screen.kind !== "shape" ||
        screen.step !== "voice" ||
        project === null
      )
        return stay(state)
      return enqueue(
        {
          ...state,
          screen: { kind: "start" },
          notice: WORDS.shape.kept(screen.look, screen.voice),
        },
        {
          kind: "shape",
          project: project.id,
          look: screen.look,
          voice: screen.voice,
          at: event.at,
        }
      )
    }

    case "historyChosen":
    case "timeChosen": {
      if (project === null || screen.kind !== "start" || !isSettled(activity))
        return stay(state)
      const chosen = {
        ...state,
        notice: "",
        choosing: null,
        screen:
          event.type === "historyChosen"
            ? ({ kind: "history" } as const)
            : ({ kind: "time", log: null } as const),
      }
      return event.type === "historyChosen"
        ? stay(chosen)
        : { state: chosen, effects: [{ type: "readTimeLog" }] }
    }

    case "timeLogRead": {
      return screen.kind === "time"
        ? stay({ ...state, screen: { kind: "time", log: event.log } })
        : stay(state)
    }

    case "videosHeard": {
      return state.videos === event.videos
        ? stay(state)
        : stay({ ...state, videos: event.videos })
    }

    case "showChosen": {
      if (
        screen.kind !== "start" ||
        !isSettled(activity) ||
        !projectsOf(state).some((each) => each.episode?.show === event.show)
      )
        return stay(state)
      return stay({
        ...state,
        screen: { kind: "show", show: event.show },
        notice: "",
        choosing: null,
      })
    }

    case "quietBack": {
      return screen.kind === "history" ||
        screen.kind === "time" ||
        screen.kind === "show"
        ? stay({ ...state, screen: { kind: "start" } })
        : stay(state)
    }

    case "watchChosen": {
      if (project === null || screen.kind !== "start" || !isSettled(activity))
        return stay(state)
      return watchOpened(state, project, null, event.at)
    }

    case "watchBack": {
      // A note waiting for its answer is answered first, never dropped (SH4).
      if (screen.kind !== "watch" || screen.asking !== null) return stay(state)
      return {
        state: { ...state, screen: { kind: "start" }, notice: "" },
        effects: stillHearing(screen.speaking)
          ? [{ type: "cancelListening" }]
          : [],
      }
    }

    case "homeSaid": {
      return stay({ ...state, homeHas: event.holds })
    }

    case "paired": {
      return state.paired === event.paired
        ? stay(state)
        : stay({ ...state, paired: event.paired })
    }
    case "voiceChecked":
    case "speakPressed":
    case "speakStopped":
    case "finishLetGo":
    case "noteReady":
    case "noteWords":
    case "noteListened":
    case "spokenAgain":
    case "spokenDropped": {
      return screen.kind === "watch" ? speak(state, screen, event) : stay(state)
    }

    case "spokenKept": {
      const speaking = screen.kind === "watch" ? screen.speaking : null
      if (
        screen.kind !== "watch" ||
        speaking?.phase !== "heard" ||
        screen.review === null ||
        screen.asking !== null ||
        project === null
      )
        return stay(state)
      const cleared = { ...state, screen: { ...screen, speaking: null } }
      if (speaking.for === "idea")
        return screen.origin?.step === "words"
          ? yoursInWords(
              cleared,
              screen.origin,
              project,
              speaking.words,
              event.at
            )
          : stay(cleared)
      const here = shotAt(screen.review, speaking.atMs)
      if (here === null) return stay(cleared)
      return noted(cleared, project, {
        id: noteIdAt(event.at),
        rev: screen.review.rev,
        shot: here.shot,
        offsetMs: here.offsetMs,
        author: "owner",
        text: speaking.words,
      })
    }

    case "reviewPicked": {
      if (screen.kind !== "watch") return stay(state)
      const video = event.files.find((file) => file.type.startsWith("video/"))
      const review = event.files.find((file) => file !== video)
      if (video === undefined || review === undefined)
        return stay({ ...state, notice: WORDS.watch.pickBoth })
      const seq = state.pickSeq + 1
      return {
        state: {
          ...state,
          pickSeq: seq,
          notice: "",
          screen: {
            ...screen,
            video,
            review: null,
            atMs: 0,
            answered: [],
            origin: null,
          },
        },
        effects: [{ type: "readFile", file: review, seq, as: "review" }],
      }
    }

    case "reviewRead": {
      if (event.seq !== state.pickSeq || screen.kind !== "watch")
        return stay(state)
      const read = readReview(event.text)
      if (!read.ok)
        return stay({
          ...state,
          notice: WORDS.watch.unreadable,
          screen: { ...screen, video: null },
        })
      if (project === null || !isReviewOf(project, read.value))
        return stay({
          ...state,
          notice: WORDS.watch.notThisVideo,
          screen: { ...screen, video: null },
        })
      // Opened from Finish: at the scene first waiting on whose idea it is.
      const from = read.value.shotTimes.find(
        (each) => each.id === screen.startAt
      )
      return stay({
        ...state,
        screen: {
          ...screen,
          review: read.value,
          atMs: from === undefined ? screen.atMs : from.startMs,
        },
      })
    }

    case "reviewUnreadable": {
      if (event.seq !== state.pickSeq || screen.kind !== "watch")
        return stay(state)
      return stay({
        ...state,
        notice: WORDS.watch.unreadable,
        screen: { ...screen, video: null },
      })
    }

    case "playheadAt": {
      return screen.kind === "watch" && screen.atMs !== event.ms
        ? stay({ ...state, screen: { ...screen, atMs: event.ms } })
        : stay(state)
    }

    case "notedHere": {
      if (screen.kind !== "watch" || screen.review === null || project === null)
        return stay(state)
      const text = event.text.trim()
      const here = shotAt(screen.review, screen.atMs)
      if (text === "" || here === null || screen.asking !== null)
        return stay(state)
      return noted(state, project, {
        id: noteIdAt(event.at),
        rev: screen.review.rev,
        shot: here.shot,
        offsetMs: here.offsetMs,
        author: "owner",
        text,
      })
    }

    case "aboutChosen": {
      if (screen.kind !== "watch" || screen.asking === null || project === null)
        return stay(state)
      return enqueue(
        { ...state, notice: "", screen: { ...screen, asking: null } },
        {
          kind: "note",
          project: project.id,
          note: { ...screen.asking, about: event.about },
        }
      )
    }

    case "changeGood":
    case "changeNotYet": {
      if (screen.kind !== "watch" || screen.review === null || project === null)
        return stay(state)
      const asked = askedAt(
        changesIn(project, screen.review),
        screen.atMs,
        screen.answered
      )
      if (asked?.note.id !== event.note) return stay(state)
      const answered = {
        ...state,
        screen: { ...screen, answered: [...screen.answered, asked.note.id] },
      }
      if (event.type === "changeGood")
        return enqueue(answered, {
          kind: "good",
          project: project.id,
          note: asked.note.id,
        })
      return enqueue(answered, {
        kind: "note",
        project: project.id,
        note: {
          id: noteIdAt(event.at),
          rev: screen.review.rev,
          shot: asked.shot,
          offsetMs: asked.offsetMs,
          author: "owner",
          text: WORDS.watch.notYetText(asked.note.text),
        },
      })
    }

    case "ideaRight":
    case "ideaNotQuite": {
      if (screen.kind !== "watch" || screen.review === null || project === null)
        return stay(state)
      const asked = ideaAsking(
        project,
        screen,
        ideasAnswering(state, project.id)
      )
      const view = asked === null ? null : originView(project, asked)
      const here = shotAt(screen.review, screen.atMs)
      if (view?.shot !== event.shot || here === null) return stay(state)
      if (event.type === "ideaRight")
        return ideaSaid(
          state,
          screen,
          project,
          view.shot,
          view.idea,
          { kind: "right" },
          event.at
        )
      // Claude's already: putting it right can only make it yours.
      const first = view.idea.origin === "agent" ? "words" : "who"
      return stay({
        ...state,
        notice: "",
        screen: {
          ...screen,
          origin: {
            shot: view.shot,
            offsetMs: here.offsetMs,
            step: first,
            asked: view.idea,
          },
        },
      })
    }

    case "ideaWho": {
      if (screen.kind !== "watch" || screen.origin?.step !== "who")
        return stay(state)
      if (project === null) return stay(state)
      if (event.who === "you")
        return stay({
          ...state,
          screen: { ...screen, origin: { ...screen.origin, step: "words" } },
        })
      return ideaSaid(
        state,
        screen,
        project,
        screen.origin.shot,
        screen.origin.asked,
        instead({ origin: "agent" }),
        event.at
      )
    }

    case "ideaInTake": {
      if (screen.kind !== "watch" || screen.origin?.step !== "words")
        return stay(state)
      if (project === null || screen.speaking !== null) return stay(state)
      const take = originView(project, screen.origin.shot)?.take ?? null
      if (take === null) return stay(state)
      return ideaSaid(
        state,
        screen,
        project,
        screen.origin.shot,
        screen.origin.asked,
        instead({ origin: "you", from: { kind: "take", id: take } }),
        event.at
      )
    }

    case "ideaInWords": {
      if (screen.kind !== "watch" || screen.origin?.step !== "words")
        return stay(state)
      if (project === null || screen.speaking !== null) return stay(state)
      return yoursInWords(state, screen.origin, project, event.text, event.at)
    }

    case "ideaBack": {
      if (screen.kind !== "watch" || screen.origin === null) return stay(state)
      return {
        state: {
          ...state,
          screen: { ...screen, origin: null, speaking: null },
        },
        effects: stillHearing(screen.speaking)
          ? [{ type: "cancelListening" }]
          : [],
      }
    }

    case "finishChosen": {
      if (project === null || screen.kind !== "start" || !isSettled(activity))
        return stay(state)
      return enqueue(
        { ...state, screen: { kind: "finish" }, notice: "", choosing: null },
        { kind: "open", project: project.id, at: event.at }
      )
    }

    case "finishBack": {
      return screen.kind === "finish"
        ? stay({ ...state, screen: { kind: "start" } })
        : stay(state)
    }

    case "finishGo": {
      if (screen.kind !== "finish" || project === null) return stay(state)
      const finish = finishOf(project)
      if (finish.kind === "idea")
        return watchOpened(state, project, finish.shot, event.at)
      if (finish.kind !== "note" && finish.kind !== "take") return stay(state)
      const wanted = finish.kind === "note" ? finish.note.shot : finish.shot
      // An episode's note opens on Watch: it is never voiced here (FEED6).
      if (project.episode !== undefined)
        return watchOpened(state, project, wanted, event.at)
      // A note on a scene a later revision dropped opens where work resumes.
      const there = latest(project).cutList.shots.some(
        (each) => each.id === wanted
      )
      return recordOn(
        { ...state, notice: "" },
        project,
        there ? wanted : resumeAt(project),
        event.at
      )
    }

    case "readyMarked": {
      if (screen.kind !== "finish" || project === null) return stay(state)
      const finish = finishOf(project)
      if (finish.kind !== "unmarked") return stay(state)
      return enqueue(
        { ...state, notice: "" },
        { kind: "ready", project: project.id, rev: finish.rev, at: event.at }
      )
    }

    case "linkPasted": {
      if (screen.kind !== "finish" || project === null) return stay(state)
      const finish = finishOf(project)
      if (finish.kind !== "ready") return stay(state)
      const url = youtubeLink(event.text)
      if (url === null) return stay({ ...state, notice: WORDS.finish.notALink })
      return enqueue(
        { ...state, notice: "" },
        {
          kind: "release",
          project: project.id,
          rev: finish.rev,
          url,
          at: event.at,
        }
      )
    }

    case "homeAsked": {
      // Only the offer Finish shows asks (`finishHome`).
      if (
        screen.kind !== "finish" ||
        project === null ||
        finishHome(project, state.videos)?.kind !== "offer"
      )
        return stay(state)
      const made = queueMark(project, event.at)
      if ("refused" in made)
        return stay({ ...state, notice: WORDS.finish.toHome[made.refused] })
      const asked = stepProject(
        { project, taking: null, closing: null },
        { type: "queued", ...made.mark }
      )
      if (asked.refused !== null) return stay(state)
      return enqueue(
        { ...state, notice: "" },
        { kind: "queue", project: project.id, rev: made.mark.rev, at: event.at }
      )
    }

    case "recordPressed": {
      if (activity.kind === "recording") return finishRecording(state)
      // The take button stays tappable while the microphone opens (D1): a
      // tap then lets the take go before it starts, and says so.
      if (activity.kind === "opening") {
        const idle = pump({
          ...state,
          activity: { kind: "idle" },
          notice: WORDS.notice.early,
        })
        return {
          state: idle.state,
          effects: [{ type: "discardTake" }, ...idle.effects],
        }
      }
      if (!isSettled(activity) || project === null || screen.kind !== "record")
        return stay(state)
      const roomMs =
        state.roomBytes === null
          ? Number.POSITIVE_INFINITY
          : Math.floor((state.roomBytes * 8_000) / SOUNDBITE_BITS_PER_SECOND)
      const capMs = Math.min(capFor(project, screen.shot), roomMs)
      if (capMs < SOUNDBITE_MIN_MS)
        return stay({
          ...state,
          notice:
            roomMs < SOUNDBITE_MIN_MS
              ? WORDS.notice.noRoom(state.letGo, waiting(state))
              : WORDS.notice.spent,
        })
      const opened = openTake()
      return {
        state: {
          ...state,
          activity: {
            kind: "opening",
            shot: screen.shot,
            capMs,
            project: project.id,
          },
          blocked: null,
          notice: "",
        },
        effects: [
          ...(activity.kind === "playing"
            ? [{ type: "stopPlayback" } as const]
            : []),
          ...opened.effects,
        ],
      }
    }

    case "discardPressed": {
      if (activity.kind !== "recording") return stay(state)
      const idle = pump({
        ...state,
        activity: { kind: "idle" },
        notice: WORDS.notice.thrownAway,
      })
      return {
        state: idle.state,
        effects: [...discardTake(activity).effects, ...idle.effects],
      }
    }

    case "ticked": {
      if (activity.kind !== "recording") return stay(state)
      const next = stepTake(activity, event, limitsOf(activity))
      return next.kind === "taking"
        ? taking(state, takeFor(activity), next.phase, next.effects)
        : stay(state)
    }

    case "micOpened": {
      if (activity.kind !== "opening") return stay(state)
      const quietly =
        activity.letGo === true ||
        state.page === "left" ||
        screen.kind !== "record"
      if (quietly || !state.visible) {
        const idle = pump({
          ...state,
          activity: { kind: "idle" },
          notice: quietly ? state.notice : WORDS.notice.notStarted,
        })
        return {
          state: idle.state,
          effects: [{ type: "discardTake" }, ...idle.effects],
        }
      }
      const next = stepTake({ kind: "opening" }, event, limitsOf(activity))
      return next.kind === "taking"
        ? taking(state, takeFor(activity), next.phase, next.effects)
        : stay(state)
    }

    case "micFailed": {
      if (activity.kind !== "opening") return stay(state)
      const next = stepTake({ kind: "opening" }, event, limitsOf(activity))
      if (next.kind !== "blocked") return stay(state)
      return pump({
        ...state,
        activity: { kind: "idle" },
        blocked: next.reason,
      })
    }

    case "taken": {
      if (activity.kind !== "saving") return stay(state)
      const next = stepTake(FINISHING, event, limitsOf(activity))
      if (next.kind === "short")
        return pump({
          ...state,
          activity: { kind: "idle" },
          notice: WORDS.notice.tooShort,
        })
      if (next.kind === "failed") return recordingLost(state)
      if (next.kind !== "kept") return stay(state)
      return enqueue(state, {
        kind: "keep",
        project: activity.project,
        take: {
          id: event.id,
          shot: activity.shot,
          recordedAt: event.at,
          // The clock stops a take at its cap a tick late at worst.
          durationMs: Math.max(
            1,
            Math.round(Math.min(next.take.durationMs, activity.capMs))
          ),
          mimeType: next.take.mimeType,
        },
        audio: next.take.blob,
      })
    }

    case "takeFailed": {
      return activity.kind === "saving" ? recordingLost(state) : stay(state)
    }

    case "written": {
      const pending = state.inFlight
      if (pending === null) return stay(state)
      const { written } = event
      const projects =
        written.project === null
          ? projectsOf(state)
          : replaced(projectsOf(state), written.project)
      // What is under way stays on its own screen and video, its Stop with it
      // (STP1): the video that landed waits on Start's list.
      const moves = written.changed && !underWay(state)
      const opened =
        pending.kind === "create" && moves ? pending.project : state.current
      const landed = withProjects(
        {
          ...state,
          inFlight: null,
          activity: pending.kind === "keep" ? { kind: "idle" } : activity,
          screen:
            (pending.kind === "create" || pending.kind === "revise") && moves
              ? { kind: "start" }
              : screen,
        },
        projects,
        opened
      )
      const notice = written.changed
        ? landedNotice(state, pending, written)
        : unchangedNotice(state, pending, written)
      return then(
        then(
          then(
            told(
              written.changed ? landed : ideaUnkept(landed, pending),
              notice,
              // A sitting already open is no loss.
              written.changed || pending.kind === "open"
                ? null
                : lostBy(pending, notice)
            ),
            (now) =>
              then(endedUnseen(now, screen), (ended) =>
                closeSettled(ended, pending, closedSitting(pending, written))
              )
          ),
          (now) => handHome(now, pending, written)
        ),
        pump
      )
    }

    case "writeFailed": {
      const pending = state.inFlight
      if (pending === null) return stay(state)
      // Nothing of it was kept; the store is as it was, and the queue goes on.
      const notice = refusedNotice(state, pending, event.reason)
      return then(
        then(
          told(
            ideaUnkept(
              {
                ...state,
                inFlight: null,
                activity: pending.kind === "keep" ? { kind: "idle" } : activity,
              },
              pending
            ),
            notice,
            lostBy(pending, notice)
          ),
          (now) => closeSettled(now, pending, null)
        ),
        pump
      )
    }

    case "keepNextPressed": {
      if (project === null || screen.kind !== "record") return stay(state)
      const next = sceneBeside(project, screen.shot, 1)
      return next === null ? doneForNow(state, event.at) : moveTo(state, next)
    }

    case "previousPressed": {
      if (project === null || screen.kind !== "record") return stay(state)
      return moveTo(state, sceneBeside(project, screen.shot, -1))
    }

    case "sceneSwiped": {
      // A swipe turns the scene as a visible control does: back as
      // Previous, on as Keep and next, which shows only once the scene has
      // its take. It never ends the sitting, and like both it waits while a
      // take is under way (`moveTo`).
      if (project === null || screen.kind !== "record") return stay(state)
      if (event.to === "prev") {
        return moveTo(state, sceneBeside(project, screen.shot, -1))
      }
      if (chosenTake(project, screen.shot) === null) return stay(state)
      return moveTo(state, sceneBeside(project, screen.shot, 1))
    }

    case "doneForNowPressed": {
      return doneForNow(state, event.at)
    }

    case "wentChosen": {
      if (screen.kind !== "done" || screen.step !== "how") return stay(state)
      if (event.went !== "smooth")
        return stay({
          ...state,
          screen: { ...screen, step: "what", went: event.went },
        })
      return report(state, "smooth", null, event.at)
    }

    case "snagTold": {
      if (screen.kind !== "done" || screen.step !== "what") return stay(state)
      const text = event.text.trim()
      return report(
        state,
        screen.went ?? "snags",
        text === "" ? null : text,
        event.at
      )
    }

    case "reported": {
      return stay(state)
    }

    case "reportFailed": {
      return told(state, WORDS.done.answerNotKept, WORDS.done.answerNotKept)
    }

    case "notYetPressed": {
      if (screen.kind !== "done") return stay(state)
      // A waiting answer stays in `filings`, filed when its close lands.
      return fileAnswers({
        ...state,
        screen: { kind: "start" },
        notice: "",
        closed: null,
      })
    }

    case "takesArrived": {
      if (event.takes.length === 0) return stay(state)
      return enqueue(state, {
        kind: "arrived",
        project: event.project,
        takes: event.takes,
      })
    }

    case "letGoChosen": {
      if (screen.kind !== "start" || event.letGo === state.letGo)
        return stay(state)
      return {
        state,
        effects: [{ type: "keepLetGo", letGo: event.letGo, at: event.at }],
      }
    }

    case "letGoKept": {
      return chosen(state, event.letGo)
    }

    case "letGoNotKept": {
      return stay({ ...state, notice: WORDS.letGo.notKept })
    }

    case "driveHasIt": {
      if (state.letGo !== "drive" || screen.kind !== "start") return stay(state)
      return enqueue(state, {
        kind: "driveHasIt",
        project: event.project,
        take: event.take,
      })
    }

    case "projectOpened": {
      if (
        (screen.kind !== "start" && screen.kind !== "show") ||
        !isSettled(activity) ||
        !projectsOf(state).some((each) => each.id === event.project)
      )
        return stay(state)
      return stay({
        ...state,
        screen: { kind: "start" },
        current: event.project,
        notice: "",
        choosing: null,
        primerProblem: null,
      })
    }

    case "playPressed": {
      if (project === null || screen.kind !== "record") return stay(state)
      const id = project.chosen[screen.shot]
      if (activity.kind === "playing" && activity.take === id)
        return stopPlay(state)
      const take = project.takes.find((each) => each.id === id)
      if (!isSettled(activity) || take === undefined || !canHear(take))
        return stay(state)
      const seq = state.playSeq + 1
      return {
        state: {
          ...state,
          playSeq: seq,
          activity: { kind: "playing", take: take.id, seq },
        },
        effects: [
          ...(activity.kind === "playing"
            ? [{ type: "stopPlayback" } as const]
            : []),
          { type: "loadAudio", project: project.id, take: take.id, seq },
        ],
      }
    }

    case "audioLoaded": {
      if (!isCurrentPlay(state, event.seq)) return stay(state)
      return {
        state,
        effects: [
          { type: "startPlayback", audio: event.audio, seq: event.seq },
        ],
      }
    }

    case "audioMissing": {
      if (!isCurrentPlay(state, event.seq)) return stay(state)
      const { activity: play } = state
      const take =
        play.kind === "playing"
          ? project?.takes.find((each) => each.id === play.take)
          : undefined
      return stopPlay(
        state,
        take?.onPhone === false
          ? WORDS.notice.audioAway
          : WORDS.notice.audioMissing
      )
    }

    case "audioUnreadable": {
      if (!isCurrentPlay(state, event.seq)) return stay(state)
      return stopPlay(state, WORDS.notice.notPlayable)
    }

    case "playbackEnded": {
      if (!isCurrentPlay(state, event.seq)) return stay(state)
      return stopPlay(state)
    }

    default: {
      return assertNever(event)
    }
  }
}
