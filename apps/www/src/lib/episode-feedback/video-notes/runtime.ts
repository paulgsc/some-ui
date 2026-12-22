/**
 * Notes on a file (a video or audio), run: owns the picked file and the
 * address the player plays it from, the kept copy (`./store`), the takes
 * (`./takes`) and the download, and steps `./model`'s state. A screen reads
 * `getSnapshot` and calls the actions; it never awaits.
 *
 * - **Notes that leave take their takes** (C1672): every step that lets
 *   notes go (`takesGo`: a file replaced, or started over) clears the
 *   desk, once the new state is stored. A store refused changes nothing.
 * - **A download is one at a time.** A second while one runs is ignored. Its
 *   end marks the notes it carried as downloaded only if they are still
 *   kept; and "download, then load the other" goes on to load only while
 *   the same file is still the one asked about.
 * - **The address is the runtime's**: made for each file opened and let go
 *   when another is, or when the screen leaves (`close`).
 */
import { createListeners } from "@some-ui/core-utils"
import type { ForeignOutcome } from "@some-ui/intent-kit"
import { currentTakeOf } from "@some-ui/voice-capture"
import type { PatternTake } from "@some-ui/voice-capture"

import type { ShareWait } from "@/lib/share-files"

import type { Appended } from "@/lib/bounded-list"
import type { Draft } from "@/lib/episode-feedback/model"
import { keepable } from "@/lib/episode-feedback/model"

import { bundleOf, zipName, zipOf } from "./bundle"
import type { Clip } from "./bundle"
import type { FileNote, MediaFile, State, Working } from "./model"
import {
  fileNoteLine,
  fileNoteOf,
  mediaKindOf,
  sameFile,
  START,
  step,
  takesGo,
  waiting,
} from "./model"

/** A change the phone couldn't store: of file, or starting over on it. */
type Refused = "file" | "restart"

/** Where a download stands. */
export type Sending =
  | { readonly kind: "idle" }
  /**
   * `sheetOpened`: Android's sheet has opened (C2459); `behind`: it waits
   * for an earlier share's sheet to close first (SHR1).
   */
  | {
      readonly kind: "making"
      readonly sheetOpened: boolean
      readonly behind: boolean
    }
  /** `left`: notes whose clip couldn't be read, still waiting. */
  | { readonly kind: "sent"; readonly count: number; readonly left: number }
  | { readonly kind: "cancelled" }
  /**
   * The person let the download go (WT1, C2459): no note is marked
   * downloaded; `mayHaveGone` once the sheet had opened.
   */
  | { readonly kind: "letGo"; readonly mayHaveGone: boolean }
  /** `summary` in the person's terms, from the share sheet; null when the zip couldn't be made. */
  | { readonly kind: "failed"; readonly summary: string | null }

type Snapshot = {
  readonly state: State
  /** Where the player reads the open file from; null while none is open. */
  readonly src: string | null
  readonly sending: Sending
  /** What the phone couldn't store last, so nothing changed; null when it could. */
  readonly refused: Refused | null
}

/** A file the phone handed over, as far as this reads it. */
export type PickedFile = Blob & { readonly name: string }

/** What `file` is, as the model keeps it. */
const mediaFileOf = (file: PickedFile): MediaFile => ({
  kind: mediaKindOf(file.type, file.name),
  name: file.name,
  bytes: file.size,
})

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
    /** Lets every take on the desk go, with its audio, stopping one playing. */
    readonly clear: () => void
  }
  /** Where a failure goes: logged, never shown. */
  readonly report: (error: unknown) => void
  /** Hands the zip to the share sheet; `wait` lets it go (C2459). */
  readonly share: (
    name: string,
    zip: Blob,
    wait: ShareWait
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
  /**
   * Stops waiting on the download under way (WT1, C2459): nothing is
   * marked downloaded, and its late answer is dropped.
   */
  readonly letGoDownload: () => void
  /** Downloads the waiting notes, then loads the file asked about. */
  readonly downloadThenReplace: () => void
  /** Loads the file asked about; the notes waiting go with the old one. */
  readonly replace: () => void
  /** Keeps the old file. */
  readonly stay: () => void
  /** Starts over once every note is downloaded: notes and takes go. */
  readonly restart: () => void
  /** The screen left: the address goes. */
  readonly close: () => void
}

