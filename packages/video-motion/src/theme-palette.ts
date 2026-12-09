/**
 * A promo or walkthrough in one of the app's own themes (C1925, #3792): its
 * palette's ground, ink, accent and accent ink as that theme has them
 * (`--background`, `--foreground`, `--primary`, `--primary-foreground`, read
 * from `@some-ui/styles`' CSS as mark.ts reads them), and the script that
 * opens a walk's app in it. The landing's light and dark media are the same
 * scenes in Mochi and in Mochi Night; nothing here keeps a colour of its own.
 */
import type { SessionThemeId } from "@some-ui/styles/theme/registry"
import {
  getSessionTheme,
  THEME_STORAGE_KEY,
} from "@some-ui/styles/theme/registry"
import { sessionColours } from "@some-ui/styles/theme/sources"
import type { z } from "zod"

import type { PaletteSchema } from "./promo"
import type { WalkLook } from "./walk/run"

/** The palette's roles, each as the theme's own role. */
const ROLES = {
  ground: "--background",
  ink: "--foreground",
  accent: "--primary",
  accentInk: "--primary-foreground",
} as const

/** Theme `id`'s palette, refused where the theme lacks a role. */
export function themePalette(
  id: SessionThemeId
): z.infer<typeof PaletteSchema> {
  const colours = sessionColours(id, Object.values(ROLES))
  const role = (name: (typeof ROLES)[keyof typeof ROLES]): string => {
    const value = colours[name]
    if (value === undefined) throw new Error(`${id} has no ${name}`)
    return value
  }
  return {
    ground: role(ROLES.ground),
    ink: role(ROLES.ink),
    accent: role(ROLES.accent),
    accentInk: role(ROLES.accentInk),
  }
}

/**
 * The script a walk's page runs before its own, so our app opens in theme
 * `id`: the preference the app's own picker stores.
 */
export const themeScript = (id: SessionThemeId): string =>
  `localStorage.setItem(${JSON.stringify(THEME_STORAGE_KEY)}, ${JSON.stringify(id)})`

/** How a walk shows theme `id`: in its mode, and the app opened in it. */
export function walkLook(id: SessionThemeId): WalkLook {
  const mode = getSessionTheme(id)?.mode
  if (mode !== "light" && mode !== "dark")
    throw new Error(`${id} is neither light nor dark`)
  return { scheme: mode, init: [themeScript(id)] }
}
