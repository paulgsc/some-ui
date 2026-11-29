/**
 * A Studio write as an operation (`machine.ts`, "A write is an operation,
 * never a copy"): the `Pending` family, one case per kind of write, and
 * `applied`, the pure change each case makes to its project as the store
 * holds it, run inside the store's write. Its switch is exhaustive over
 * `Pending` (`assertNever`).
 */
import { assertNever } from "@some-ui/core-utils"
import type { Idea, Look, Voice } from "@some-ui/video-render"
import type { Primer } from "@soundbites/lib/journal/primer"
import { queueMark } from "@soundbites/lib/project/dna"
import { driveHasItIn, waitingTakes } from "@soundbites/lib/project/let-go"
import { sameJson } from "@soundbites/lib/project/lookup"
import { mergeIn } from "@soundbites/lib/project/merge"
import type { Note, Project, ProjectTake } from "@soundbites/lib/project/model"
import { latest, step as stepProject } from "@soundbites/lib/project/model"
import {
  cutListOf,
  fitted,
  projectFromPrimer,
  scriptOf,
} from "@soundbites/lib/project/script"

import { originView, whoseOf } from "./view"
import type { Whose } from "./words"
import { STUDIO_WORDS } from "./words"

const WORDS = STUDIO_WORDS

/**
 * A write waiting its turn, applied to its project (`project`, by id) as kept
 * when it starts.
 */
export type Pending = { readonly project: string } & (
  | {
      readonly kind: "create"
      readonly primer: Primer
      readonly at: string
    }
  | { readonly kind: "revise"; readonly primer: Primer; readonly at: string }
  | { readonly kind: "open"; readonly at: string }
  | {
      readonly kind: "keep"
      readonly take: Pick<
        ProjectTake,
        "id" | "shot" | "recordedAt" | "durationMs" | "mimeType"
      >
      readonly audio: Blob
    }
  | { readonly kind: "close"; readonly at: string; readonly shot: string }
  | { readonly kind: "arrived"; readonly takes: ReadonlyArray<string> }
  /** Every take home holds still on the phone, let go: the choice allows it. */
  | { readonly kind: "leave" }
  /** The owner's word that Drive has `take` too, which lets it go. */
  | { readonly kind: "driveHasIt"; readonly take: string }
  | {
      readonly kind: "shape"
      readonly look: Look
      readonly voice: Voice
      readonly at: string
    }
  | { readonly kind: "ready"; readonly rev: number; readonly at: string }
  | {
      readonly kind: "note"
      readonly note: Omit<Note, "status" | "reason">
    }
  | { readonly kind: "good"; readonly note: string }
  /**
   * The owner's word on whose idea scene `shot` is (ST5), of `asked`, the
   * idea the owner was asked about: kept only while the scene still has it.
   */
  | {
      readonly kind: "idea"
      readonly shot: string
      readonly asked: Idea
      readonly answer: IdeaAnswer
      readonly at: string
    }
  /** A project file back from Claude (ST8), merged into the copy kept. */
  | { readonly kind: "merge"; readonly file: Project }
  | {
      readonly kind: "release"
      readonly rev: number
      readonly url: string
      readonly at: string
    }
  /** Home makes revision `rev` (ST33): the mark, and the takes it names. */
  | { readonly kind: "queue"; readonly rev: number; readonly at: string }
)

/** The owner's words a correction to "mine" cites, kept as their note. */
export type OwnWords = {
  readonly id: string
  readonly offsetMs: number
  readonly text: string
}

/**
 * That's right, or the idea the scene is instead: a new version carrying
 * it, with the owner's words it cites where they are new.
 */
export type IdeaAnswer =
  | { readonly kind: "right" }
  | { readonly kind: "instead"; readonly idea: Idea; readonly words?: OwnWords }

/** Every take recorded since the open sitting began, as scene numbers. */
function scenesTaken(project: Project): Array<number> {
  const sitting = project.sittings.at(-1)
  if (sitting?.closedAt !== null) return []
  const { shots } = latest(project).cutList
  const numbers = project.takes
    .filter((take) => take.recordedAt >= sitting.openedAt)
    .map((take) => shots.findIndex((shot) => shot.id === take.shot) + 1)
    .filter((n) => n > 0)
  return [...new Set(numbers)].sort((a, b) => a - b)
}

/**
 * The project `pending` makes of `project` as the store holds it, or null
 * when it changes nothing. The store runs it in its write.
 */
