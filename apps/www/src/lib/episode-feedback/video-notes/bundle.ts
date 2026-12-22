/**
 * The download of a file's notes: one zip, a cloud session's whole input.
 * Each note's clip as it was recorded, and `notes.json`, which says what
 * each note is (its moment, tags and clip) and which file it is on: a video
 * or audio (`file.kind`). Its `version` is 2 since #4125; a zip with no
 * `version` is the first shape, which named its file `video`, always one.
 * The zip stores each file as it is (audio is compressed already), through
 * `fflate` (C1671). Pure: the runtime reads the clips and hands the zip on.
 */
import { extensionOf, formatTimecode } from "@some-ui/core-utils"
import { strToU8, zipSync } from "fflate"

import type { Category } from "@/lib/episode-feedback/model"
import { CATEGORY_WORDS } from "@/lib/episode-feedback/words"

import type { FileNote, MediaFile, MediaKind } from "./model"

/** A note's clip as the desk keeps it. */
export type Clip = { readonly mimeType: string }

/** What `notes.json` says of one note. */
type IndexedNote = {
  readonly atMs: number
  /** The moment as the player shows it, e.g. `1:23`. */
  readonly at: string
  readonly tags: ReadonlyArray<Category>
  /** The tags as the screen names them. */
  readonly tagWords: ReadonlyArray<string>
  /** The clip's file in the zip; null when nothing was said, or it is gone. */
  readonly clip: string | null
  readonly recordedAt: string
}

/** `notes.json`'s shape. 1 had no `version` and a `video` in place of `file`. */
const NOTES_INDEX_VERSION = 2

export type NotesIndex = {
  readonly version: typeof NOTES_INDEX_VERSION
  readonly about: string
  readonly file: MediaFile
  readonly notes: ReadonlyArray<IndexedNote>
}

const SAID =
  "in the order of their moments. Each clip is what they said at that moment; tags, when there are any, are optional labels from a fixed set."

/** What the zip is, to the session that reads it, by what the file is. */
const ABOUT = {
  video: `Voice notes the owner made while watching this video on their phone, ${SAID} Which scene a moment falls in is not known to the phone: read it from the video's own chapters.`,
  audio: `Voice notes the owner made while listening to this audio on their phone, ${SAID} What is said at a moment is not known to the phone: read it from the audio's own script or transcript.`,
} as const satisfies Record<MediaKind, string>

/** A clip's file name: its place in the order, and its moment. */
function clipName(place: number, note: FileNote, clip: Clip): string {
  const order = String(place).padStart(2, "0")
  const moment = formatTimecode(note.atMs).replaceAll(":", "m")
  return `note-${order}-${moment}s.${extensionOf(clip.mimeType)}`
}

/**
 * The index of `notes` on `file`, and the files it names: each clip's name
 * beside the take it is read from. `clips` holds the takes that can be read.
 */
export function bundleOf(
  file: MediaFile,
  notes: ReadonlyArray<FileNote>,
  clips: ReadonlyMap<string, Clip>
): {
  readonly index: NotesIndex
  readonly files: ReadonlyArray<{
    readonly name: string
    readonly take: string
  }>
} {
  const files: Array<{ name: string; take: string }> = []
  const indexed = notes.map((note, i): IndexedNote => {
    const clip = note.take === null ? undefined : clips.get(note.take)
    let name: string | null = null
    if (clip !== undefined && note.take !== null) {
      name = clipName(i + 1, note, clip)
      files.push({ name, take: note.take })
    }
    return {
      atMs: note.atMs,
      at: formatTimecode(note.atMs),
      tags: note.tags,
      tagWords: note.tags.map((tag) => CATEGORY_WORDS[tag]),
      clip: name,
      recordedAt: note.writtenAt,
    }
  })
  return {
    index: {
      version: NOTES_INDEX_VERSION,
      about: ABOUT[file.kind],
      file,
      notes: indexed,
    },
    files,
  }
}

/** The zip's own name, after the file's. */
export const zipName = (file: MediaFile): string =>
  `${file.name.replace(/\.[^.]*$/, "") || file.kind}-notes.zip`

/** The zip of `index` as `notes.json` and each clip's bytes, stored as is. */
export function zipOf(
  index: NotesIndex,
  clips: ReadonlyArray<{ readonly name: string; readonly bytes: Uint8Array }>
): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    "notes.json": strToU8(`${JSON.stringify(index, null, 2)}\n`),
  }
  for (const { name, bytes } of clips) entries[name] = bytes
  return zipSync(entries, { level: 0 })
}
