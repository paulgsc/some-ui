/**
 * What each Studio screen shows, read off the project: pure, so a component
 * renders it and a test checks it without a store or a microphone.
 */
import { assertNever } from "@some-ui/core-utils"
import type { EpisodePin, Idea, Shot } from "@some-ui/video-render"
import type {
  Paired,
  PatternTake,
  TakeButtonView,
  TakeKept,
  TakeRowView,
} from "@some-ui/voice-capture"
import { isSoundless, NEARLY_UP_MS } from "@some-ui/voice-capture"
import type { Cut } from "@soundbites/lib/journal/primer"
import type { Finish } from "@soundbites/lib/project/finish"
import { finishOf } from "@soundbites/lib/project/finish"
import { letGoKeeps, waitingTakes } from "@soundbites/lib/project/let-go"
import type { Note, Project, ProjectTake } from "@soundbites/lib/project/model"
import { canHear, homeHolds, latest } from "@soundbites/lib/project/model"
import { originConfirmed, originsWaiting } from "@soundbites/lib/project/origin"
import { capFor, chosenTake, scriptOf } from "@soundbites/lib/project/script"

import type { StudioState } from "./state"
import type { EpisodeStanding, SittingKind, Whose } from "./words"
import { STUDIO_WORDS } from "./words"

type SittingRow = {
  readonly kind: SittingKind
  readonly status: string
  /** Whether choosing it starts a sitting on the phone. */
  readonly open: boolean
  readonly startHere: boolean
}

export type StartView = {
  readonly title: string
  readonly standing: string
  readonly sittings: ReadonlyArray<SittingRow>
  /** What an episode's show made for it (SHOW SH3); null for a video of your own. */
  readonly made: ReadonlyArray<MadeRow> | null
}

/** One thing an episode's show made, on its Start. */
type MadeRow = { readonly name: string; readonly line: string }

/** The last closed sitting's log lines, if a sitting has closed. */
function lastLog(project: Project): { done: string; next: string } | null {
  const closed = project.sittings.filter((each) => each.closedAt !== null)
  const last = closed.at(-1)
  return last === undefined ? null : { done: last.done, next: last.next }
}

/** Claude's changes not yet confirmed: notes applied, waiting to be watched. */
function changesWaiting(project: Project): number {
  return project.notes.filter((note) => note.status === "applied").length
}

/** How many of the latest revision's scenes have a chosen take. */
function takenCount(project: Project): number {
  return latest(project).cutList.shots.filter(
    (shot) => project.chosen[shot.id] !== undefined
  ).length
}

export function startView(project: Project): StartView {
  const { shots } = latest(project).cutList
  const scenes = shots.length
  const clips = shots.filter((shot) => shot.picture.kind === "capture").length
  const { episode } = project
  const words = STUDIO_WORDS.show
  const sittings: ReadonlyArray<SittingRow> = [
    {
      kind: "record",
      status: STUDIO_WORDS.recordStatus(takenCount(project), scenes),
      open: true,
      // The one sitting the phone runs today, so the most useful one.
      startHere: true,
    },
    {
      kind: "watch",
      status: STUDIO_WORDS.watch.status(
        changesWaiting(project),
        originsWaiting(project).length
      ),
      open: true,
      startHere: false,
    },
    {
      kind: "shape",
      status: STUDIO_WORDS.shape.status(
        latest(project).cutList.look,
        latest(project).cutList.voice
      ),
      open: true,
      startHere: false,
    },
    {
      kind: "finish",
      status: finishStatus(finishOf(project)),
      open: true,
      startHere: false,
    },
  ]
  return {
    title: latest(project).cutList.title,
    standing: STUDIO_WORDS.standing(lastLog(project)),
    // An episode is never voiced or reshaped here (SH3, FEED6): it is
    // watched, and finished once every scene has its take.
    sittings:
      episode === undefined
        ? sittings
        : sittings
            .filter((row) => row.kind === "watch" || row.kind === "finish")
            .map((row) => ({ ...row, startHere: row.kind === "watch" })),
    made:
      episode === undefined
        ? null
        : [
            { name: words.data, line: words.dataLine(episode.period) },
            { name: words.clips(clips), line: words.clipsLine },
            { name: words.says, line: words.saysLine },
          ],
  }
}

/** Where an episode stands: released, ready, or not made. */
function standingOf(project: Project): EpisodeStanding {
  const finish = finishOf(project)
  if (finish.kind === "released" || finish.kind === "ready") {
    return finish.kind
  }
  return "waiting"
}

