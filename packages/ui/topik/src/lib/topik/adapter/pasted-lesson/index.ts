/**
 * The scene tree the learner pasted this session, and only that one.
 *
 * On the learner's opt-in path their own model writes a lesson, and they
 * paste it in (adaptive-learning canon Cor. 8.2). The app holds it for the
 * session, in `sessionStorage`: it survives a reload of the tab and is gone
 * when the tab closes (Rem. 7.4). The device keeps it no longer: the
 * learner's conversation with their model already holds the lesson, and
 * doing it again means pasting it again.
 *
 * It is kept longer only when the learner asks, for that tree, and then on
 * their account rather than on the device: "Keep on this account" puts its
 * document (`serializePastedTree`, with no resume point) on the host's
 * learner shelf (`adapter/shelf`, canon Rem. 7.3), and replaying a kept tree
 * puts it back in this slot. Nothing here writes to the shelf by itself.
 *
 * One slot: pasting another tree replaces it. It is read back through
 * `intakeTree`, both audits and all, so the choices a learner meets are only
 * ever a `checked` intake's (MK4). Losing it costs a paste, so no failure
 * stops the lesson: a tree or a place this device won't hold is told by the
 * app's shell (`reportNotKept`, #2122), and plays on. Its resume point
 * (canon Rem. 4.13) is kept in the tree's own document, so it lasts exactly
 * as long as its lesson and goes when the slot is replaced. The phone plays
 * scene trees only (docs/makjang/README.md), so a conversation lesson a
 * build before that left here reads as nothing.
 */

import type { KeyedStorage, Salvaged } from "@some-ui/core-utils"
import {
  localStorageOrNull,
  openKept,
  readJson,
  removeRecord,
  sessionStorageOrNull,
  writeText,
} from "@some-ui/core-utils"
import { reportNotKept } from "@some-ui/intent-kit"
import type { DramaLesson } from "@topik/lib/topik/core/drama"
import type { DramaPointStore } from "@topik/lib/topik/core/drama-runtime"
import { intakeTree } from "@topik/lib/topik/generation/tree-intake"
import { z } from "zod"

export const PASTED_LESSON_KEY = "topik:pasted-lesson"

export type PastedLessonStore = {
  /** The scene tree held, or null. */
  getTree(): DramaLesson | null
  /** Holds this tree for the session, from its start, replacing any other. */
  setTree(lesson: DramaLesson): void
  /** The held tree's resume point, by its lesson id; unvalidated. */
  points: DramaPointStore
  clear(): void
}

const TreeDocumentSchema = z.object({
  version: z.literal(1),
  kind: z.literal("tree"),
  tree: z.unknown(),
  point: z.unknown().optional(),
})

type TreeDocument = z.infer<typeof TreeDocumentSchema>

const readDocument = readJson((value): TreeDocument | null => {
  const parsed = TreeDocumentSchema.safeParse(value)
  return parsed.success ? parsed.data : null
})

/**
 * The slot's document; an empty value is "nothing held". One that is not a
 * tree document is copied aside within the session (`openKept`).
 */
function readSlot(raw: string): Salvaged<TreeDocument | null> | null {
  return raw === "" ? { value: null, whole: true } : readDocument(raw)
}

/** The held tree's id, read without the audits: it only keys the point. */
const treeIdOf = (tree: unknown): unknown =>
  typeof tree === "object" && tree !== null && "id" in tree
    ? tree.id
    : undefined

/**
 * A held tree's document, from its start: also the body "Keep on this
 * account" sends, so a kept tree replays through the same check as a held
 * one.
 */
export const serializePastedTree = (lesson: DramaLesson): string =>
  JSON.stringify({ version: 1, kind: "tree", tree: lesson })

/** A kept or held tree document's lesson, through both audits (MK4). */
export function treeOfDocument(document: unknown): DramaLesson | null {
  const parsed = TreeDocumentSchema.safeParse(document)
  if (!parsed.success) return null
  const intake = intakeTree(JSON.stringify(parsed.data.tree))
  return intake.status === "checked" ? intake.lesson : null
}

export function createPastedLessonStore(
  storage: KeyedStorage | null = sessionStorageOrNull()
): PastedLessonStore {
  // The point written last this visit; it goes with whatever slot it was in.
  let latest: { lessonId: string; point: unknown } | null = null

  /** Puts `value` in the slot; false when this device wouldn't take it. */
  const write = (value: string): boolean => {
    latest = null
    if (storage === null) return false
    if (writeText(storage, PASTED_LESSON_KEY, value)) return true
    // Quota, privacy mode: the lesson plays from memory for this visit.
    // Whatever the slot held before is removed, not left standing: a reload
    // would otherwise bring back the lesson this one replaced. Removing needs
    // no room. Storage that refuses even that keeps the replaced lesson, which
    // a reload in this tab brings back until the tab closes (session storage);
    // the new lesson still plays from memory now.
    removeRecord(storage, PASTED_LESSON_KEY)
    return false
  }

  const read = (): TreeDocument | null =>
    openKept(storage, PASTED_LESSON_KEY, readSlot, null).value

  return {
    getTree: (): DramaLesson | null => treeOfDocument(read()),
    setTree: (lesson): void => {
      if (!write(serializePastedTree(lesson))) reportNotKept("scene")
    },
    points: {
      get: (lessonId): unknown => {
        if (latest?.lessonId === lessonId) return latest.point
        const held = read()
        return held !== null && treeIdOf(held.tree) === lessonId
          ? held.point
          : undefined
      },
      set: (lessonId, point): void => {
        // Kept in memory too: storage that refuses writes would otherwise
        // lose the place while the tree plays on from memory.
        latest = { lessonId, point }
        const held = read()
        if (held === null || treeIdOf(held.tree) !== lessonId) return
        // Refused, the point lasts this visit, in `latest`.
        const next = JSON.stringify({ ...held, point })
        if (!writeText(storage, PASTED_LESSON_KEY, next)) reportNotKept("drama")
      },
    },
    // An empty value is "nothing held", as a removed one is.
    clear: (): void => void write(""),
  }
}

/**
 * What retired stores left in `localStorage`, under these keys: lessons once
 * kept for good, until they were held for the session instead (Rem. 7.4),
 * the places left in conversation lessons, until the phone played scene trees
 * only, and the conversation lesson's survey reports, until the last drama's
 * record replaced them (MKJ-S7).
 */
export const RETIRED_KEYS = [
  "topik:local-lessons",
  "topik:handheld-resume",
  "topik:lesson-surveys",
]

/**
 * Deletes what the retired stores left behind. Stopping writing to them was
 * not enough: whatever they held stayed on the device for good, which is
 * what holding lessons for the session is meant to rule out. Idempotent and
 * silent; the handheld runs it on mount.
 */
export function purgeRetiredLessons(
  storage: KeyedStorage | null = localStorageOrNull()
): void {
  for (const key of RETIRED_KEYS) {
    try {
      storage?.removeItem(key)
    } catch {
      // Ignored: privacy mode: there is nothing it could have kept.
    }
  }
}
