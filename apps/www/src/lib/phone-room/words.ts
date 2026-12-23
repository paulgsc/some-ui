/**
 * What fills this phone, in the person's terms (#3976): one pure table, so a
 * test can hold every line to `CLAUDE.md`'s "State in the person's terms".
 * Sizes and counts arrive formatted.
 */
import type { Of, PhoneRead } from "@/lib/my-data/model"

/** Kept until its own room fills, when the oldest home has makes room. */
const CAP =
  "Those home has stay until their room is full. Then the oldest home has makes room."

/**
 * How each kind's copies home has leave this phone, as its store lets them
 * go: on their own once home has them (LG1), when its own room fills, or
 * only by the person's own act. Typed by kind, so each says its own.
 */
export const LEAVES: Readonly<Record<Of, string>> = {
  game: "Those home has leave this phone on their own.",
  jobs: "Those home has leave this phone on their own.",
  scene:
    "Those home has leave this phone on their own, but for those still in the draft of a scene not asked for yet.",
  "rust-round":
    "Those home has leave this phone on their own, a card's notes and a week's takes alike.",
  studio:
    "Idea answers and takes with no scene yet stay until their room is full. Then the oldest home has makes room.",
  soundbite:
    "Those home has stay until you keep a seventh, which replaces the one you pick, or else one this phone picks from those home has.",
  lens: CAP,
  leetype: CAP,
  hunch: CAP,
  day: CAP,
  reflection: "Those home has stay until you let them go under Reflections.",
  interview:
    "Those home has leave this phone on their own: a script read aloud at once, an answer's takes once their week has closed. Its takes between the first and the latest stay here, since home lets those recordings go as the week closes.",
}

/** A store not open since the app started, counted in the last row until it is. */
export const UNCOUNTED: Readonly<Record<PhoneRead["unread"][number], string>> =
  {
    studio:
      "Studio's project takes home doesn't have yet are counted here until you open Studio once since the app started.",
    soundbite:
      "Soundbites are counted here until you open Soundbites once since the app started.",
  }

export const PHONE_ROOM = {
  title: "What fills this phone",
  /**
   * What the figure is measured against: the app's own budget, set to the
   * room Android backs up for one app.
   */
  lead: (limit: string): string =>
    `Android backs this app up to your Google account, up to ${limit} for one app, and past that stops backing it up without saying so. So the app keeps everything on this phone under ${limit}. This is what holds that room.`,
  /** That the parts add up to the figure, and why only nearly. */
  adds: "The parts below add up to it. The phone rounds part of this figure, so the last row is close, not exact.",
  reading: "Reading what this phone holds…",
  unread: "Couldn't read what this phone holds just now.",
  /** What a pull reads again. */
  pull: "what fills this phone",
  database: {
    name: "Sessions and records",
    line: "Your study sessions, lessons and the other records the app keeps for itself. A finished session leaves this phone when you let it go: from your study list, by clearing finished sessions in Settings, Home, or when the phone is full and offers to. Opens your sessions.",
  },
  /** A kind's copies home has as well; its other places are My data's words. */
  homeToo: "Home has them too",
  /** Ones home wouldn't take: their own page tries each again where it can. */
  refused: "Each has Try again on its page, where that can help.",
  unknown: "This phone is still reading where they are.",
  other: {
    name: "Everything else",
    line: "What else the app keeps for itself, and recordings My data doesn't list, such as takes not sent yet (a week's, an interview's, a new idea's), a reflection still being saved, and Studio's project takes home has, which leave as you chose in Studio.",
  },
  /** My data's way to this page. */
  row: "What fills this phone",
  rowLine: "Everything on this phone, by what holds it",
} as const
