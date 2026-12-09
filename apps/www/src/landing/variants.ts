/**
 * A slot's media in the reader's theme (C1925, #3792): each clip and still
 * may come in a light variant (drawn on Mochi) and a dark one (on Mochi
 * Night), kept beside each other under the slot's own folder
 * (`stills/android/light/09.png`, `stills/android/dark/09.png`). The page
 * shows the one the reader's theme picks: the device's setting, or the
 * picker's theme, each theme by its own `mode`. A slot with only its one
 * file, as every slot had before, shows that file in every theme.
 *
 * The variant shown is decided in CSS (`variantCss`), so the page reads
 * whole with no script. A still's two variants are both on the page, the
 * hidden one `display: none` and `loading="lazy"`, which the browser never
 * fetches. A clip is one `<video>` whose `<source>` the device's setting
 * picks; the page's script moves it to the picker's variant
 * (`enhance.ts`), since a hidden autoplaying video is fetched all the same.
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
 * Both or neither: a slot with one variant and not the other shows its own
 * file, so no theme is left with nothing.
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
  const one = at(key)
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

/**
 * The CSS that shows one variant of each slot: the device's by default, the
 * picker's theme's over it. It sets `--media-variant`, which the script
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
  const radios = (variant: MediaVariant): string =>
    themes
      .filter((t) => variantOf(t) === variant)
      .map((t) => `#${pick(t)}`)
      .join(", ")
  const picked = (variant: MediaVariant): string =>
    `:root:has(:is(${radios(variant)}):checked)`
  const vars = (variant: MediaVariant): string =>
    `--media-variant: ${variant}; --media-ground: ${grounds[variant]};`
  const hide = (variant: MediaVariant): string =>
    `[data-variant="${variant}"] { display: none; }`
  const rules = [
    `:root { ${vars("light")} }`,
    `@media (prefers-color-scheme: dark) { :root { ${vars("dark")} } }`,
  ]
  // The device's variant, while no theme is picked over it.
  for (const [device, other] of [
    ["light", "dark"],
    ["dark", "light"],
  ] as const)
    rules.push(
      `@media (prefers-color-scheme: ${device}) { ${
        radios(other) === ""
          ? `:root ${hide(other)}`
          : `:root:not(${picked(other)}) ${hide(other)}`
      } }`
    )
  // A picked theme's variant, whatever the device says.
  for (const [variant, other] of [
    ["light", "dark"],
    ["dark", "light"],
  ] as const)
    if (radios(variant) !== "")
      rules.push(
        `${picked(variant)} { ${vars(variant)} }`,
        `${picked(variant)} ${hide(other)}`
      )
  return rules.join("\n      ")
}