type Episodic = Project & { readonly episode: EpisodePin }

/** When an episode was opened on the phone: its first version. */
const openedAt = (project: Project): string => project.revisions[0]?.at ?? ""

/** The episodes of `show` on the phone, the one opened last first. */
function episodesOf(
  projects: ReadonlyArray<Project>,
  show: string
): ReadonlyArray<Episodic> {
  return projects
    .filter((each): each is Episodic => each.episode?.show === show)
    .sort((a, b) => openedAt(b).localeCompare(openedAt(a)))
}

/** A show on Start (SHOW SH3). */
export type ShowRow = {
  readonly show: string
  readonly line: string
  /** Where its newest episode stands. */
  readonly standing: string
}

/** The shows the phone holds an episode of, by name. */
export function showsOnPhone(
  projects: ReadonlyArray<Project>
): ReadonlyArray<ShowRow> {
  const shows = [
    ...new Set(projects.flatMap((each) => each.episode?.show ?? [])),
  ].sort((a, b) => a.localeCompare(b))
  return shows.flatMap((show) => {
    const episodes = episodesOf(projects, show)
    const [newest] = episodes
    if (newest === undefined) return []
    return [
      {
        show,
        line: STUDIO_WORDS.show.episodesHeld(
          episodes.length,
          newest.episode.period
        ),
        standing: STUDIO_WORDS.show.standing[standingOf(newest)],
      },
    ]
  })
}

export type ShowView = {
  readonly show: string
  /** Changes proposed to the show from its episodes (SH4), newest first. */
  readonly proposed: ReadonlyArray<{
    readonly id: string
    readonly text: string
    readonly from: string
  }>
  /** Its version as its newest episode pins it. */
  readonly version: string
  readonly plans: string
  readonly episodes: ReadonlyArray<{
    readonly id: string
    readonly period: string
    readonly standing: string
  }>
}

/** A show's screen: its version, and each episode of it on the phone. */
export function showView(
  projects: ReadonlyArray<Project>,
  show: string
): ShowView | null {
  const episodes = episodesOf(projects, show)
  const [newest] = episodes
  if (newest === undefined) return null
  const { look, voice, shots } = latest(newest).cutList
  const words = STUDIO_WORDS.show
  const proposed = episodes.flatMap((each) =>
    [...each.notes]
      .filter((note) => note.about === "show")
      .reverse()
      .map((note) => {
        const scene = scriptOf(each).scenes.find(
          (one) => one.shot.id === note.shot
        )
        return {
          id: `${each.id}/${note.id}`,
          text: note.text,
          from: words.proposedFrom(
            each.episode.period,
            scene?.cut?.artifact ?? note.shot,
            note.offsetMs
          ),
        }
      })
  )
  return {
    show,
    proposed,
    version: words.version(newest.episode.format.version, shots.length),
    plans: words.plans(look, voice),
    episodes: episodes.map((each) => ({
      id: each.id,
      period: each.episode.period,
      standing: words.standing[standingOf(each)],
    })),
  }
}

/** Finish's row on Start, a few words. */
function finishStatus(finish: Finish): string {
  const words = STUDIO_WORDS.finish.status
  switch (finish.kind) {
    case "note": {
      return words.note
    }
    case "take": {
      return words.take(finish.n)
    }
    case "idea": {
      return words.idea(finish.count)
    }
    case "unsaid":
    case "unmarked":
    case "ready":
    case "released": {
      return words[finish.kind]
    }
    default: {
      return assertNever(finish)
    }
  }
}

export type RecordView = {
  readonly shot: Shot
  readonly cut: Cut | null
  /** From 1. */
  readonly n: number
  readonly of: number
  readonly take: ProjectTake | null
  /** Claude's open note on this scene, when it asked for a redo. */
  readonly note: Note | null
  readonly capMs: number
  readonly last: boolean
}

export function recordView(
  project: Project,
  shotId: string
): RecordView | null {
  const { scenes } = scriptOf(project)
  const index = scenes.findIndex((scene) => scene.shot.id === shotId)
  const scene = scenes[index]
  if (scene === undefined) return null
  const notes = project.notes.filter(
    (note) =>
      note.shot === shotId && note.author === "claude" && note.status === "open"
  )
  return {
    shot: scene.shot,
    cut: scene.cut,
    n: index + 1,
    of: scenes.length,
    take: chosenTake(project, shotId),
    note: notes.at(-1) ?? null,
    capMs: capFor(project, shotId),
    last: index === scenes.length - 1,
  }
}

