/**
 * A slot's media in the reader's theme (C1925, #3792): each clip and still
 * may come in a light variant (drawn on Mochi) and a dark one (on Mochi
 * Night), kept beside each other under the slot's own folder
 * (`stills/android/light/09.png`, `stills/android/dark/09.png`). The page
 * shows the one the reader's theme picks: the device's setting, or the
 * picker's theme, each theme by its own `mode`. A slot with only its one
 * file, as every slot had before, shows that file in every theme.
 *
 * A slot is one element either way, whose sources the device's setting
 * picks (a `<picture>`'s, a `<video>`'s), so the browser fetches only the
 * variant it shows, with or without script (C1926): a hidden image is
 * fetched when scripting is off, lazy or not, and a hidden autoplaying
 * video always. The CSS says which variant the theme shows
 * (`variantCss`), and the page's script moves each slot to it when a
 * picked theme differs from the device (`enhance.ts`).
 * Pure: keys and themes in, keys, CSS and choices out.
 */
import type { LandingTheme } from "./themes.ts"

/** The variants a slot's media may come in. */
export const MEDIA_VARIANTS = ["light", "dark"] as const
export type MediaVariant = (typeof MEDIA_VARIANTS)[number]

/** A variant's key: its folder, `light/` or `dark/`, before the file's name. */
export function variantKey(key: string, variant: MediaVariant): string {
  const cut = key.lastIndexOf("/") + 1
  return `${key.slice(0, cut)}${variant}/${key.slice(cut)}`
}

/** Every key the build looks for a slot's media under: its own, and each variant's. */
export const slotKeys = (key: string): ReadonlyArray<string> => [
  key,
  ...MEDIA_VARIANTS.map((v) => variantKey(key, v)),
]

/** One file of a slot's media, as the build carries it. */
export type Shown<A> = { readonly key: string; readonly asset: A }

/**
 * A slot's media as the page shows it: its one file, or both its variants.
 * A slot with one variant and not the other shows its own file, or, with
 * none of its own (a producer whose other leg failed), the variant it has,
 * so no theme is left with nothing.
 */
export type Themed<A> =
  | ({ readonly kind: "one" } & Shown<A>)
  | {
      readonly kind: "pair"
      readonly light: Shown<A>
      readonly dark: Shown<A>
    }

/** A slot's media from what the build carries (null: a file it can't show), or undefined. */
export function themedOf<A>(
  media: ReadonlyMap<string, A | null>,
  key: string
): Themed<A> | undefined {
  const at = (k: string): Shown<A> | undefined => {
    const asset = media.get(k)
    return asset == null ? undefined : { key: k, asset }
  }
  const light = at(variantKey(key, "light"))
  const dark = at(variantKey(key, "dark"))
  if (light !== undefined && dark !== undefined)
    return { kind: "pair", light, dark }
  const one = at(key) ?? light ?? dark
  return one === undefined ? undefined : { kind: "one", ...one }
}

/** The file whose facts (its size, its length) stand for the slot: its own, or its light variant's. */
export const leadOf = <A>(themed: Themed<A>): Shown<A> =>
  themed.kind === "one" ? themed : themed.light

/** The variant a theme shows: its own mode. */
const variantOf = (theme: LandingTheme): MediaVariant => theme.mode

/** What the page's CSS says is shown, as the script reads `--media-variant`. */
export const variantNamed = (value: string): MediaVariant =>
  value.trim() === "dark" ? "dark" : "light"

/** The media query that picks a variant's source on the device's own setting. */
export const DEVICE_QUERY: Readonly<Record<MediaVariant, string>> = {
  light: "(prefers-color-scheme: light)",
  dark: "(prefers-color-scheme: dark)",
}

/**
 * The CSS that says which variant the theme shows: the device's by default,
 * the picker's theme's over it. It sets `--media-variant`, which the script
 * reads, and `--media-ground`, the ground the shown variant was drawn on
 * (the theme's own background), which fills any room a card leaves around
 * its picture. `pick` names a theme's radio; `grounds` is each variant's
 * ground.
 */
export function variantCss(
  themes: ReadonlyArray<LandingTheme>,
  pick: (theme: LandingTheme) => string,
  grounds: Readonly<Record<MediaVariant, string>>
): string {
  const vars = (variant: MediaVariant): string =>
    `--media-variant: ${variant}; --media-ground: ${grounds[variant]};`
  return [
    `:root { ${vars("light")} }`,
    `@media ${DEVICE_QUERY.dark} { :root { ${vars("dark")} } }`,
    ...MEDIA_VARIANTS.flatMap((variant) => {
      const radios = themes
        .filter((t) => variantOf(t) === variant)
        .map((t) => `#${pick(t)}`)
      return radios.length === 0
        ? []
        : [`:root:has(:is(${radios.join(", ")}):checked) { ${vars(variant)} }`]
    }),
  ].join("\n      ")
}
