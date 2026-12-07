/**
 * The phone's copy of the video being worked on and its notes, in
 * `localStorage` through core-utils' `openKept`/`writeKept`: a value it can't
 * read whole is copied aside, never written over. At most `VIDEO_NOTES_MAX`
 * notes: one more is refused, and the screen says so.
 */
import {
  localStorageOrNull,
  openKept,
  readJson,
  writeKept,
} from "@some-ui/core-utils"

import type { Appended } from "@/lib/bounded-list"

import type { FileNote, Working } from "./model"
import { EMPTY, WorkingSchema } from "./model"

const KEY = "some-ui:video-notes"

/** Notes are a few hundred bytes: two hundred on one video is ample room. */
export const VIDEO_NOTES_MAX = 200

const read = readJson((value: unknown): Working | null => {
  const parsed = WorkingSchema.safeParse(value)
  return parsed.success ? parsed.data : null
})

export const readWorking = (): Working =>
  openKept(localStorageOrNull(), KEY, read, EMPTY).value

/** Writes `working`; says whether the phone stored it. */
export const writeWorking = (working: Working): boolean =>
  writeKept(localStorageOrNull(), KEY, working, read)

/**
 * What keeping `note` on `working` would come to: `full` past the cap, the
 * write's own outcome otherwise. `next` is what is stored when it is kept.
 */
export function keepIn(
  working: Working,
  next: Working,
  note: FileNote
): Appended {
  if (working.kind === "working") {
    const has = working.notes.some((each) => each.id === note.id)
    if (!has && working.notes.length >= VIDEO_NOTES_MAX) return "full"
  }
  return writeWorking(next) ? "kept" : "unwritable"
}