/** The scene `step` places away from `shotId` in the latest revision, if any. */
export function sceneBeside(
  project: Project,
  shotId: string,
  step: 1 | -1
): string | null {
  const { shots } = latest(project).cutList
  const index = shots.findIndex((shot) => shot.id === shotId)
  return index < 0 ? null : (shots[index + step]?.id ?? null)
}

/** Where the next sitting opens, as the Done screen says it. */
export function opensOn(project: Project, shotId: string): string | null {
  const view = recordView(project, shotId)
  if (view === null) return null
  return STUDIO_WORDS.done.opensOn(view.n, view.cut?.artifact ?? view.shot.id)
}

/** How many of a project's takes still have their audio on the phone. */
function takesOnPhone(project: Project): number {
  return project.takes.filter((take) => take.onPhone).length
}

/** Whether a project has a take to share: one on this phone, or on home. */
export const hasTakeToShare = (project: Project): boolean =>
  project.takes.some(canHear)

/** A take home holds that is still on the phone, as Start lists it (HF11). */
export type WaitingTake = {
  readonly id: string
  /** Its scene's number in the latest version; null for a scene since dropped. */
  readonly scene: number | null
  readonly durationMs: number
  /** Whether the owner said it reached Drive when they shared it. */
  readonly shared: boolean
}

/** The takes of `project` home holds that wait on the phone, oldest first. */
export function waitingView(
  project: Project,
  homeHas: (take: string) => boolean
): ReadonlyArray<WaitingTake> {
  const { shots } = latest(project).cutList
  return waitingTakes(project)
    .filter(({ id }) => homeHas(id))
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))
    .map((take) => {
      const n = shots.findIndex((shot) => shot.id === take.shot) + 1
      return {
        id: take.id,
        scene: n === 0 ? null : n,
        durationMs: take.durationMs,
        shared: take.keptBy.includes("drive"),
      }
    })
}

type OtherVideo = {
  readonly id: string
  readonly title: string
  readonly onPhone: number
}

/**
 * The videos the phone holds besides the one on screen, those with the most
 * takes still on the phone first. No other list in Studio leads to them, so
 * each is here wherever its takes are.
 *
 * Promise STV1. Claim: `othersOnPhone` lists every video held that isn't an
 * episode and isn't the one open. Family: where a video's takes are (on the
 * phone, all gone home, never any) × whether a video is open. Proof: "STV1" in
 * `__tests__/studio.test.ts`. An episode is reached from its show.
 */
export function othersOnPhone(
  projects: ReadonlyArray<Project>,
  current: string | null
): ReadonlyArray<OtherVideo> {
  return (
    projects
      // An episode is reached from its show (`showsOnPhone`).
      .filter((each) => each.id !== current && each.episode === undefined)
      .map((each) => ({
        id: each.id,
        title: latest(each).cutList.title,
        onPhone: takesOnPhone(each),
      }))
      .sort((a, b) => b.onPhone - a.onPhone || a.title.localeCompare(b.title))
  )
}

/** One version of the video, for History: newest first. */
type HistoryRow = {
  readonly rev: number
  readonly who: string
  readonly message: string
  readonly at: string
}

export function historyView(project: Project): ReadonlyArray<HistoryRow> {
  return [...project.revisions].reverse().map((revision) => ({
    rev: revision.rev,
    who: STUDIO_WORDS.history.by[revision.author],
    message: revision.message,
    at: revision.at,
  }))
}

/** A scene's idea in the person's terms (ST16): a note it cites, by its words. */
export function whoseOf(project: Project, idea: Idea): Whose {
  switch (idea.origin) {
    case "agent": {
      return { who: "agent" }
    }
    case "source": {
      return { who: "source", title: idea.from.title }
    }
    case "you": {
      const { kind, id } = idea.from
      if (kind !== "note") return { who: "you", from: kind }
      const note = project.notes.find((each) => each.id === id)
      return { who: "you", from: "note", words: note?.text ?? null }
    }
    default: {
      return assertNever(idea)
    }
  }
}

