/**
 * What notes on a video file say: every word in one pure table, in the
 * person's terms, held by its test to no machinery.
 */
import { counted, formatTimecode } from "@some-ui/core-utils"

import type { StripKind } from "./strip"

/** What each colour on the strip is, by where a note's tags send it. */
export const STRIP_KIND_WORDS = {
  nextFill: "What it said",
  template: "How it looked or sounded",
  defect: "Something broken",
  untagged: "No tag",
} as const satisfies Record<StripKind, string>

const notes = (n: number): string => counted(n, "note")

export const VIDEO_NOTES_WORDS = {
  kept: "These notes stay on this phone and leave only in the zip you download. A new video replaces this one and its notes.",
  pick: "Pick a video",
  pickOther: "Load another video",
  /** After a relaunch: the notes are kept, the video isn't. */
  pickAgain: (name: string, n: number): string =>
    `Pick ${name} again to keep watching. Its ${notes(n)} are still here.`,
  none: "Load a video to watch and talk over.",
  at: (ms: number): string => `At ${formatTimecode(ms)}`,
  speak: "Speak a note",
  tags: "Tags, if you like",
  moreTags: "More tags",
  fewerTags: "Fewer tags",
  keep: "Keep the note",
  cancel: "Not now",
  watch: "Keep watching",
  keptAt: (ms: number): string => `Note kept at ${formatTimecode(ms)}.`,
  refused: {
    unwritable:
      "The phone couldn't keep this note. What you said and picked is still here; try again.",
    full: "This video already has two hundred notes, so the phone can't keep another. Download them, then start over on this video.",
    /** The desk keeps sixty takes, said again ones and unkept ones included. */
    takesFull:
      "The phone already keeps sixty takes on this video, each one said again included, so it can't keep another. Download the notes, then start over on this video.",
    /** The key to either refusal (KEY1): the download that comes first. */
    download: "Download the notes",
  },
  menu: {
    noteHere: "Speak a note here",
    back: "Back 5 seconds",
    resetZoom: "Reset zoom",
    list: "Notes on this video",
  },
  play: "Play",
  pause: "Pause",
  fullScreen: "Full screen",
  leaveFullScreen: "Leave full screen",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  /** A bar on the strip, as a screen reader says it. */
  bar: (n: number, ms: number): string =>
    `${notes(n)} from ${formatTimecode(ms)}`,
  strip: "Your notes along the video",
  list: {
    count: (n: number): string =>
      n === 0 ? "No notes yet" : `${notes(n)} on this video`,
    empty: "Pause the video and speak one.",
    waiting: (n: number): string =>
      n === 0 ? "All downloaded." : `${notes(n)} not downloaded yet.`,
    said: "Said",
    close: "Close",
  },
  download: (n: number): string => `Download all (${n})`,
  /** Once every note is downloaded: the notes and what was said go. */
  restart: "Start over on this video",
  restartLine:
    "Every note here is downloaded. Starting over lets them and what you said go from this phone, and keeps the video.",
  sending: {
    making: "Making the zip…",
    sent: (n: number, left: number): string =>
      left === 0
        ? `${notes(n)} went to the share sheet as one zip.`
        : `${notes(n)} went to the share sheet as one zip. The phone couldn't read what was said on ${notes(left)}, so ${left === 1 ? "it waits" : "they wait"} to be downloaded again.`,
    cancelled: "Nothing was downloaded.",
    /** Let go before the sheet opened (C2459): nothing went, nothing marked. */
    letGo: "Stopped. Nothing was downloaded, and every note waits as before.",
    /** Let go once the sheet had opened: the zip may have gone, unmarked. */
    mayHaveGone:
      "Stopped waiting. If you'd already picked where it goes, the zip may have gone. Every note waits to be downloaded again.",
    failed: (summary: string | null): string =>
      `Nothing was downloaded. ${summary ?? "The phone couldn't make the zip. Try again."}`,
  },
  notSaved: {
    video:
      "The phone couldn't keep the change of video, so this one stays. Try again.",
    restart: "The phone couldn't start over, so these notes stay. Try again.",
  },
  cantPlay: "The phone couldn't play this video. Try another file.",
  replace: {
    title: "Load another video?",
    body: (n: number, waiting: number): string =>
      `This video and its ${notes(n)} leave the phone when another loads. ${
        waiting === 1
          ? "One hasn't been downloaded."
          : `${waiting} haven't been downloaded.`
      }`,
    downloadFirst: (n: number): string =>
      n === 1 ? "Download this note first" : `Download these ${n} notes first`,
    letGo: "Let them go and load another",
    stay: "Keep this video",
  },
} as const
