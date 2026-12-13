/**
 * Settings › Permissions' words (#3908), in the person's terms: what each
 * permission lets the app do and for what, whether it is on, and where a tap
 * goes. No Android name, kind or state name reaches the screen; the words
 * test holds that.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Note, Reading, SwitchableId } from "./model"
import type { PhonePermissionId, PhoneScreen } from "./table"

export type RowWords = {
  readonly name: string
  /** What it lets the app do, and which part of the app uses it. */
  readonly for: string
}

export const ROW_WORDS: Readonly<Record<PhonePermissionId, RowWords>> = {
  microphone: {
    name: "Microphone",
    for: "Recording your voice: soundbites, Studio's takes and ideas, Game day, and voice reflections. What you record is kept on this phone, and at home once it is sent.",
  },
  notifications: {
    name: "Notifications",
    for: "Study reminders, and the Jobs notices home sends when a morning run is in or a reply waits.",
  },
  internet: {
    name: "Internet",
    for: "Reaching home: pairing, getting lessons from home, and sending what you choose.",
  },
  "network-state": {
    name: "Which networks the phone has",
    for: "Asking home over Wi-Fi when the phone has another network too, and getting Jobs notices set up.",
  },
  "audio-routing": {
    name: "Audio routing",
    for: "Lets a recording reach the microphone. It comes with the microphone and does nothing on its own.",
  },
  "after-restart": {
    name: "Starting after a restart",
    for: "Putting a study reminder back after the phone restarts.",
  },
  "while-asleep": {
    name: "Waking briefly",
    for: "Showing a study reminder while the phone is asleep.",
  },
  "push-delivery": {
    name: "Receiving notices from home",
    for: "Lets Google's notice service hand over a Jobs notice. Home sends one only once you turn Jobs notices on.",
  },
  "private-receivers": {
    name: "Keeping the app's messages private",
    for: "Keeps the app's own messages to itself on older Android versions. You never see it.",
  },
}

/** Where a tap goes, said before it goes there. */
const SCREEN_WORDS: Readonly<Record<PhoneScreen, string>> = {
  "app-details":
    "Opens this app's page in Android's settings: tap Permissions there.",
  "app-notifications": "Opens this app's notification settings in Android.",
  "usage-access": "Opens Android's usage access list at this app.",
}

export const screenWords = (screen: PhoneScreen): string => SCREEN_WORDS[screen]

const READING_WORDS: Readonly<Record<Reading, string>> = {
  on: "On",
  off: "Off",
  unknown: "Couldn't tell",
}

export const readingWords = (reading: Reading | undefined): string =>
  reading === undefined ? "Checking…" : READING_WORDS[reading]

export function noteWords(note: Note): string {
  const { name } = ROW_WORDS[note.id satisfies SwitchableId]
  switch (note.kind) {
    case "opened-screen": {
      return `Android won't ask about ${name.toLowerCase()} again, so it opened the app's settings instead. Turn it on there, then come back.`
    }
    case "declined": {
      return `${name} stays off. Tap Turn on again whenever you want it.`
    }
    case "failed": {
      return `Couldn't turn on ${name.toLowerCase()} from here. Try again, or turn it on in Android's settings for this app.`
    }
    default: {
      return assertNever(note)
    }
  }
}

/** Which phone the page is reading: what is on differs from phone to phone. */
export const phoneWords = (phone: string): string => `On this phone: ${phone}`

export const PERMISSIONS_WORDS = {
  asks: "Asks you",
  asksLead:
    "Android asks you before the app can use these. Each is off until you say yes.",
  installed: "Given when installed",
  installedLead:
    "Android gives the app these when it is installed, with nothing to turn on.",
  always: "Always on",
  turnOn: "Turn on",
  turningOn: "Asking…",
  unavailable:
    "This version of the app can't check its permissions. Android's settings for this app still show them.",
  ok: "OK",
} as const
