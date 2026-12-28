/**
 * Reads of a Studio state (`state.ts`) that the machine, the runtime and
 * the screen share: the videos on the shelf, the one on screen, whether
 * a tap or a pull is taken, and what waits on the queue. Pure; nothing
 * here moves the state.
 */
import { waitingCount } from "@soundbites/lib/project/let-go"
import type { Project } from "@soundbites/lib/project/model"

import type { Speaking, StudioActivity, StudioState } from "./state"

export function projectsOf(state: StudioState): ReadonlyArray<Project> {
  return state.shelf.kind === "read" ? state.shelf.projects : []
}

/**
 * Whether a pull down checks this screen again (SHOW SH6): Start (Studio's
 * home, or an episode's Start) and a show's screen, while on view. Record
 * and Watch are not: a take or a note is under way there.
 */
export function pullable(state: StudioState): boolean {
  return (
    state.page === "here" &&
    (state.screen.kind === "start" || state.screen.kind === "show")
  )
}

/** The video on screen, as kept. */
export function projectOf(state: StudioState): Project | null {
  return projectsOf(state).find((each) => each.id === state.current) ?? null
}

/**
 * Whether none is open because the one asked for isn't here (OPN1): Start
 * says so, and lists the videos the phone has, until one is opened.
 */
export function unpicked(state: StudioState): boolean {
  return state.notFound && state.current === null
}

/** Whether a take is opening, under way or not yet kept. */
export function isTaking(activity: StudioActivity): boolean {
  return (
    activity.kind === "opening" ||
    activity.kind === "recording" ||
    activity.kind === "saving"
  )
}

/** Whether the screen's controls take a tap. */
export function isSettled(activity: StudioActivity): boolean {
  return activity.kind === "idle" || activity.kind === "playing"
}

/** The scenes of `project` whose answer is on its way to being kept. */
export function ideasAnswering(
  state: StudioState,
  project: string
): ReadonlyArray<string> {
  const ways = [state.inFlight, ...state.queue, ...state.held]
  return ways.flatMap((pending) =>
    pending?.kind === "idea" && pending.project === project
      ? [pending.shot]
      : []
  )
}

/** Whether a note is still being heard: begun, or finishing. */
export function stillHearing(speaking: Speaking | null): boolean {
  return speaking?.phase === "listening" || speaking?.phase === "finishing"
}

/** Whether a take, a playback or a spoken note is under way on the screen. */
export function underWay({ activity, screen }: StudioState): boolean {
  return (
    activity.kind !== "idle" ||
    (screen.kind === "watch" && stillHearing(screen.speaking))
  )
}

/** How many takes home holds wait on the phone for the owner's choice. */
export function waiting(state: StudioState): number {
  return waitingCount(projectsOf(state), state.homeHas)
}
