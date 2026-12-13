/**
 * Settings › Permissions' words (#3908), in the person's terms: what each
 * permission lets the app do and for what, whether it is on, and where a tap
 * goes. No Android name, kind or state name reaches the screen; the words
 * test holds that.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Note, Reading, SwitchableId } from "./model"
import type { PhonePermissionId } from "./table"

export type RowWords = {
  readonly name: string
  /** What it lets the app do, and which part of the app uses it. */
  readonly for: string
}

export const ROW_WORDS: Readonly<Record<PhonePermissionId, RowWords>> = {
  microphone: {
    name: "Microphone",
    for: "Recording your voice wherever the app records: soundbites, Studio's takes, Jobs and scene notes, reflections, Game day and more. What you record is kept on this phone, and copied home while the phone is paired with it.",
  },
  notifications: {
    name: "Notifications",
    for: "Study reminders, and the Jobs notices home sends when a morning run is in or a reply waits.",
  },
  nearby: {
    name: "Nearby devices",
    for: "Clock's car: seeing the Bluetooth devices this phone is paired with, and when the one you chose as your car's connects. When you were in your car is kept on this phone and on home. Asked for when you choose it in Settings › This phone.",
  },
  bluetooth: {
    name: "Bluetooth",
    for: "The same as Nearby devices, on older Android versions, where it comes with the app.",
  },
  internet: {
    name: "Internet",
    for: "Reaching home: pairing, getting lessons from home, and copying home what this phone keeps while paired.",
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
      return `Android's settings for this app are open: turn ${name.toLowerCase()} on there, then come back.`
    }
    case "offer-screen": {
      return `Android may not ask about ${name.toLowerCase()} again. You can turn it on in Android's settings for this app.`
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
    "Android asks you before the app can use these, and you can turn each off again in Android's settings.",
  installed: "Given when installed",
  installedLead:
    "Android gives the app these when it is installed, with nothing to turn on.",
  always: "Always on",
  turnOn: "Turn on",
  turningOn: "Asking…",
  unavailable:
    "This version of the app can't check its permissions. Android's settings for this app still show them.",
  ok: "OK",
  openSettings: "Open Android's settings",
} as const
