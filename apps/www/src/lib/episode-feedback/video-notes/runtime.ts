/**
 * Notes on a video file, run: owns the picked file and the address the
 * player plays it from, the kept copy (`./store`), the takes (`./takes`) and
 * the download, and steps `./model`'s state. A screen reads `getSnapshot`
 * and calls the actions; it never awaits.
 *
 * - **A video that leaves takes its takes** (C1672): every step whose video
 *   is let go (`videoLeft`) clears the desk, after the new state is stored.
 * - **A download is one at a time.** A second while one runs is ignored. Its
 *   end marks the notes it carried as downloaded only if they are still
 *   kept; and "download, then load the other" goes on to load only while
 *   the same video is still the one asked about.
 * - **The address is the runtime's**: made for each file opened and let go
 *   when another is, or when the screen leaves (`close`).
 */
import { createListeners } from "@some-ui/core-utils"
import type { ForeignOutcome } from "@some-ui/intent-kit"
import { currentTakeOf } from "@some-ui/voice-capture"
import type { PatternTake } from "@some-ui/voice-capture"

import type { Appended } from "@/lib/bounded-list"
import type { Draft } from "@/lib/episode-feedback/model"
import { keepable } from "@/lib/episode-feedback/model"

import { bundleOf, zipName, zipOf } from "./bundle"
import type { Clip } from "./bundle"
import type { FileNote, State, VideoFile, Working } from "./model"
import {
  fileNoteLine,
  fileNoteOf,
  sameVideo,
  START,
  step,
  videoLeft,
} from "./model"

/** Where a download stands. */
export type Sending =
  | { readonly kind: "idle" }
  | { readonly kind: "making" }
  | { readonly kind: "sent"; readonly count: number }
  | { readonly kind: "cancelled" }
  | { readonly kind: "failed"; readonly summary: string }

export type Snapshot = {
  readonly state: State
  /** Where the player reads the open video from; null while none is open. */
  readonly src: string | null
  readonly sending: Sending
}

/** A file the phone handed over, as far as this reads it. */
export type PickedFile = Blob & { readonly name: string }

export type VideoNotesPorts = {
  readonly store: {
    readonly read: () => Working
    readonly write: (working: Working) => boolean
    /** Keeps `next`, which adds a note to `before`; what that came to. */
    readonly keep: (before: Working, next: Working, note: FileNote) => Appended
  }
  readonly takes: {
    /** The desk's takes as the pattern lists them. */
    readonly listed: () => ReadonlyArray<PatternTake>
    /** Every take's id and kind of audio. */
    readonly clips: () => ReadonlyMap<string, Clip>
    readonly audio: (id: string) => Promise<Blob | null>
    /** Lets every take on the desk go, with its audio. */
    readonly clear: () => void
  }
  /** Hands the zip to the share sheet. */
  readonly share: (
    name: string,
    zip: Blob
  ) => Promise<ForeignOutcome<"shared" | "cancelled">>
  readonly address: {
    readonly open: (file: Blob) => string
    readonly close: (src: string) => void
  }
  readonly now: () => Date
}

export type VideoNotes = {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => Snapshot
  /** A file picked on the phone. */
  readonly pick: (file: PickedFile) => void
  /** Keeps `draft` as a note; what that came to, or null when it can't be kept. */
  readonly keep: (draft: Draft) => Appended | null
  /** Whether `draft` could be kept now, with what was said for it. */
  readonly keepable: (draft: Draft) => boolean
  /** Downloads every note, as one zip, through the share sheet. */
  readonly download: () => void
  /** Downloads the waiting notes, then loads the video asked about. */
  readonly downloadThenReplace: () => void
  /** Loads the video asked about; the notes waiting go with the old one. */
  readonly replace: () => void
  /** Keeps the old video. */
  readonly stay: () => void
  /** The screen left: the address goes. */
  readonly close: () => void
}

