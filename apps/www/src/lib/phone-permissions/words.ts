/**
 * Settings › Permissions' words (#3908), in the person's terms: what each
 * permission lets the app do and for what, whether it is on, and where a tap
 * goes. No Android name, kind or state name reaches the screen; the words
 * test holds that.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Busy, Note, Reading, SpecialId, SwitchableId } from "./model"
import { isSpecial } from "./model"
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
  usage: {
    name: "Usage access",
    for: "Clock's phone use: how many minutes each app was open on this phone, and when, never what you did in it. Kept on this phone and on home. Turned on only in Android's settings.",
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
    for: "Putting a study reminder back after the phone restarts, and going on reading your phone use once you've turned Usage access on.",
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

/**
 * What a special access reads, said before Android's screen opens: Play's
 * prominent disclosure (User Data policy), shown in the app before any of
 * it is read. Its Play Console text is in `apps/mobile/review/policy.json`.
 */
const DISCLOSURES: Readonly<Record<SpecialId, string>> = {
  usage:
    "With usage access, this app reads which apps you had open on this phone and for how many minutes, also while the app is closed, so Clock can show where your time went. It never reads what you do inside them. What it reads is kept on this phone and on your home server, nowhere else. Continue to Android's list, find this app and turn it on.",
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
      return isSpecial(note.id)
        ? `Android's ${name.toLowerCase()} list is open: find this app, turn it on there, then come back.`
        : `Android's settings for this app are open: turn ${name.toLowerCase()} on there, then come back.`
    }
    case "disclose": {
      return DISCLOSURES[note.id]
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

/**
 * What a tap waits on, said at once over the screen while it waits (CBT1),
 * on every surface that asks through this path: Settings › Permissions and
 * the car's Bluetooth.
 */
export function waitWords(busy: Busy): string {
  const { name } = ROW_WORDS[busy.id]
  switch (busy.on) {
    case "ask": {
      return `Asking Android for “${name}”…`
    }
    case "open": {
      return isSpecial(busy.id)
        ? `Opening Android's ${name.toLowerCase()} list…`
        : "Opening Android's settings for this app…"
    }
    default: {
      return assertNever(busy.on)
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
  notNow: "Not now",
  unavailable:
    "This version of the app can't check its permissions. Android's settings for this app still show them.",
  ok: "OK",
  openSettings: "Open Android's settings",
  continue: "Continue",
  turnedOnInSettings: "Turned on in Android's settings",
  turnedOnInSettingsLead:
    "Android never asks about these. Each is turned on only in Android's own settings, and off there again.",
} as const
