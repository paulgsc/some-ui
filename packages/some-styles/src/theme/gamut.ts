/**
 * Where an oklch colour lands in sRGB, before and after its gamut (CAP1,
 * #3792). Many theme tokens lie a little outside sRGB: a phone's Chrome
 * gamut-maps them, and a P3 screen shows them wider. A renderer that writes
 * a channel past 255 (or below 0) into a byte without clamping wraps it
 * instead: Mochi's cream, red 255.84, comes out red 0, a cyan. `wrappedSrgb`
 * names the colour such a renderer shows, so a picture can be checked for it.
 */

/** `[lightness 0..1, chroma, hue in degrees]`. */
export type Oklch = readonly [number, number, number]

/** `color`'s oklab `[L, a, b]`: its chroma and hue as two axes. */
export const toLab = ([l, c, h]: Oklch): [number, number, number] => {
  const radians = (h * Math.PI) / 180
  return [l, c * Math.cos(radians), c * Math.sin(radians)]
}

/** Linear sRGB, each channel nominally 0..1, unclamped. */
export type LinearRgb = readonly [number, number, number]

/** Three sRGB bytes. */
export type Rgb8 = readonly [number, number, number]

/** Linear sRGB of `color`, unclamped: a channel outside 0..1 is outside the gamut. */
export function oklchToLinearSrgb(color: Oklch): LinearRgb {
  const [L, A, B] = toLab(color)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** One linear channel as an sRGB byte, rounded but not clamped (sign kept). */
const byteOf = (x: number): number => {
  const v = Math.abs(x)
  const encoded = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
  return Math.round(Math.sign(x) * encoded * 255)
}

/**
 * The colour a renderer shows for `color` if it wraps each sRGB byte mod 256
 * rather than clamping it; null when every byte is in 0..255, so nothing
 * wraps.
 */
export function wrappedSrgb(color: Oklch): Rgb8 | null {
  const bytes = oklchToLinearSrgb(color).map(byteOf)
  if (bytes.every((b) => b >= 0 && b <= 255)) return null
  const wrap = (b: number): number => ((b % 256) + 256) % 256
  return [wrap(bytes[0] ?? 0), wrap(bytes[1] ?? 0), wrap(bytes[2] ?? 0)]
}