export function createVideoNotes(ports: VideoNotesPorts): VideoNotes {
  const listeners = createListeners()
  let state: State = { ...START, working: ports.store.read() }
  let src: string | null = null
  let sending: Sending = { kind: "idle" }
  /** The file asked about, kept until it is loaded or called off. */
  let asked: PickedFile | null = null
  let snapshot: Snapshot = { state, src, sending }

  const publish = (): void => {
    snapshot = { state, src, sending }
    listeners.notify()
  }

  const openFile = (file: Blob): void => {
    if (src !== null) ports.address.close(src)
    src = ports.address.open(file)
  }

  /**
   * Moves to `next`, storing it, and lets the takes go with a video that
   * left, but only once the phone stored that it left: a store refused
   * leaves the notes as kept, and so their takes.
   */
  const move = (next: State): void => {
    const left = videoLeft(state.working, next.working)
    const stored =
      next.working === state.working || ports.store.write(next.working)
    state = next
    if (left && stored) ports.takes.clear()
  }

  const said = (draft: Draft): string | null =>
    draft.kind === "open"
      ? (currentTakeOf(ports.takes.listed(), fileNoteLine(draft.id))?.id ??
        null)
      : null

  const send = async (): Promise<"sent" | "not"> => {
    const { working } = state
    if (working.kind === "empty" || working.notes.length === 0) return "not"
    sending = { kind: "making" }
    publish()
    const { index, files } = bundleOf(
      working.video,
      working.notes,
      ports.takes.clips()
    )
    const read = await Promise.all(
      files.map(async ({ name, take }) => {
        const audio = await ports.takes.audio(take).catch(() => {
          // Ignored: a clip the phone can't read is named by no note in the
          // index, which says so to whoever reads it.
          return null
        })
        return audio === null
          ? null
          : { name, bytes: new Uint8Array(await audio.arrayBuffer()) }
      })
    )
    const clips = read.filter((clip) => clip !== null)
    // A clip that couldn't be read is named by no note in the index.
    const heard = new Set(clips.map((clip) => clip.name))
    const indexed = {
      ...index,
      notes: index.notes.map((note) =>
        note.clip !== null && !heard.has(note.clip)
          ? { ...note, clip: null }
          : note
      ),
    }
    const zip = zipOf(indexed, clips)
    const came = await ports.share(
      zipName(working.video),
      new Blob([new Uint8Array(zip)], { type: "application/zip" })
    )
    if (came.status === "succeeded" && came.value === "shared") {
      const ids = working.notes.map((note) => note.id)
      move(step(state, { type: "downloaded", ids }))
      sending = { kind: "sent", count: ids.length }
      publish()
      return "sent"
    }
    sending =
      came.status === "failed"
        ? { kind: "failed", summary: came.error.summary }
        : { kind: "cancelled" }
    publish()
    return "not"
  }

  /** Runs `send` unless one runs; `then` after a download that went out. */
  const download = (then?: () => void): void => {
    if (sending.kind === "making") return
    send()
      .then((came) => {
        if (came === "sent") then?.()
      })
      .catch((error: unknown) => {
        sending = {
          kind: "failed",
          summary: error instanceof Error ? error.message : String(error),
        }
        publish()
      })
  }

  const replace = (): void => {
    if (state.asking === null || asked === null) return
    const file = asked
    asked = null
    move(step(state, { type: "replaced" }))
    openFile(file)
    sending = { kind: "idle" }
    publish()
  }

  return {
    subscribe: listeners.add,
    getSnapshot: () => snapshot,
    pick: (file): void => {
      const picked: VideoFile = { name: file.name, bytes: file.size }
      const next = step(state, { type: "picked", file: picked })
      if (next.asking !== null) {
        asked = file
        state = next
      } else {
        asked = null
        move(next)
        openFile(file)
        sending = { kind: "idle" }
      }
      publish()
    },
    keep: (draft): Appended | null => {
      const take = said(draft)
      if (!keepable(draft, "file", take !== null)) return null
      const note = fileNoteOf(draft, take, ports.now())
      const next = step(state, { type: "kept", note })
      const came = ports.store.keep(state.working, next.working, note)
      if (came === "kept") {
        state = next
        publish()
      }
      return came
    },
    keepable: (draft): boolean => keepable(draft, "file", said(draft) !== null),
    download: (): void => download(),
    downloadThenReplace: (): void => {
      const about = state.asking
      if (about === null) return
      download(() => {
        // Still the same video asked about: a later pick may have changed it.
        if (state.asking !== null && sameVideo(state.asking, about)) replace()
      })
    },
    replace,
    stay: (): void => {
      asked = null
      state = step(state, { type: "stayed" })
      publish()
    },
    close: (): void => {
      if (src !== null) ports.address.close(src)
      src = null
      state = { ...state, open: false }
      publish()
    },
  }
}
