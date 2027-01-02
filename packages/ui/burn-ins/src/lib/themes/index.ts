/**
 * Every theme a video can wear, and every season over them. A new one is one
 * more member, whole: its type leaves nothing out (`./types`).
 */

import { moonlitDusk } from "./moonlit-dusk"
import { rainyWindow } from "./rainy-window"
import { newYear, noSeason } from "./seasons"
import type { Season, VideoTheme } from "./types"

export const VIDEO_THEMES = [
  moonlitDusk,
  rainyWindow,
] as const satisfies ReadonlyArray<VideoTheme>

export const SEASONS = [
  noSeason,
  newYear,
] as const satisfies ReadonlyArray<Season>
