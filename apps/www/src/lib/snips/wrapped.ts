/**
 * CAP1 (#3792): a picture the capture takes shows each theme colour as a
 * phone's Chrome draws it, never wrapped. A renderer that writes a channel
 * past 255 into a byte without clamping shows a theme token outside sRGB as
 * another colour (`wrappedSrgb`): Mochi's cream as cyan. This finds those
 * colours in a picture, so the capture fails rather than publishing them.
 * Pure: bytes in, findings out.
 */
import { inflateSync } from "node:zlib"
import type { Rgb8 } from "@some-ui/styles/theme"
import { parseOklch, wrappedSrgb } from "@some-ui/styles/theme"

/** A decoded picture: its size and its pixels, RGBA, row by row. */
export type Picture = {
  readonly width: number
  readonly height: number
  readonly rgba: Uint8Array
}

const u32 = (b: Uint8Array, at: number): number =>
  (b[at] ?? 0) * 0x1000000 +
  (((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0))

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/**
 * An 8-bit RGB or RGBA PNG, not interlaced, as the emulator's screencap and
 * Playwright write them; null for any other PNG or for bytes that aren't
 * one, which the check then names as unread rather than passing.
 */
export function decodePng(bytes: Uint8Array): Picture | null {
  if (SIGNATURE.some((v, i) => bytes[i] !== v)) return null
  let at = 8
  let width = 0
  let height = 0
  let channels = 0
  const idat: Array<Uint8Array> = []
  while (at + 8 <= bytes.length) {
    const size = u32(bytes, at)
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    const body = bytes.subarray(at + 8, at + 8 + size)
    if (type === "IHDR") {
      width = u32(body, 0)
      height = u32(body, 4)
      const depth = body[8]
      const colour = body[9]
      const interlace = body[12]
      if (depth !== 8 || interlace !== 0) return null
      channels = colour === 2 ? 3 : colour === 6 ? 4 : 0
      if (channels === 0) return null
    } else if (type === "IDAT") idat.push(body)
    else if (type === "IEND") break
    at += 12 + size
  }
  if (width === 0 || height === 0 || channels === 0) return null
  let raw: Uint8Array
  try {
    raw = inflateSync(Buffer.concat(idat))
  } catch {
    // Ignored: a stream that doesn't inflate is not a picture this reads,
    // which the caller reports as unread.
    return null
  }
  const stride = width * channels
  if (raw.length < height * (stride + 1)) return null
  const out = new Uint8Array(width * height * 4)
  let prior = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0
    // A filter PNG doesn't define: not a picture this reads.
    if (filter > 4) return null
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const row = new Uint8Array(stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? (row[x - channels] ?? 0) : 0
      const b = prior[x] ?? 0
      const c = x >= channels ? (prior[x - channels] ?? 0) : 0
      const v = line[x] ?? 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      const add =
        filter === 1
          ? a
          : filter === 2
            ? b
            : filter === 3
              ? (a + b) >> 1
              : filter === 4
                ? paeth
                : 0
      row[x] = (v + add) & 0xff
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      out[o] = row[x * channels] ?? 0
      out[o + 1] = row[x * channels + 1] ?? 0
      out[o + 2] = row[x * channels + 2] ?? 0
      out[o + 3] = channels === 4 ? (row[x * channels + 3] ?? 0) : 255
    }
    prior = row
  }
  return { width, height, rgba: out }
}

/**
 * The colour each theme token outside sRGB shows when wrapped, from the
 * themes' CSS: every `oklch()` literal in it, each colour once.
 */
export function wrappedColoursOf(css: ReadonlyArray<string>): Array<Rgb8> {
  const seen = new Map<string, Rgb8>()
  for (const text of css)
    for (const [literal] of text.matchAll(/oklch\([^()]*\)/g)) {
      let wrapped: Rgb8 | null
      try {
        wrapped = wrappedSrgb(parseOklch(literal))
      } catch {
        // Ignored: a literal built from var() or calc() isn't a colour of
        // its own; the colours it is built from are read where declared.
        continue
      }
      if (wrapped !== null) seen.set(wrapped.join(","), wrapped)
    }
  return [...seen.values()]
}

/** The share of a picture a wrapped colour may cover before it is a finding. */
export const WRAPPED_SHARE = 0.005

/** A wrapped colour found in a picture, and the share of its pixels it covers. */
export type Wrapped = { readonly colour: Rgb8; readonly share: number }

/**
 * Each of `colours` covering at least `WRAPPED_SHARE` of `picture`'s pixels,
 * counting a pixel within 2 of it on every channel (the renderer's own
 * rounding and antialiasing).
 */
export function wrappedIn(
  picture: Picture,
  colours: ReadonlyArray<Rgb8>
): Array<Wrapped> {
  // Each colour's neighbours within 2, packed, to the colours they count
  // for: one lookup a pixel, however many colours are sought.
  const near = new Map<number, Array<number>>()
  colours.forEach(([cr, cg, cb], k) => {
    for (let dr = -2; dr <= 2; dr++)
      for (let dg = -2; dg <= 2; dg++)
        for (let db = -2; db <= 2; db++) {
          const [r, g, b] = [cr + dr, cg + dg, cb + db]
          if (r < 0 || g < 0 || b < 0 || r > 255 || g > 255 || b > 255) continue
          const key = (r << 16) | (g << 8) | b
          near.set(key, [...(near.get(key) ?? []), k])
        }
  })
  const counts = new Array<number>(colours.length).fill(0)
  const { rgba } = picture
  for (let i = 0; i < rgba.length; i += 4) {
    const key =
      ((rgba[i] ?? 0) << 16) | ((rgba[i + 1] ?? 0) << 8) | (rgba[i + 2] ?? 0)
    for (const k of near.get(key) ?? []) counts[k] = (counts[k] ?? 0) + 1
  }
  const pixels = picture.width * picture.height
  return colours.flatMap((colour, k) => {
    const share = (counts[k] ?? 0) / pixels
    return share >= WRAPPED_SHARE ? [{ colour, share }] : []
  })
}