/** Whose idea a scene of the latest version is, for Watch (ST5). */
export type OriginView = {
  readonly shot: string
  /** From 1. */
  readonly n: number
  readonly idea: Idea
  readonly whose: Whose
  /** Whether the owner has said so of it as it stands. */
  readonly confirmed: boolean
  /** The take chosen for it, which a `you` origin may cite. */
  readonly take: string | null
}

export function originView(
  project: Project,
  shotId: string
): OriginView | null {
  const { shots } = latest(project).cutList
  const index = shots.findIndex((shot) => shot.id === shotId)
  const shot = shots[index]
  if (shot === undefined) return null
  return {
    shot: shot.id,
    n: index + 1,
    idea: shot.idea,
    whose: whoseOf(project, shot.idea),
    confirmed: originConfirmed(project, shot.id),
    take: chosenTake(project, shot.id)?.id ?? null,
  }
}

/** Where a take not yet on home is kept, by whether this phone is paired. */
const KEPT_UNDER: Readonly<Record<Paired, TakeKept>> = {
  paired: { place: "going" },
  unpaired: { place: "phone" },
  unknown: { place: "unknown" },
}

/** A project's take as the take pattern's row draws it. */
function patternTakeOf(
  take: ProjectTake,
  { paired, homeHas, letGo }: Pick<StudioState, "paired" | "homeHas" | "letGo">,
  lacks: (id: string) => boolean
): PatternTake {
  const keeps = letGoKeeps(letGo)
  return {
    id: take.id,
    answers: take.shot,
    durationMs: take.durationMs,
    recordedAt: take.recordedAt,
    standing: "current",
    // On home once home holds it; on this phone until then, going home
    // only on a phone paired with it (ST34), and saying nothing of home while
    // that isn't known (PO1); on neither, no place (a take carried in
    // without its audio).
    kept:
      homeHolds(take) && (!take.onPhone || homeHas(take.id))
        ? {
            place: "home",
            since: null,
            ...(lacks(take.id) ? { soundless: true as const } : {}),
          }
        : take.onPhone
          ? KEPT_UNDER[paired]
          : null,
    ...(homeHolds(take) && !take.onPhone ? { away: true as const } : {}),
    // The owner's choice keeps it here once home has it (HF11).
    ...(keeps === undefined ? {} : { keeps }),
    ...(take.deletedAt === undefined ? {} : { deleted: take.deletedAt }),
  }
}

/**
 * The scene's take as the take pattern's parts draw it (`TakeButton`,
 * `TakeRow` in `@some-ui/shared`): the button, which records the scene's
 * first take or, once it has one, records it again ("Again" adds a take,
 * and the new one is the scene's chosen take); and the chosen take as a
 * row, with Play it back from this phone, or from home once it left. The project
 * model stays the record of every take (`project/model.ts`): this only
 * projects the machine's activity and the chosen take onto the parts.
 */
export function recordTake(
  state: Pick<StudioState, "activity" | "paired" | "homeHas" | "letGo">,
  view: Pick<RecordView, "take">,
  /** Whether home answered it has no sound for a take (OHS1). */
  lacks: (id: string) => boolean = (): boolean => false
): { readonly button: TakeButtonView; readonly row: TakeRowView | null } {
  const { activity } = state
  const settled = activity.kind === "idle" || activity.kind === "playing"
  const button = ((): TakeButtonView => {
    switch (activity.kind) {
      case "opening": {
        return { kind: "opening" }
      }
      case "recording": {
        return {
          kind: "recording",
          elapsedMs: activity.elapsed,
          capMs: activity.capMs,
          level: activity.level,
          nearlyUp: activity.capMs - activity.elapsed <= NEARLY_UP_MS,
          clock: "elapsed",
        }
      }
      case "saving": {
        return { kind: "keeping" }
      }
      case "idle":
      case "playing": {
        return { kind: "ready", again: view.take !== null }
      }
      default: {
        return assertNever(activity)
      }
    }
  })()
  const { take } = view
  if (take === null) return { button, row: null }
  const listed = patternTakeOf(take, state, lacks)
  return {
    button,
    row: {
      take: listed,
      playing: activity.kind === "playing" && activity.take === take.id,
      canPlay: settled && canHear(take) && !isSoundless(listed),
      // Studio says its own.
      unplayable: false,
      // Recording it again is the button's ("Tap to record again").
      canRedo: false,
      canLetGo: false,
      unsent: false,
      // Delete… is My data's, on its Studio page (C2651), which knows what
      // home marks deletable.
      canDelete: false,
    },
  }
}
