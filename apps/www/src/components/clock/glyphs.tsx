/**
 * Each mode's glyph in its hue (#3845, C2131, C2138): one drawing per glyph
 * id, the same for the same id. Where a mode shows away from its ring (a kept
 * window's card), `placed` adds its place's glyph as a corner mark, so
 * studying at home and a break at work read apart: glyphs compose, nothing is
 * drawn per pair. A glyph is never the only word: every one carries its
 * mode's name for a screen reader, and the legend says it.
 */
import type { JSX } from "react"
import { cn } from "@some-ui/core-utils"
import type { LucideIcon } from "lucide-react"
import {
  AlarmClock,
  Bath,
  BedDouble,
  BedSingle,
  BookOpen,
  Briefcase,
  Brush,
  CalendarClock,
  Car,
  Code,
  Coffee,
  Droplets,
  FolderGit2,
  House,
  Languages,
  MapPin,
  MessagesSquare,
  Moon,
  Shirt,
  ShoppingBag,
  Smile,
  Sunrise,
  Sunset,
  Ticket,
  Tv,
  Utensils,
  Wrench,
} from "lucide-react"

import type { Glyph, Hue } from "@/lib/clock/mode-basket"
import type { Mode, ModeTree } from "@/lib/clock/modes"
import { parentOf, placeOf } from "@/lib/clock/modes"
import { CLOCK_WORDS } from "@/lib/clock/words"

const DRAWN: Readonly<Record<Glyph, LucideIcon>> = {
  house: House,
  car: Car,
  briefcase: Briefcase,
  pin: MapPin,
  sunrise: Sunrise,
  meal: Utensils,
  book: BookOpen,
  hangul: Languages,
  code: Code,
  talk: MessagesSquare,
  repo: FolderGit2,
  screen: Tv,
  broom: Brush,
  sunset: Sunset,
  bed: BedDouble,
  tools: Wrench,
  cup: Coffee,
  calendar: CalendarClock,
  bag: ShoppingBag,
  ticket: Ticket,
  alarm: AlarmClock,
  drops: Droplets,
  shirt: Shirt,
  moon: Moon,
  smile: Smile,
  bath: Bath,
  "bed-made": BedSingle,
}

/** Each hue as its theme token's colour (a whole class each, so the build sees it). */
export const HUE_TEXT: Readonly<Record<Hue, string>> = {
  red: "text-mode-red",
  orange: "text-mode-orange",
  yellow: "text-mode-yellow",
  green: "text-mode-green",
  teal: "text-mode-teal",
  blue: "text-mode-blue",
  violet: "text-mode-violet",
}

/** A glyph in a hue, as the basket offers it: the editor's pickers and rows, which a tree doesn't name yet. */
export const BasketGlyph = ({
  glyph,
  hue,
  className,
}: {
  glyph: Glyph
  hue: Hue
  className?: string
}): JSX.Element => {
  const Drawn = DRAWN[glyph]
  return <Drawn aria-hidden className={cn(HUE_TEXT[hue], className)} />
}

export const ModeGlyph = ({
  mode,
  modes,
  placed = false,
  className,
}: {
  mode: Mode
  /** The owner's tree, which draws and names it. */
  modes: ModeTree
  /** With its place's glyph as a corner mark. */
  placed?: boolean
  className?: string
}): JSX.Element => {
  const Drawn = DRAWN[modes.glyphOf(mode)]
  const place = placeOf(mode)
  const Mark = DRAWN[modes.glyphOf(place)]
  return (
    <span
      role="img"
      aria-label={CLOCK_WORDS.dial.mode(mode, modes)}
      className={cn(
        "relative inline-flex",
        HUE_TEXT[modes.hueOf(mode)],
        className
      )}
    >
      <Drawn aria-hidden className="size-full" />
      {placed && parentOf(mode) !== null && (
        <Mark
          aria-hidden
          className={cn(
            "bg-background absolute -right-1 -bottom-1 size-1/2 rounded-full p-px",
            HUE_TEXT[modes.hueOf(place)]
          )}
        />
      )}
    </span>
  )
}
