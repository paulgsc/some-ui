/**
 * What a Studio write says once it lands, is refused or keeps nothing,
 * in the owner's terms (`words.ts`), for each case of `Pending`
 * (`operation.ts`); the switches are exhaustive over it (`assertNever`).
 */
import { assertNever } from "@some-ui/core-utils"
import { sameJson } from "@soundbites/lib/project/lookup"
import type { Clash } from "@soundbites/lib/project/merge"
import { mergeIn } from "@soundbites/lib/project/merge"
import type { Project } from "@soundbites/lib/project/model"
import { latest } from "@soundbites/lib/project/model"
import type { Written } from "@soundbites/lib/project/store"

import type { Pending } from "./operation"
import { underWay, waiting } from "./selectors"
import type { StudioState } from "./state"
import { originView } from "./view"
import { STUDIO_WORDS } from "./words"

const WORDS = STUDIO_WORDS

/** Where a merge kept this phone's value (#2317), in the owner's terms. */
export function keptHere(
  project: Project,
  clashes: ReadonlyArray<Clash>
): { readonly scenes: ReadonlyArray<number>; readonly plans: boolean } {
  const { shots } = latest(project).cutList
  // A scene is its place in the video, from 1.
  const scenes = clashes.flatMap((clash) => {
    const index = shots.findIndex((shot) => shot.id === clash.shot)
    return index < 0 ? [] : [index + 1]
  })
  return { scenes, plans: clashes.some((clash) => clash.shot === null) }
}

/** How many takes this write let go from the phone. */
function leftCount(written: Written): number {
  const before = written.before?.takes ?? []
  return before.filter(
    (take) =>
      take.onPhone &&
      written.project?.takes.find((each) => each.id === take.id)?.onPhone ===
        false
  ).length
}

/** How many of `takes` this write newly marked as in Drive. */
function arrivedCount(written: Written, takes: ReadonlyArray<string>): number {
  const inDrive = (project: Project | null, id: string): boolean =>
    project?.takes.find((take) => take.id === id)?.keptBy.includes("drive") ===
    true
  return takes.filter(
    (id) => !inDrive(written.before, id) && inDrive(written.project, id)
  ).length
}

/** What a landed write says. */
export function landedNotice(
  state: StudioState,
  pending: Pending,
  written: Written
): string {
  switch (pending.kind) {
    case "keep": {
      return WORDS.notice.kept(pending.take.durationMs)
    }
    case "create": {
      return underWay(state)
        ? WORDS.start.listed(pending.primer.title)
        : WORDS.start.opened(pending.primer.title)
    }
    case "revise": {
      return WORDS.start.revised(pending.primer.title)
    }
    case "arrived": {
      const n = arrivedCount(written, pending.takes)
      return n === 0 ? state.notice : WORDS.notice.arrived(n)
    }
    case "leave": {
      const n = leftCount(written)
      return n === 0 ? state.notice : WORDS.letGo.left(n)
    }
    case "driveHasIt": {
      return leftCount(written) === 0 ? state.notice : WORDS.letGo.driveLeft
    }
    case "open":
    case "close":
    case "shape": {
      return state.notice
    }
    case "ready": {
      return WORDS.finish.marked
    }
    case "release": {
      return WORDS.finish.released
    }
    case "queue": {
      return WORDS.finish.toHome.handed
    }
    case "merge": {
      const merged =
        written.before === null ? null : mergeIn(written.before, pending.file)
      const clashes = merged?.kind === "merged" ? merged.clashes : []
      return WORDS.merge.merged(
        latest(pending.file).message,
        written.project === null
          ? undefined
          : keptHere(written.project, clashes)
      )
    }
    case "note": {
      return WORDS.watch.noted
    }
    case "idea": {
      return WORDS.origin.kept
    }
    case "good": {
      return state.notice
    }
    default: {
      return assertNever(pending)
    }
  }
}

/**
 * What a refused write says it didn't keep. A close says it on the Done
 * screen itself (`closed`), so it covers no other notice.
 */
export function refusedNotice(
  state: StudioState,
  pending: Pending,
  reason: "full" | "failed"
): string {
  if (pending.kind === "keep")
    return reason === "full"
      ? WORDS.notice.full(state.letGo, waiting(state))
      : WORDS.notice.notKept
  if (pending.kind === "close") return state.notice
  // A link opens a sitting as the phone says what it kept for this screen,
  // once: both are said (#3402).
  if (pending.kind === "open")
    return [state.notice, WORDS.notice.notSaved].filter(Boolean).join(" ")
  return WORDS.notice.notSaved
}

/** What a write that changed nothing says, if anything. */
export function unchangedNotice(
  state: StudioState,
  pending: Pending,
  written: Written
): string {
  switch (pending.kind) {
    case "keep": {
      return WORDS.notice.notKept
    }
    case "create":
    case "revise": {
      return WORDS.notice.notSaved
    }
    case "open":
    case "close":
    case "arrived":
    case "leave":
    case "driveHasIt": {
      return state.notice
    }
    case "shape":
    case "ready":
    case "release":
    case "queue":
    case "note":
    case "good": {
      return WORDS.notice.notSaved
    }
    case "idea": {
      const now =
        written.project === null
          ? null
          : originView(written.project, pending.shot)
      return now !== null && !sameJson(now.idea, pending.asked)
        ? WORDS.origin.moved(now.n)
        : WORDS.notice.notSaved
    }
    case "merge": {
      // It merged when picked: the phone made a version in between.
      return WORDS.merge.moved
    }
    default: {
      return assertNever(pending)
    }
  }
}

/**
 * What a write that kept nothing of `pending` lost, for a gone screen. A
 * sitting not opened says only that: what its screen said beside it was said.
 */
export function lostBy(pending: Pending, notice: string): string {
  if (pending.kind === "open") return WORDS.notice.notSaved
  return pending.kind === "close" ? WORDS.done.notSaved : notice
}