export function createVideoNotes(ports: VideoNotesPorts): VideoNotes {
  const listeners = createListeners()
  let state: State = { ...START, working: ports.store.read() }
  let src: string | null = null
  let sending: Sending = { kind: "idle" }
  /** The download under way's way out, null while none is. */
  let sendingStop: AbortController | null = null
  /** The file asked about, kept until it is loaded or called off. */
  let asked: PickedFile | null = null
  let refused: Refused | null = null
  let snapshot: Snapshot = { state, src, sending, refused }

  const publish = (): void => {
    snapshot = { state, src, sending, refused }
    listeners.notify()
  }

  const openFile = (file: Blob): void => {
    if (src !== null) ports.address.close(src)
    src = ports.address.open(file)
  }

  /**
   * Moves to `next` once the phone stored it, and lets the takes go with
   * notes that left. A store refused changes nothing, screen or takes, and
   * is said as `change` when there is one to say; says whether it moved.
   */
  const move = (next: State, change: Refused | null): boolean => {
    const left = takesGo(state.working, next.working)
    const stored =
      next.working === state.working || ports.store.write(next.working)
    refused = stored ? null : change
    if (!stored) return false
    state = next
    if (left) ports.takes.clear()
    return true
  }

  /** Moves to `next` and plays `file`, once the phone stored it. */
  const load = (next: State, file: Blob): void => {
    if (!move(next, "file")) return
    asked = null
    openFile(file)
  }

  const said = (draft: Draft): string | null =>
    draft.kind === "open"
      ? (currentTakeOf(ports.takes.listed(), fileNoteLine(draft.id))?.id ??
        null)
      : null

  const send = async (): Promise<"sent" | "not"> => {
    const { working } = state
    if (working.kind === "empty" || working.notes.length === 0) return "not"
    const controller = new AbortController()
    sendingStop = controller
    const { signal } = controller
    // Read fresh after each wait: a let go can land during any of them.
    const letGo = (): boolean => signal.aborted
    sending = { kind: "making", sheetOpened: false, behind: false }
    publish()
    const { index, files } = bundleOf(
      working.file,
      working.notes,
      ports.takes.clips()
    )
    const read = await Promise.all(
      files.map(async ({ name, take }) => {
        try {
          const audio = await ports.takes.audio(take)
          return audio === null
            ? null
            : { name, bytes: new Uint8Array(await audio.arrayBuffer()) }
        } catch (error) {
          // A clip the phone can't read is named by no note in the index.
          ports.report(error)
          return null
        }
      })
    )
    const clips = read.filter((clip) => clip !== null)
    const heard = new Set(clips.map((clip) => clip.name))
    // A take the phone holds but couldn't read: its note isn't carried.
    const unread = new Set(
      files.filter(({ name }) => !heard.has(name)).map(({ take }) => take)
    )
    const indexed = {
      ...index,
      notes: index.notes.map((note) =>
        note.clip !== null && !heard.has(note.clip)
          ? { ...note, clip: null }
          : note
      ),
    }
    // Let go while the clips were read: no sheet, and nothing said again.
    if (letGo()) return "not"
    const zip = zipOf(indexed, clips)
    const came = await ports.share(
      zipName(working.file),
      new Blob([new Uint8Array(zip)], { type: "application/zip" }),
      {
        signal,
        onSheet: () => {
          // A let-go download's sheet never speaks for a later one.
          if (letGo() || sending.kind !== "making") return
          sending = { kind: "making", sheetOpened: true, behind: false }
          publish()
        },
        onBehind: () => {
          if (letGo() || sending.kind !== "making") return
          sending = { ...sending, behind: true }
          publish()
        },
      }
    )
    // Let go: what it came to is not said, and nothing is marked (C2459).
    if (letGo()) return "not"
    sendingStop = null
    if (came.status === "succeeded" && came.value === "shared") {
      const ids = working.notes
        .filter((note) => note.take === null || !unread.has(note.take))
        .map((note) => note.id)
      // Only the notes the zip carried are marked, so one whose clip was
      // left out still waits and is never let go unasked. A mark the phone
      // couldn't store leaves them waiting too, offered again.
      move(step(state, { type: "downloaded", ids }), null)
      sending = {
        kind: "sent",
        count: ids.length,
        left: working.notes.length - ids.length,
      }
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
    // This download's way out, so only its own failure speaks for it.
    const run = send()
    const mine = sendingStop
    run
      .then((came) => {
        if (came === "sent") then?.()
      })
      .catch((error: unknown) => {
        ports.report(error)
        // A download let go of already said so; its late failure doesn't,
        // nor does it speak for a newer one.
        // Only a let-go download's failure is dropped: one that threw after
        // its own answer still ends in words, and frees Download all.
        if (mine === null || mine.signal.aborted || sending.kind !== "making")
          return
        sendingStop = null
        sending = { kind: "failed", summary: null }
        publish()
      })
  }

  const letGoDownload = (): void => {
    if (sending.kind !== "making" || sendingStop === null) return
    const controller = sendingStop
    sendingStop = null
    sending = { kind: "letGo", mayHaveGone: sending.sheetOpened }
    publish()
    controller.abort()
  }

  const replace = (): void => {
    if (state.asking === null || asked === null) return
    load(step(state, { type: "replaced" }), asked)
    publish()
  }

  return {
    subscribe: listeners.add,
    getSnapshot: () => snapshot,
    pick: (file): void => {
      const next = step(state, { type: "picked", file: mediaFileOf(file) })
      refused = null
      if (next.asking === null) load(next, file)
      else {
        asked = file
        state = next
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
    letGoDownload,
    downloadThenReplace: (): void => {
      const about = state.asking
      if (about === null) return
      download(() => {
        // Still the same file asked about (a later pick may have changed
        // it), and every note went in the zip: one kept while it was made
        // still waits, so the question stays.
        if (
          state.asking !== null &&
          sameFile(state.asking, about) &&
          waiting(state.working).length === 0
        )
          replace()
      })
    },
    replace,
    restart: (): void => {
      const next = step(state, { type: "restarted" })
      if (next === state) return
      move(next, "restart")
      publish()
    },
    stay: (): void => {
      asked = null
      refused = null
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
