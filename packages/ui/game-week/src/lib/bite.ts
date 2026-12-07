/**
 * A bite as home is told it (GW4, paulgsc/server GWB5 `SaidBite`): every
 * field set on the phone, at the moment the bite is kept, from what the
 * screen showed when talking started. Pure.
 *
 * The fields travel as the query of the voice note that carries the audio
 * (`PUT /voice-notes/:id?of=game&ref=<game>&at=<kept>&…`), so they are kept
 * with the bite as the strings home reads, and nothing on the way home has
 * to know what a bite is.
 */
import type { ScenarioId } from "@some-ui/game-scenarios"
import {
  CATALOG_VERSION,
  HALF_WORDS,
  HALVES,
  isScenarioId,
  scenarioOf,
  UNITS,
} from "@some-ui/game-scenarios"

import type { ModeId } from "./modes"
import type { BiteUnit } from "./ranked"
import { unitLine, WORDS } from "./words"

/**
 * The largest clock offset home keeps with a bite, either way (a day,
 * paulgsc/server `crates/db/voice` `MAX_OFFSET_MS`): home refuses a bite
 * carrying a larger one, so a phone whose clock is that far off sends none.
 */
const MAX_OFFSET_MS = 86_400_000

/** How the bite was said: what the person tapped to say it. */
export type BiteHow =
  | "offered"
  | "just-happened"
  | "said-first"
  | "every-scenario"

/** What the bite is about, as far as the person said. */
export type Said =
  | { readonly how: "said-first" }
  | {
      readonly how: Exclude<BiteHow, "said-first">
      readonly scenario: ScenarioId
      /** The card's live detail; empty when it had none. */
      readonly context: string
      /** Which unit it is about (#3049); none said when absent or null. */
      readonly unit?: BiteUnit | null | undefined
    }

/** What the screen showed, and how the phone stood, when talking started. */
export type BiteMoment = {
  readonly gameId: string
  /** The offer on screen, or null when there was none (away). */
  readonly seq: number | null
  /** The live strip as shown, empty when there was none. */
  readonly strip: string
  readonly watching: boolean
  readonly mode: ModeId
  /**
   * Home's clock minus the phone's, in milliseconds, as the live socket last
   * measured it; null when it never has (GW5).
   */
  readonly offsetMs: number | null
  /**
   * For a bite about a game today (`gameId` a day, GWB22): the phone's
   * offset from UTC when it was said, in minutes east; null for a game's.
   */
  readonly zone: number | null
}

/** Home's limit on the strip and the context line (`MAX_LINE_CHARS`). */
export const MAX_LINE_CHARS = 500

/** A bite kept on the phone until home holds it. */
export type KeptBite = {
  readonly id: string
  /**
   * ESPN's id for the game, or for a bite said with no game on screen, its
   * day (`day:YYYY-MM-DD`, `./day`, GWB22).
   */
  readonly gameId: string
  /** When it was kept, ISO 8601. */
  readonly at: string
  readonly contentType: string
  readonly durationMs: number
  /** The query home reads it by (`biteFields`). */
  readonly fields: Readonly<Record<string, string>>
  /**
   * Not offered home before this (milliseconds since the epoch): the
   * moments Undo, and the question of what a bite said first was about,
   * are still open.
   */
  readonly holdUntil: number
}

/** `text` as one line home keeps: control characters gone, at most 500. */
export function line(text: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what home refuses in a line
  return [...text.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")]
    .slice(0, MAX_LINE_CHARS)
    .join("")
}

/**
 * The bite's fields, by home's names: `how`, `strip`, `watching`,
 * `started`, `mode` and `catalog` always; `scenario` whenever `said` names
 * one (every bite but one said first); `seq` and `context` when there was
 * one; `unit`, and `unitSide` for a unit of one team, when it names one
 * (#3049); `offset` (home's clock minus the phone's, whole milliseconds)
 * once the live socket has measured it (GW5); `tz`, the phone's offset
 * from UTC in minutes east, for a bite about a game today (GWB22).
 */
export function biteFields(
  said: Said,
  moment: BiteMoment,
  startedAt: number
): Record<string, string> {
  const fields: Record<string, string> = { how: said.how }
  if (said.how !== "said-first") {
    fields.scenario = said.scenario
    const context = line(said.context)
    if (context !== "") fields.context = context
    if (said.unit != null) {
      fields.unit = said.unit.unit
      if (said.unit.side !== null) fields.unitSide = said.unit.side
    }
  }
  if (moment.seq !== null) fields.seq = String(moment.seq)
  fields.strip = line(moment.strip)
  fields.watching = moment.watching ? "1" : "0"
  fields.started = new Date(startedAt).toISOString()
  if (moment.offsetMs !== null && Math.abs(moment.offsetMs) <= MAX_OFFSET_MS)
    fields.offset = String(Math.round(moment.offsetMs))
  if (moment.zone !== null) fields.tz = String(moment.zone)
  fields.mode = moment.mode
  fields.catalog = String(CATALOG_VERSION)
  return fields
}

/**
 * A bite said first, once what it was about is picked after it
 * (paulgsc/server#536): the picked card's `scenario` and `context`, and
 * `how` still `said-first`. Left for later, it keeps the fields it was
 * kept with, which name no scenario.
 */
export function pickedAfter(
  picked: Said,
  moment: BiteMoment,
  startedAt: number
): Record<string, string> {
  return { ...biteFields(picked, moment, startedAt), how: "said-first" }
}

/**
 * A bite's scenario by name, as the bite's `scenario` field names it
 * (Takes' about line, TAKES20); null for an id this catalog lacks.
 */
export function scenarioName(id: string): string | null {
  return isScenarioId(id) ? scenarioOf(id).name : null
}

/**
 * A bite's unit by name, as its `unit` and `unitSide` fields name it
 * ("CHI defense"); null for a unit this catalog lacks (#3049).
 */
export function unitName(unit: string, side: string | null): string | null {
  const named = UNITS.find((each) => each === unit)
  return named === undefined ? null : unitLine({ unit: named, side })
}

/** A bite's half by name ("2nd half"); null for one this catalog lacks. */
export function halfName(half: string): string | null {
  const named = HALVES.find((each) => each === half)
  return named === undefined ? null : HALF_WORDS[named]
}

/**
 * What a bite kept on this phone was about, in one line, from its fields:
 * the clock the screen showed when it was said, its scenario (or that it was
 * said first, none picked), and its unit. Takes says more once home has
 * matched it to a play.
 */
export function biteAbout(fields: Readonly<Record<string, string>>): string {
  const clock = fields.strip?.split(" · ")[0]?.trim() ?? ""
  const scenario =
    fields.scenario === undefined
      ? WORDS.saidFirst
      : (scenarioName(fields.scenario) ?? "")
  const unit =
    fields.unit === undefined
      ? ""
      : (unitName(fields.unit, fields.unitSide ?? null) ?? "")
  return [clock, scenario, unit].filter((part) => part !== "").join(" · ")
}
