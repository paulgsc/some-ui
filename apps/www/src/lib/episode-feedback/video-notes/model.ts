/**
 * Notes on a file (the `file` case of `../model`'s `NoteCase`): the owner
 * loads a video or an audio file (a podcast) a cloud session made, watches or
 * listens to it on the phone, and at a moment says what they think. The file
 * is one of `MEDIA_KINDS` (#4125): only the player's surface tells them
 * apart, and every note, take and download is the same for both. Each note
 * is that moment, what was said (a take on `./takes`' desk) and, if they
 * like, tags from feedback's fixed set.
 * The notes leave the phone only in a download (`./bundle`), and nothing goes
 * home (C1671).
 *
 * One file at a time (C1672): a different one replaces this one and its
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

/** What a file loaded is: watched, or only listened to. */
export const MEDIA_KINDS = ["video", "audio"] as const

export type MediaKind = (typeof MEDIA_KINDS)[number]

/** A file as the phone was handed it: what it is, and what tells it apart. */
const MediaFileSchema = z.object({
  kind: z.enum(MEDIA_KINDS),
  name: z.string().min(1),
  bytes: z.number().int().nonnegative(),
})

export type MediaFile = z.infer<typeof MediaFileSchema>

/** An audio file's endings, for a file the phone hands over with no type. */
const AUDIO_ENDINGS = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i

/**
 * What a picked file is, by its type, or its name's ending when the phone
 * gave no type. Anything else is a video, as every file was before #4125.
 */
export function mediaKindOf(type: string, name: string): MediaKind {
  if (type.startsWith("audio/")) return "audio"
  if (type.startsWith("video/")) return "video"
  return AUDIO_ENDINGS.test(name) ? "audio" : "video"
}

const FileNoteSchema = z.object({
  id: z.string().min(1),
  /** The moment in the file, from its start. */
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

/**
 * A copy kept before #4125 names its file `video`, with no kind: it was a
 * video. Read as one, so its notes waiting to be downloaded stay.
 */
const fromVideoOnly = (value: unknown): unknown => {
  if (typeof value !== "object" || value === null) return value
  if (!("video" in value) || "file" in value) return value
  const { video, ...rest } = value
  return typeof video === "object" && video !== null
    ? { ...rest, file: { kind: "video", ...video } }
    : value
}

/** What the phone keeps between launches: the file and its notes. */
export const WorkingSchema = z.preprocess(
  fromVideoOnly,
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("empty") }),
    z.object({
      kind: z.literal("working"),
      file: MediaFileSchema,
      /** In the order of their moments. */
      notes: z.array(FileNoteSchema),
      /** The notes the last download carried. */
      downloaded: z.array(z.string()),
    }),
  ])
)

export type Working = z.infer<typeof WorkingSchema>

export const EMPTY: Working = { kind: "empty" }

export type State = {
  readonly working: Working
  /**
   * Whether the working file is open this launch. The file itself isn't
   * kept (it is far larger than the phone's room for notes), so
   * after a relaunch the screen asks for it again by name.
   */
  readonly open: boolean
  /** A different file, picked while notes wait to be downloaded. */
  readonly asking: MediaFile | null
}

export const START: State = { working: EMPTY, open: false, asking: null }

export type Event =
  /** A file picked on the phone. */
  | { readonly type: "picked"; readonly file: MediaFile }
  | { readonly type: "kept"; readonly note: FileNote }
  /** A download carried these notes. */
  | { readonly type: "downloaded"; readonly ids: ReadonlyArray<string> }
  /** The asked replacement goes ahead: the notes waiting go with the file. */
  | { readonly type: "replaced" }
  /** The asked replacement is called off: the file stays. */
  | { readonly type: "stayed" }
  /**
   * Start over on the same file: its notes go, once every one of them was
   * downloaded and no other file is asked about. Otherwise nothing changes.
   */
  | { readonly type: "restarted" }

/** The same file: its name and size. What it is follows from it. */
export const sameFile = (a: MediaFile, b: MediaFile): boolean =>
  a.name === b.name && a.bytes === b.bytes

/** The notes no download has carried yet. */
export function waiting(working: Working): ReadonlyArray<FileNote> {
  if (working.kind === "empty") return []
  const carried = new Set(working.downloaded)
  return working.notes.filter((note) => !carried.has(note.id))
}

const fresh = (file: MediaFile): State => ({
  working: { kind: "working", file, notes: [], downloaded: [] },
  open: true,
  asking: null,
})

export function step(state: State, event: Event): State {
  const { working } = state
  switch (event.type) {
    case "picked": {
      if (working.kind === "empty") return fresh(event.file)
      if (sameFile(working.file, event.file))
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
        ? { ...fresh(working.file), open: state.open }
        : state
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * Whether going from `before` to `after` lets the desk's takes go: a file
 * replaced, kept notes or not (a draft's takes never kept are its too), or
 * the same one started over.
 */
export const takesGo = (before: Working, after: Working): boolean =>
  before.kind === "working" &&
  (after.kind === "empty" ||
    !sameFile(before.file, after.file) ||
    (before.notes.length > 0 && after.notes.length === 0))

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

/**
 * What the takes of a note on a file answer on its desk. `video-note:` from
 * before #4125, kept so the takes already on the desk stay their notes'.
 */
export const fileNoteLine = (id: string): string => `video-note:${id}`
