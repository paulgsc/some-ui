/**
 * Notes on a file (#4125), opened on audio, as the phone draws it, for
 * `../file-notes-fit.spec.ts`: the real screen over the real runtime, its
 * store in memory and its file a second of generated silence, with two
 * notes kept along it.
 */
import type { JSX } from "react"
import { useState } from "react"
import type { ForeignOutcome } from "@some-ui/intent-kit"

import type { Draft } from "@/lib/episode-feedback"
import type { Working } from "@/lib/episode-feedback/video-notes"
import { createVideoNotes } from "@/lib/episode-feedback/video-notes/runtime"
import type { VideoNotes } from "@/lib/episode-feedback/video-notes/runtime"
import { STUDIO_INDEX_WORDS } from "@/lib/studio-index"
import { StudioPage } from "@/components/studio/layout"
import { VideoNotesScreen } from "@/components/studio/video-notes"

import { routed } from "./my-data"

/** A WAV of `seconds` of silence: 8 kHz, mono, 16-bit. */
function silence(seconds: number): Uint8Array<ArrayBuffer> {
  const rate = 8000
  const data = rate * seconds * 2
  const bytes = new Uint8Array(44 + data)
  const view = new DataView(bytes.buffer)
  const text = (at: number, word: string): void => {
    for (let i = 0; i < word.length; i += 1)
      view.setUint8(at + i, word.charCodeAt(i))
  }
  text(0, "RIFF")
  view.setUint32(4, 36 + data, true)
  text(8, "WAVE")
  text(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, "data")
  view.setUint32(40, data, true)
  return bytes
}

const note = (id: string, atMs: number): Draft => ({
  kind: "open",
  id,
  atMs,
  picked: ["pacing", "voice"],
  refused: null,
})

/** The runtime on a podcast's audio, `notes` kept on it. */
function onAudio(): VideoNotes {
  let stored: Working = { kind: "empty" }
  const made = createVideoNotes({
    store: {
      read: () => stored,
      write: (working) => {
        stored = working
        return true
      },
      keep: (_before, next) => {
        stored = next
        return "kept"
      },
    },
    takes: {
      listed: () => [],
      clips: () => new Map(),
      audio: () => Promise.resolve(null),
      clear: () => undefined,
    },
    report: () => undefined,
    share: (): Promise<ForeignOutcome<"shared" | "cancelled">> =>
      Promise.resolve({ status: "succeeded", value: "cancelled" }),
    address: {
      open: (file) => URL.createObjectURL(file),
      close: (src) => URL.revokeObjectURL(src),
    },
    now: () => new Date("2026-12-22T06:00:00Z"),
  })
  made.pick(
    new File([silence(1)], "a-long-podcast-episode-about-the-week.wav", {
      type: "audio/wav",
    })
  )
  made.keep(note("a", 200))
  made.keep(note("b", 700))
  return made
}

const AudioNotes = (): JSX.Element => {
  const [notes] = useState(onAudio)
  return (
    <StudioPage
      heading={STUDIO_INDEX_WORDS.videoNotes.heading}
      intro={STUDIO_INDEX_WORDS.videoNotes.intro}
      back="feedback"
    >
      <VideoNotesScreen notes={notes} />
    </StudioPage>
  )
}

export const FILE_NOTES_FIXTURES = {
  "file-notes-audio": routed(AudioNotes, "/journal/video-notes"),
}

export type FileNotesId = keyof typeof FILE_NOTES_FIXTURES
