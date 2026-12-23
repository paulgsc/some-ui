/**
 * What notes on a file say: every word in one pure table, in the person's
 * terms, held by its test to no machinery. A line about the file loaded
 * takes its kind (`MediaKind`): a video is watched, audio listened to. Audio
 * is never "a recording", which in Studio is a take's (ST34, C2681).
 */
import { counted, formatTimecode } from "@some-ui/core-utils"

import type { MediaKind } from "./model"
import type { StripKind } from "./strip"

/** What each colour on the strip is, by where a note's tags send it. */
export const STRIP_KIND_WORDS = {
  nextFill: "What it said",
  template: "How it looked or sounded",
  defect: "Something broken",
  untagged: "No tag",
} as const satisfies Record<StripKind, string>

const notes = (n: number): string => counted(n, "note")

/** What each kind of file is called, and what is done with it. */
const MEDIA = {
  video: { noun: "video", doing: "watching" },
  audio: { noun: "audio", doing: "listening" },
} as const satisfies Record<MediaKind, { noun: string; doing: string }>

const noun = (kind: MediaKind): string => MEDIA[kind].noun

export const VIDEO_NOTES_WORDS = {
  kept: "These notes stay on this phone and leave only in the zip you download. A new video or audio file replaces this one and its notes.",
  pick: "Pick a video or an audio file",
  pickOther: "Load another video or audio file",
  /** After a relaunch: the notes are kept, the file isn't. */
  pickAgain: (name: string, n: number, kind: MediaKind): string =>
    `Pick ${name} again to keep ${MEDIA[kind].doing}. Its ${notes(n)} are still here.`,
  none: "Load a video or an audio file to watch or listen to, and talk over it.",
  at: (ms: number): string => `At ${formatTimecode(ms)}`,
  /** Why the file stays put while a note is open (NM1), and how to move it. */
  held: (kind: MediaKind): string =>
    `The moment stays here until you keep the note, tap Not now or keep ${MEDIA[kind].doing}.`,
  speak: "Speak a note",
  tags: "Tags, if you like",
  moreTags: "More tags",
  fewerTags: "Fewer tags",
  keep: "Keep the note",
  cancel: "Not now",
  /** The way back to the file from a pause. */
  goOn: (kind: MediaKind): string => `Keep ${MEDIA[kind].doing}`,
  keptAt: (ms: number): string => `Note kept at ${formatTimecode(ms)}.`,
  refused: {
    unwritable:
      "The phone couldn't keep this note. What you said and picked is still here; try again.",
    full: (kind: MediaKind): string =>
      `This ${noun(kind)} already has two hundred notes, so the phone can't keep another. Download them, then start over on this ${noun(kind)}.`,
    /** The desk keeps sixty takes, said again ones and unkept ones included. */
    takesFull: (kind: MediaKind): string =>
      `The phone already keeps sixty takes on this ${noun(kind)}, each one said again included, so it can't keep another. Download the notes, then start over on this ${noun(kind)}.`,
    /** The key to either refusal (KEY1): the download that comes first. */
    download: "Download the notes",
  },
  menu: {
    noteHere: "Speak a note here",
    back: "Back 5 seconds",
    resetZoom: "Reset zoom",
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
  strip: (kind: MediaKind): string => `Your notes along the ${noun(kind)}`,
  list: {
    count: (n: number, kind: MediaKind): string =>
      n === 0 ? "No notes yet" : `${notes(n)} on this ${noun(kind)}`,
    empty: (kind: MediaKind): string =>
      `Pause the ${noun(kind)} and speak one.`,
    waiting: (n: number): string =>
      n === 0 ? "All downloaded." : `${notes(n)} not downloaded yet.`,
    said: "Said",
    close: "Close",
  },
  download: (n: number): string => `Download all (${n})`,
  /** Once every note is downloaded: the notes and what was said go. */
  restart: (kind: MediaKind): string => `Start over on this ${noun(kind)}`,
  restartLine: (kind: MediaKind): string =>
    `Every note here is downloaded. Starting over lets them and what you said go from this phone, and keeps the ${noun(kind)}.`,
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
      "Stopped waiting. If you'd already picked where it goes, the zip may have gone. No note is marked downloaded.",
    failed: (summary: string | null): string =>
      `Nothing was downloaded. ${summary ?? "The phone couldn't make the zip. Try again."}`,
  },
  notSaved: {
    /** `kind`: the file loaded before, null when none was. */
    file: (kind: MediaKind | null): string =>
      kind === null
        ? "The phone couldn't keep this file. Try again."
        : `The phone couldn't keep the change, so this ${noun(kind)} stays. Try again.`,
    restart: (): string =>
      "The phone couldn't start over, so these notes stay. Try again.",
  },
  cantPlay: (kind: MediaKind): string =>
    `The phone couldn't play this ${noun(kind)}. Try another file.`,
  replace: {
    /** `kind`: the file picked, asked about. */
    title: (kind: MediaKind): string => `Load this ${noun(kind)} instead?`,
    /** `kind`: the file loaded now, whose notes would go. */
    body: (n: number, waiting: number, kind: MediaKind): string =>
      `This ${noun(kind)} and its ${notes(n)} leave the phone when another loads. ${
        waiting === 1
          ? "One hasn't been downloaded."
          : `${waiting} haven't been downloaded.`
      }`,
    downloadFirst: (n: number): string =>
      n === 1 ? "Download this note first" : `Download these ${n} notes first`,
    letGo: "Let them go and load another",
    stay: (kind: MediaKind): string => `Keep this ${noun(kind)}`,
  },
} as const
