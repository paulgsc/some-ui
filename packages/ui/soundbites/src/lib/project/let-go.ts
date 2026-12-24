/**
 * When a take home holds leaves the phone (HF11, #2401; LG1 in www
 * `lib/home-link/voice-let-go.ts`): the owner's one choice, kept on the phone
 * (`lib/studio/let-go-store.ts`) and changed whenever they like.
 *
 * - `home`: a take leaves once home holds it. What a phone with no choice
 *   made does too (#4276, C2920).
 * - `drive`: a take home holds stays until Drive has it too: the owner's tap
 *   on that take ("Drive has it"), or home's word that Claude found the
 *   take's recording in Drive (`letGoOnDrive` in `./home`).
 *
 * A take home does not hold never leaves, whatever the choice (`letGoRefusal` in `./model`).
 */
import type { Keeps } from "@some-ui/core-utils"

import { sameJson } from "./lookup"
import type { Project, ProjectEvent, ProjectTake } from "./model"
import { homeHolds, step } from "./model"

/** Every choice, in the order Studio offers them. */
export const LET_GO_CHOICES = ["home", "drive"] as const

/** The owner's choice of when a take home holds leaves the phone. */
export type LetGo = (typeof LET_GO_CHOICES)[number]

/** The choice as kept: null until the owner makes it. */
export type LetGoChoice = LetGo | null

/**
 * The choice as Studio stands on it: `unread` where this phone can't read
 * whether one is kept, or what it is, which isn't none made. No take leaves on it, and Start
 * asks for it again (#4304).
 */
export type LetGoStanding = LetGoChoice | "unread"

/** The rule by which `choice` keeps a take here once home has it; undefined for none. */
export function letGoKeeps(
  choice: LetGoStanding
): Extract<Keeps, "drive" | "unsure"> | undefined {
  if (choice === "unread") return "unsure"
  return choice === "drive" ? "drive" : undefined
}

/**
 * Whether a take home holds may leave the phone on home's word alone: unless
 * the owner chose `drive`, under which it leaves on their tap on that take
 * ("Drive has it") or on home's word that Drive has it (`letGoOnDrive`).
 */
export function mayLeave(choice: LetGoChoice): boolean {
  return choice !== "drive"
}

/** The takes a home held that are still on the phone: they wait on the choice. */
export function waitingTakes(project: Project): ReadonlyArray<ProjectTake> {
  return project.takes.filter((take) => take.onPhone && homeHolds(take))
}

/**
 * `after` with each take it lets leave the phone kept here, as it was in
 * `before`, unless the home paired with now holds it (`holds`): the last
 * word before a write lets audio go (HP1, #4300). Null when nothing else
 * changes.
 */
export function onlyHeldLeave(
  before: Project | null,
  after: Project | null,
  holds: (take: string) => boolean
): Project | null {
  if (before === null || after === null) return after
  const stays = new Set(
    after.takes
      .filter(
        ({ id, onPhone }) =>
          !onPhone &&
          !holds(id) &&
          before.takes.some((take) => take.id === id && take.onPhone)
      )
      .map(({ id }) => id)
  )
  if (stays.size === 0) return after
  const kept = {
    ...after,
    takes: after.takes.map((take) =>
      stays.has(take.id) ? { ...take, onPhone: true } : take
    ),
  }
  return sameJson(kept, before) ? null : kept
}

/** Whether home holds any take of `projects`, on the phone still or not. */
export function anyOnHome(projects: ReadonlyArray<Project>): boolean {
  return projects.some((project) => project.takes.some(homeHolds))
}

/** How many takes the home paired with now holds (`homeHas`) are still on the phone, over `projects`. */
export function waitingCount(
  projects: ReadonlyArray<Project>,
  homeHas: (take: string) => boolean
): number {
  return projects.reduce(
    (sum, project) =>
      sum + waitingTakes(project).filter(({ id }) => homeHas(id)).length,
    0
  )
}

/**
 * `project` with take `id` marked kept by Drive and let go, on the owner's
 * "Drive has it" or home's word that Drive has it: null when it is not a take
 * home holds still on the phone, since Drive's word alone keeps a take here,
 * or when the project refuses either.
 */
export function driveHasItIn(project: Project, id: string): Project | null {
  const take = project.takes.find((each) => each.id === id)
  if (take === undefined || !take.onPhone || !homeHolds(take)) return null
  const events: ReadonlyArray<ProjectEvent> = [
    ...(take.keptBy.includes("drive")
      ? []
      : [{ type: "keptBy", take: id, keeper: "drive" } as const]),
    { type: "letGo", take: id },
  ]
  let at = project
  for (const event of events) {
    const next = step({ project: at, taking: null, closing: null }, event)
    if (next.refused !== null) return null
    at = next.state.project
  }
  return at
}
