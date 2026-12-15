/**
 * What the owner's tree of modes says in Settings (#3965): the editor's
 * words, each icon and colour by name, and each refusal of a version in the
 * owner's words, by the names they gave, what can't be done and, where there
 * is one, the way that can. Pure, and in one table its test holds to the
 * person's terms.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Glyph, Hue } from "@/lib/clock/mode-basket"
import { RING_MAX } from "@/lib/clock/mode-basket"
import type { Refusal } from "@/lib/clock/mode-schema"
import { PRACTICES } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** Each hue, more than one of it. */
const HUES: Readonly<Record<Hue, string>> = {
  red: "reds",
  orange: "oranges",
  yellow: "yellows",
  green: "greens",
  teal: "teals",
  blue: "blues",
  violet: "violets",
}

/** Each hue by name, for whoever can't see it. */
const HUE: Readonly<Record<Hue, string>> = {
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  teal: "Teal",
  blue: "Blue",
  violet: "Violet",
}

/** Each icon by what it shows, for whoever can't see it. */
const GLYPH: Readonly<Record<Glyph, string>> = {
  house: "House",
  car: "Car",
  briefcase: "Briefcase",
  pin: "Map pin",
  sunrise: "Sunrise",
  meal: "Knife and fork",
  book: "Book",
  hangul: "Languages",
  code: "Code",
  talk: "Speech bubbles",
  repo: "Folder",
  screen: "Screen",
  broom: "Brush",
  sunset: "Sunset",
  bed: "Bed",
  tools: "Wrench",
  cup: "Cup",
  calendar: "Calendar",
  bag: "Shopping bag",
  ticket: "Ticket",
  alarm: "Alarm clock",
  drops: "Drops",
  shirt: "Shirt",
  moon: "Moon",
  smile: "Smile",
  bath: "Bath",
  "bed-made": "Made bed",
}

/** A mode by its name, or as "this mode" while it has none. */
const called = (name: string): string =>
  name.trim() === "" ? "this mode" : name

/** The most a ring holds, in words: a new `RING_MAX` is a case the compiler asks for. */
const MOST: Readonly<Record<typeof RING_MAX, string>> = { 12: "twelve" }

const practices = PRACTICES.map(CLOCK_WORDS.practice)

/** The practices by name: "TOPIK, Rust Rounds and Interview". */
const listed = `${practices.slice(0, -1).join(", ")} and ${practices.at(-1) ?? ""}`

/** The first `n` characters of `text` as a person counts them, never one cut in two. */
const first = (text: string, n: number): string =>
  Array.from(new Intl.Segmenter().segment(text), (s) => s.segment)
    .slice(0, n)
    .join("")

export const MODE_WORDS = {
  /** The editor in Clock's settings. */
  edit: {
    title: "Your modes",
    about:
      "What Clock shows on its dial and asks you about. Clock keeps every mode it has had, so a mode you no longer want is hidden, and what you did in it stays read by its name.",
    places: "Places",
    back: (name: string): string => `Back from ${called(name)}`,
    open: (name: string): string => `What's under ${called(name)}`,
    change: (name: string): string => `Change ${called(name)}`,
    /** A row of the ring: its name, and whether it is hidden. */
    row: (name: string, hidden: boolean): string =>
      `Change ${called(name)}${hidden ? ", hidden" : ""}`,
    hiddenTag: "Hidden",
    changeAbout: "Its name, icon and colour, and where it sits on its ring.",
    addAbout: "It goes at the end of the ring shown.",
    name: "Name",
    icon: "Icon",
    colour: "Colour",
    counts: "Counts as",
    earlier: "Move earlier",
    later: "Move later",
    hide: "Hide",
    show: "Show again",
    done: "Done",
    addTask: "Add a task",
    addMode: "Add a mode with tasks under it",
    add: "Add",
    cancel: "Cancel",
    firstTask: "Its first task",
    save: "Save",
    discard: "Undo my changes",
    /** Why nothing is saved when the modes changed since the screen showed them. */
    moved:
      "Your modes changed while you were editing them, maybe in another tab. Look them over, then save again.",
    /** Why nothing is saved while a version kept before is unread (C2400). */
    unread: (newer: boolean): string =>
      newer
        ? "Your modes were saved on a phone with a newer Clock. Update Clock on this phone to change them here."
        : "A version of your modes saved before breaks Clock's rules, so Clock keeps it unread and saves nothing over it.",
    saved: "Saved. Clock reads your modes this way from now on.",
    glyph: (glyph: Glyph): string => GLYPH[glyph],
    hue: (hue: Hue): string => HUE[hue],
  },
  /** Why an edit can't be saved, in one line. */
  refused: (r: Refusal): string => {
    switch (r.k) {
      case "long-name": {
        return `“${first(r.name, 12)}…” is too long a name. Make it shorter.`
      }
      case "shape": {
        return "Clock can't keep the modes as they are. Start again from the ones you have."
      }
      case "no-name": {
        return "Every mode needs a name."
      }
      case "same-hue": {
        return `${r.names[0]} and ${r.names[1]} are side by side. Two ${HUES[r.hue]} can't sit side by side.`
      }
      case "full": {
        return r.under === null
          ? `There can be at most ${MOST[RING_MAX]} places.`
          : `${r.under} holds at most ${MOST[RING_MAX]}. Hide one to make room.`
      }
      case "routine": {
        return `${r.name} is a routine, so each of its steps is a task. Add the steps one by one.`
      }
      case "practice": {
        return `${r.name} can't count as practice: only ${listed} do.`
      }
      case "empty": {
        return `${r.name} would have nothing on the dial under it. Show one of its tasks, or hide it too.`
      }
      case "kept": {
        return `${r.name} can't be taken away, since Clock keeps every mode it has had. You can hide it instead.`
      }
      case "kind": {
        return r.ring
          ? `${r.name} is a task, so it can't hold others. Add a new mode for them, and hide this one if you like.`
          : `${r.name} counts as “${CLOCK_WORDS.kind(r.was)}”, and stays so. Add a new one and hide this one.`
      }
      case "was": {
        return "What you kept before stays read as it was."
      }
      case "anchor": {
        return `Clock plans with ${r.name}, so it stays. You can rename it or change its icon.`
      }
      case "size": {
        return "That's more modes than Clock keeps in one save. Shorten some names, or add fewer."
      }
      case "basket": {
        return "These modes were saved on a phone with a newer Clock. Update Clock on this phone to read them."
      }
      default: {
        return assertNever(r)
      }
    }
  },
} as const