export function applied(
  project: Project | null,
  pending: Pending
): Project | null {
  const model = (
    at: Project,
    event: Parameters<typeof stepProject>[1],
    taking: string | null = null
  ): Project | null => {
    const next = stepProject(
      {
        project: at,
        taking: taking === null ? null : { shot: taking },
        closing: null,
      },
      event
    )
    return next.refused === null ? next.state.project : null
  }
  switch (pending.kind) {
    case "create": {
      if (project !== null) return null
      const { primer, at } = pending
      return projectFromPrimer(pending.project, primer, at).project
    }
    case "revise": {
      if (project === null) return null
      const { primer, at } = pending
      return model(project, {
        type: "revised",
        author: "claude",
        message: `Primer: ${primer.title}`,
        at,
        cutList: cutListOf(primer, {
          cutList: latest(project).cutList,
          project,
        }),
        primer,
      })
    }
    case "open": {
      if (project === null) return null
      return model(project, {
        type: "sittingOpened",
        id: `s${project.sittings.length + 1}`,
        at: pending.at,
      })
    }
    case "keep": {
      if (project === null) return null
      const { take } = pending
      const withTake = model(project, { type: "taken", take }, take.shot)
      if (withTake === null) return null
      const { shots } = latest(withTake).cutList
      const n = shots.findIndex((shot) => shot.id === take.shot) + 1
      // A scene another screen's revision dropped keeps the take all the same.
      if (n === 0) return withTake
      return model(withTake, {
        type: "revised",
        author: "owner",
        message: `Scene ${n} runs its take`,
        at: take.recordedAt,
        cutList: fitted(latest(withTake).cutList, take.shot, take),
      })
    }
    case "close": {
      if (project === null) return null
      const { scenes } = scriptOf(project)
      const next = scenes.find(
        (scene) => project.chosen[scene.shot.id] === undefined
      )
      return model(project, {
        type: "sittingClosed",
        at: pending.at,
        done: WORDS.sittingDone(scenesTaken(project)),
        next: WORDS.sittingNext(
          next === undefined
            ? null
            : {
                n: scenes.indexOf(next) + 1,
                artifact: next.cut?.artifact ?? next.shot.id,
              }
        ),
        shot: pending.shot,
      })
    }
    case "arrived": {
      if (project === null) return null
      // The person said they reached Drive (`STUDIO_WORDS.share`).
      const after = pending.takes.reduce<Project>(
        (at, take) =>
          model(at, { type: "keptBy", take, keeper: "drive" }) ?? at,
        project
      )
      return after === project ? null : after
    }
    case "leave": {
      if (project === null) return null
      const after = waitingTakes(project).reduce<Project>(
        (at, take) => model(at, { type: "letGo", take: take.id }) ?? at,
        project
      )
      return after === project ? null : after
    }
    case "driveHasIt": {
      if (project === null) return null
      return driveHasItIn(project, pending.take)
    }
    case "shape": {
      if (project === null) return null
      const { cutList } = latest(project)
      if (cutList.look === pending.look && cutList.voice === pending.voice)
        return null
      return model(project, {
        type: "revised",
        author: "owner",
        message: WORDS.shape.revised(pending.look, pending.voice),
        at: pending.at,
        cutList: { ...cutList, look: pending.look, voice: pending.voice },
      })
    }
    case "ready": {
      if (project === null) return null
      return model(project, {
        type: "markedReady",
        rev: pending.rev,
        at: pending.at,
      })
    }
    case "note": {
      if (project === null) return null
      return model(project, { type: "noted", note: pending.note })
    }
    case "good": {
      if (project === null) return null
      return model(project, {
        type: "noteSettled",
        id: pending.note,
        status: "confirmed",
      })
    }
    case "idea": {
      if (project === null) return null
      const { shot, asked, answer, at } = pending
      const view = originView(project, shot)
      // Another screen changed the idea asked about: keep nothing, ask again.
      if (view === null || !sameJson(view.idea, asked)) return null
      if (answer.kind === "right")
        return model(project, { type: "originSaid", shot, idea: asked, at })
      const { idea, words } = answer
      let next = project
      if (!sameJson(asked, idea)) {
        const { cutList } = latest(next)
        const whose: Whose =
          words === undefined
            ? whoseOf(next, idea)
            : { who: "you", from: "note", words: words.text }
        const revised = model(next, {
          type: "revised",
          author: "owner",
          message: WORDS.origin.revised(view.n, whose),
          at,
          cutList: {
            ...cutList,
            shots: cutList.shots.map((each) =>
              each.id === shot ? { ...each, idea } : each
            ),
          },
        })
        if (revised === null) return null
        next = revised
      }
      if (words !== undefined) {
        // Pinned to the version that cites it, which no release has kept.
        const worded = model(next, {
          type: "worded",
          note: {
            id: words.id,
            rev: latest(next).rev,
            shot,
            offsetMs: words.offsetMs,
            text: words.text,
          },
        })
        if (worded === null) return null
        next = worded
      }
      return model(next, { type: "originSaid", shot, idea, at })
    }
    case "merge": {
      if (project === null) return null
      const merged = mergeIn(project, pending.file)
      return merged.kind === "merged" ? merged.project : null
    }
    case "release": {
      if (project === null) return null
      return model(project, {
        type: "released",
        rev: pending.rev,
        url: pending.url,
        at: pending.at,
      })
    }
    case "queue": {
      if (project === null) return null
      // The DNA is made once, here, of the project as this write reads it,
      // and kept in the mark; one no DNA can be made of is never kept.
      const made = queueMark(project, pending.at)
      return "refused" in made || made.mark.rev !== pending.rev
        ? null
        : model(project, { type: "queued", ...made.mark })
    }
    default: {
      return assertNever(pending)
    }
  }
}
