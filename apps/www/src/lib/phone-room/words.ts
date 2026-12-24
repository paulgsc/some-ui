/**
 * What fills this phone, in the person's terms (#3976): one pure table, so a
 * test can hold every line to `CLAUDE.md`'s "State in the person's terms".
 * Sizes and counts arrive formatted.
 */
import type { Of, PhoneRead } from "@/lib/my-data/model"

/** Every recording but what an owner's own choice in Studio keeps (LG1, #4276). */
const ONCE_HOME_HAS =
  "Those home has leave this phone on their own, and play from home."

/** How each kind's copies home has leave this phone. Typed by kind, so each says its own. */
export const LEAVES: Readonly<Record<Of, string>> = {
  game: ONCE_HOME_HAS,
  jobs: ONCE_HOME_HAS,
  scene: ONCE_HOME_HAS,
  "rust-round": ONCE_HOME_HAS,
  studio: `${ONCE_HOME_HAS} If you chose in Studio to keep a video's takes until Drive has them, those stay until then.`,
  soundbite: ONCE_HOME_HAS,
  lens: ONCE_HOME_HAS,
  leetype: ONCE_HOME_HAS,
  hunch: ONCE_HOME_HAS,
  day: ONCE_HOME_HAS,
  reflection: ONCE_HOME_HAS,
  interview: `${ONCE_HOME_HAS} When a week closes, home lets the sound go of a question's takes between its first and its latest. What it heard in them stays.`,
}

/** A store this phone couldn't open as the app started, counted in the last row until it is. */
export const UNCOUNTED: Readonly<Record<PhoneRead["unread"][number], string>> =
  {
    studio:
      "Studio's project takes home doesn't have yet are counted here: this phone hasn't opened them yet.",
    soundbite:
      "Soundbites are counted here: this phone hasn't opened them yet.",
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
    line: "What else the app keeps for itself, and recordings My data doesn't list, such as takes not sent yet (a week's, an interview's, a new idea's), a reflection still being saved, and Studio's project takes home has, kept as you chose in Studio.",
  },
  /** My data's way to this page. */
  row: "What fills this phone",
  rowLine: "Everything on this phone, by what holds it",
} as const
