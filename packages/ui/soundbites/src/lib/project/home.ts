/**
 * Studio's takes on their way home (STUDIO ST12). Every take whose audio is
 * still on the phone is offered as a voice note of
 * kind `studio`, its `ref` the take, `<project>:<shot>:<take>` (paulgsc/server
 * `voice_repo`'s `Of::Studio`). Once home says it holds one, the take is
 * marked kept by home, and its audio leaves the phone in the same write
 * (LG1), unless the owner chose to keep each until Drive has it too
 * (`./let-go`): then it waits on the phone, marked.
 * Sending is the app's home link's (www `lib/home-link/voice-copy`, `voice-run`).
 */
import { isRecord, jsonOf } from "@some-ui/core-utils"
import { sceneLineOf } from "@some-ui/video-render"

import type { LetGoChoice } from "./let-go"
import { driveHasItIn, mayLeave, onlyHeldLeave, waitingTakes } from "./let-go"
import type { Project, ProjectEvent } from "./model"
import { step } from "./model"
import type { ProjectStore } from "./store"

/** A take as home is told it. */
export type StudioNote = {
  /** The take's id, which names the note. */
  readonly id: string
  /** `<project>:<shot>:<take>`. */
  readonly ref: string
  /** When it was recorded, ISO 8601. */
  readonly at: string
  readonly contentType: string
  readonly project: string
}

/**
 * Every take still on the phone, oldest first: the voice lane sends those the
 * home paired with now doesn't hold. One an earlier home held is among them,
 * since its mark doesn't say which home that was (HP1, #4300).
 */
export function notesForHome(
  projects: ReadonlyArray<Project>
): ReadonlyArray<StudioNote> {
  return projects
    .flatMap((project) =>
      project.takes
        .filter((take) => take.onPhone && take.deletedAt === undefined)
        .map((take) => ({
          id: take.id,
          ref: sceneLineOf(project.id, take.shot, take.id),
          at: take.recordedAt,
          contentType: take.mimeType,
          project: project.id,
        }))
    )
    .sort((a, b) => a.at.localeCompare(b.at))
}

/**
 * `project` with each take home holds (`held`, by id) marked kept by home,
 * and off the phone where `leaves` allows it; null when it changes nothing.
 */
export function heldByHome(
  project: Project,
  held: ReadonlySet<string>,
  leaves: (id: string) => boolean
): Project | null {
  let at = project
  for (const take of project.takes) {
    if (!held.has(take.id) || !take.onPhone) continue
    const events: ReadonlyArray<ProjectEvent> = [
      { type: "keptBy", take: take.id, keeper: "home" },
      ...(leaves(take.id) ? [{ type: "letGo", take: take.id } as const] : []),
    ]
    for (const event of events) {
      const next = step({ project: at, taking: null, closing: null }, event)
      if (next.refused === null) at = next.state.project
    }
  }
  return at === project ? null : at
}

/**
 * Marks every take home holds as kept there and, unless the owner chose
 * "until Drive has it too" (`mayLeave`), lets its audio leave the phone, project by project, each in its own write; how
 * many projects changed.
 */
export async function letGoHeldTakes(
  store: ProjectStore,
  held: ReadonlySet<string>,
  choice: LetGoChoice,
  /** Whether that home's word still stands: the phone can be paired anew meanwhile. */
  stands: () => boolean = () => true
): Promise<number> {
  if (held.size === 0) return 0
  const leaves = (): boolean => mayLeave(choice)
  return writeEach(store, (project) =>
    stands() ? heldByHome(project, held, leaves) : null
  )
}

/**
 * Lets the audio of each take home deleted for good (`deleted`, by id, each
 * answered with home's receipt: MY-DATA MD3, www `lib/my-data`) leave the
 * phone, whatever the owner's let-go choice: home's receipt says the take
 * is gone from home on the owner's own "Delete for good", so this phone's
 * copy goes too. The take's record stays in its shot, off the phone, marked
 * with when this phone heard home deleted it (`deletedAt`, MD4), so its rows
 * say so. Project by project, each in its own write. False while one
 * is here still in a project this build can't read, or may be (#4422): with
 * its sound gone, a build that can read it would take it for one lost.
 */
export async function letGoDeletedTakes(
  store: ProjectStore,
  deleted: ReadonlySet<string>,
  at: string = new Date().toISOString()
): Promise<boolean> {
  if (deleted.size === 0) return true
  await writeEach(store, (project) => {
    const gone = heldByHome(project, deleted, () => true) ?? project
    const marked = markedDeleted(gone, deleted, at)
    return marked === project ? null : marked
  })
  const kept = await store.listWhole()
  if (kept === null) return false
  for (const row of kept.setAside) {
    const named = [...deleted].filter((id) => row.includes(JSON.stringify(id)))
    if (named.length === 0) continue
    const project = jsonOf(row)
    if (!isRecord(project) || typeof project.id !== "string") return false
    // One home held left before, most often: named, and not here.
    for (const take of named)
      if ((await store.audio(project.id, take)) !== null) return false
  }
  return true
}

/**
 * `project` with each take of `deleted` not marked yet marked deleted at
 * `at` (MD4), so its rows say so; `project` itself when none changes.
 */
function markedDeleted(
  project: Project,
  deleted: ReadonlySet<string>,
  at: string
): Project {
  const marks = project.takes.some(
    (take) => deleted.has(take.id) && take.deletedAt === undefined
  )
  if (!marks) return project
  return {
    ...project,
    takes: project.takes.map((take) =>
      deleted.has(take.id) && take.deletedAt === undefined
        ? { ...take, deletedAt: at }
        : take
    ),
  }
}

/**
 * Writes what `change` makes of each project in `store` it changes, each in
 * its own write, `change` run again on the project as that write reads it;
 * how many projects changed.
 */
async function writeEach(
  store: ProjectStore,
  change: (project: Project) => Project | null
): Promise<number> {
  const projects = await store.list()
  let changed = 0
  for (const project of projects) {
    if (change(project) === null) continue
    const written = await store.update(project.id, (now) =>
      now === null ? null : change(now)
    )
    if (written.changed) changed++
  }
  return changed
}

/** The ids of the takes home holds still on the phone, over `projects`: what home is asked about Drive for. */
export function waitingIds(
  projects: ReadonlyArray<Project>
): ReadonlyArray<string> {
  return projects.flatMap((project) =>
    waitingTakes(project).map((take) => take.id)
  )
}

/**
 * `project` with each take home holds and home says Drive has too
 * (`onDrive`, HF11) marked kept by Drive and let go (`driveHasItIn`); null
 * when it changes nothing.
 */
function onDriveByHome(
  project: Project,
  onDrive: ReadonlySet<string>
): Project | null {
  let at = project
  for (const take of waitingTakes(project)) {
    if (onDrive.has(take.id)) at = driveHasItIn(at, take.id) ?? at
  }
  return at === project ? null : at
}

/**
 * Lets the audio of each take home holds and says Drive has too leave the
 * phone, once the owner has chosen (none before they choose), project by
 * project, each in its own write; how many projects changed.
 */
export async function letGoOnDrive(
  store: ProjectStore,
  onDrive: ReadonlySet<string>,
  choice: LetGoChoice,
  /** Whether the home paired with as each is written holds a take (HP1). */
  holds: (take: string) => boolean
): Promise<number> {
  if (onDrive.size === 0 || choice === null) return 0
  return writeEach(store, (project) =>
    onlyHeldLeave(project, onDriveByHome(project, onDrive), holds)
  )
}
