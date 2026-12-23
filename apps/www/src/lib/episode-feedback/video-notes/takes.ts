/**
 * What was said on a file's notes, on the phone: a desk of takes on
 * the take pattern (`lib/takes-desk`'s `patternDesk`), one current take per
 * note (a Redo keeps the one before as earlier, D2), its line the note's
 * (`fileNoteLine`). No lane carries this desk, so every take stays on this
 * phone and leaves only in a download (C1671). Its takes go when their
 * file does (C1672). Phone-only (`build.paths.ts`).
 */
import { patternDesk, patternPort } from "@/lib/takes-desk"

/** A note is a moment's thought: two minutes is plenty to say it. */
const MAX_MS = 120_000

/**
 * Sixty full takes are about 29 MB on the phone, as the library's forty of
 * three minutes are; the desk refuses one more until a new file clears it.
 */
export const VIDEO_NOTE_TAKES_MAX = 60

const desk = patternDesk({
  key: "some-ui:video-note-takes",
  screen: "studio.video-notes",
  from: null,
  dbName: "some-ui.video-note-takes",
  limits: { max: VIDEO_NOTE_TAKES_MAX, maxMs: MAX_MS },
})

/** Finishes letting go of audio cut short (SWP1), and lets go of a take without any. */
export const sweepVideoNoteTakes = desk.sweep

/** The desk, for the download and the wipe (`./runtime`). */
export const videoNoteTakesDesk = desk

let port: ReturnType<typeof patternPort> | null = null

/** The takes of the notes on a file, as the screen records them. */
export function videoNoteTakes(): ReturnType<typeof patternPort> {
  port ??= patternPort(desk)
  return port
}
