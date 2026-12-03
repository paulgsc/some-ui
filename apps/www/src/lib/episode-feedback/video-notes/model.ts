/**
 * Notes on a video file (the `file` case of `../model`'s `NoteCase`): the
 * owner loads an MP4 a cloud session made, watches it on the phone, and at a
 * moment says what they think. Each note is that moment, what was said (a
 * take on `./takes`' desk) and, if they like, tags from feedback's fixed set.
 * The notes leave the phone only in a download (`./bundle`), and nothing goes
 * home (C1671).
 *
 * One video at a time (C1672): a different video replaces this one and its
 * notes, and the takes they name go with them. It is scratch work, not the
 * record: what is kept is the download. A replacement while notes wait to be
 * downloaded is asked first (`asking`), so the screen can offer the download.
 *
 * Pure: the runtime (`./runtime`) owns the file, its address and the desk,
 * and steps this.
 */
import { assertNever } from "@some-ui/core-utils"
import { z } from "zod"

import type { Category } from "@/lib/episode-feedback/model"
import { CATEGORIES } from "@/lib/episode-feedback/model"

/** A video file as the phone was handed it: what tells it from another. */
export const VideoFileSchema = z.object({
  name: z.string().min(1),
  bytes: z.number().int().nonnegative(),
})

export type VideoFile = z.infer<typeof VideoFileSchema>

export const FileNoteSchema = z.object({
  id: z.string().min(1),
  /** The moment in the video, from its start. */
  atMs: z.number().int().nonnegative(),
  /** Optional tags from the fixed set, in its order, each once. */
  tags: z
    .array(z.enum(CATEGORIES))
    .refine(
      (picked) =>
        CATEGORIES.filter((c) => picked.includes(c)).join() === picked.join()
    ),
  /** The take on `./takes`' desk that holds what was said, if anything. */
  take: z.string().min(1).nullable(),
  writtenAt: z.iso.datetime(),
})

export type FileNote = z.infer<typeof FileNoteSchema>

/** What the phone keeps between launches: the video and its notes. */
export const WorkingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("empty") }),
  z.object({
    kind: z.literal("working"),
    video: VideoFileSchema,
    /** In the order of their moments. */
    notes: z.array(FileNoteSchema),
    /** The notes the last download carried. */
    downloaded: z.array(z.string()),
  }),
])

export type Working = z.infer<typeof WorkingSchema>

export const EMPTY: Working = { kind: "empty" }

export type State = {
  readonly working: Working
  /**
   * Whether the working video's file is open this launch. The file itself
   * isn't kept (a video is far larger than the phone's room for notes), so
   * after a relaunch the screen asks for it again by name.
   */
  readonly open: boolean
  /** A different video, picked while notes wait to be downloaded. */
  readonly asking: VideoFile | null
}

export const START: State = { working: EMPTY, open: false, asking: null }

export type Event =
  /** A video file picked on the phone. */
  | { readonly type: "picked"; readonly file: VideoFile }
  | { readonly type: "kept"; readonly note: FileNote }
  /** A download carried these notes. */
  | { readonly type: "downloaded"; readonly ids: ReadonlyArray<string> }
  /** The asked replacement goes ahead: the notes waiting go with the video. */
  | { readonly type: "replaced" }
  /** The asked replacement is called off: the video stays. */
  | { readonly type: "stayed" }
  /**
   * Start over on the same video: its notes go, once every one of them was
   * downloaded and no other video is asked about. Otherwise nothing changes.
   */
  | { readonly type: "restarted" }

export const sameVideo = (a: VideoFile, b: VideoFile): boolean =>
  a.name === b.name && a.bytes === b.bytes

/** The notes no download has carried yet. */
export function waiting(working: Working): ReadonlyArray<FileNote> {
  if (working.kind === "empty") return []
  const carried = new Set(working.downloaded)
  return working.notes.filter((note) => !carried.has(note.id))
}

const fresh = (video: VideoFile): State => ({
  working: { kind: "working", video, notes: [], downloaded: [] },
  open: true,
  asking: null,
})

export function step(state: State, event: Event): State {
  const { working } = state
  switch (event.type) {
    case "picked": {
      if (working.kind === "empty") return fresh(event.file)
      if (sameVideo(working.video, event.file))
        return { ...state, open: true, asking: null }
      return waiting(working).length === 0
        ? fresh(event.file)
        : { ...state, asking: event.file }
    }
    case "kept": {
      if (working.kind === "empty") return state
      const notes = [
        ...working.notes.filter((note) => note.id !== event.note.id),
        event.note,
      ].sort((a, b) => a.atMs - b.atMs)
      return { ...state, working: { ...working, notes } }
    }
    case "downloaded": {
      if (working.kind === "empty") return state
      const ids = new Set(working.notes.map((note) => note.id))
      const downloaded = [
        ...new Set([...working.downloaded, ...event.ids]),
      ].filter((id) => ids.has(id))
      return { ...state, working: { ...working, downloaded } }
    }
    case "replaced": {
      return state.asking === null ? state : fresh(state.asking)
    }
    case "stayed": {
      return { ...state, asking: null }
    }
    case "restarted": {
      return working.kind === "working" &&
        state.asking === null &&
        waiting(working).length === 0
        ? { ...fresh(working.video), open: state.open }
        : state
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * Whether going from `before` to `after` let notes go: a video replaced, or
 * the same one started over. Then every take on the desk goes too, each a
 * note's or a draft's never kept.
 */
export const notesLeft = (before: Working, after: Working): boolean =>
  before.kind === "working" &&
  before.notes.length > 0 &&
  (after.kind === "empty" ||
    !sameVideo(before.video, after.video) ||
    after.notes.length === 0)

/** The note an open draft becomes, made `now`, naming `take` if one was said. */
export function fileNoteOf(
  draft: {
    readonly id: string
    readonly atMs: number
    readonly picked: ReadonlyArray<Category>
  },
  take: string | null,
  now: Date
): FileNote {
  return {
    id: draft.id,
    atMs: draft.atMs,
    tags: [...draft.picked],
    take,
    writtenAt: now.toISOString(),
  }
}

/** What the takes of a note on a video file answer on its desk. */
export const fileNoteLine = (id: string): string => `video-note:${id}`
