/**
 * Notes on a video file (the `file` case of episode feedback): the pure
 * state (`./model`), the strip along the timeline (`./strip`), the download
 * (`./bundle`), the kept copy (`./store`), the takes (`./takes`) and the
 * runtime over them (`./runtime`), made once on the phone here. Phone-only
 * (`build.paths.ts`).
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { shareFiles } from "@/lib/share-files"

import type { Clip } from "./bundle"
import type { VideoNotes } from "./runtime"
import { createVideoNotes } from "./runtime"
import { keepIn, readWorking, writeWorking } from "./store"
import { videoNoteTakes, videoNoteTakesDesk } from "./takes"

export * from "./model"
export * from "./strip"
export * from "./words"
export type { PickedFile, Sending, Snapshot, VideoNotes } from "./runtime"
export { playVideo } from "./player"
export { sweepVideoNoteTakes, videoNoteTakes } from "./takes"

/** Where the share sheet's zip is written, one share at a time. */
const SHARE_DIR = "video-notes"

let made: VideoNotes | null = null

/** The phone's notes on a video file. */
export function videoNotes(): VideoNotes {
  made ??= createVideoNotes({
    store: { read: readWorking, write: writeWorking, keep: keepIn },
    takes: {
      listed: () => videoNoteTakes().getSnapshot().takes,
      clips: () =>
        new Map<string, Clip>(
          videoNoteTakesDesk
            .kept()
            .map((take) => [take.id, { mimeType: take.mimeType }])
        ),
      audio: videoNoteTakesDesk.audio,
      clear: () => {
        // A clip of a note that is going may be playing: it stops with it.
        videoNoteTakes().pattern.stopPlaying()
        videoNoteTakesDesk
          .phone()
          .letGo(videoNoteTakesDesk.kept().map((take) => take.id))
      },
    },
    report: (error) =>
      reportFailure({
        port: "video notes download",
        error: toIntentError(error),
      }),
    share: (name, zip) => shareFiles(SHARE_DIR, name, [{ name, data: zip }]),
    address: {
      open: (file) => URL.createObjectURL(file),
      close: (src) => URL.revokeObjectURL(src),
    },
    now: () => new Date(),
  })
  return made
}
