/**
 * CAP1 (#3792): the capture's pictures are checked for theme colours a
 * renderer wrapped. The PNGs here are built from their chunks, each row
 * with its own filter, so the reader is held to the format, not to one
 * encoder.
 */
import { deflateSync } from "node:zlib"
import { themeSources } from "@some-ui/styles/theme/sources"
import { describe, expect, it } from "vitest"

import {
  decodePng,
  WRAPPED_SHARE,
  wrappedColoursOf,
  wrappedIn,
} from "@/lib/snips/wrapped"

const u32 = (n: number): Array<number> => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
]
const chunk = (type: string, body: Array<number>): Array<number> => [
  ...u32(body.length),
  ...[...type].map((c) => c.charCodeAt(0)),
  ...body,
  0,
  0,
  0,
  0, // the CRC, which the reader does not check
]

/** Applies `filter` (0-4) to one row, as an encoder would. */
function filterRow(
  filter: number,
  row: Array<number>,
  prior: Array<number>,
  channels: number
): Array<number> {
  return row.map((v, x) => {
    const a = x >= channels ? (row[x - channels] ?? 0) : 0
    const b = prior[x] ?? 0
    const c = x >= channels ? (prior[x - channels] ?? 0) : 0
    const p = a + b - c
    const pa = Math.abs(p - a)
    const pb = Math.abs(p - b)
    const pc = Math.abs(p - c)
    const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
    const by = [0, a, b, (a + b) >> 1, paeth][filter] ?? 0
    return (v - by) & 0xff
  })
}

/** A PNG of `rows` (each RGB or RGBA bytes), row k filtered with filter k mod 5. */
function png(
  width: number,
  rows: Array<Array<number>>,
  rgba = false
): Uint8Array {
  const channels = rgba ? 4 : 3
  let prior = new Array<number>(width * channels).fill(0)
  const raw = rows.flatMap((row, k) => {
    const filter = k % 5
    const line = [filter, ...filterRow(filter, row, prior, channels)]
    prior = row
    return line
  })
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk("IHDR", [
      ...u32(width),
      ...u32(rows.length),
      8,
      rgba ? 6 : 2,
      0,
      0,
      0,
    ]),
    ...chunk("IDAT", [...deflateSync(new Uint8Array(raw))]),
    ...chunk("IEND", []),
  ])
}

const CYAN = [0, 245, 231]
const CREAM = [255, 245, 231]

describe("decodePng", () => {
  it("reads every row back through each of the five filters", () => {
    const rows = Array.from({ length: 10 }, (_, y) =>
      Array.from({ length: 4 * 3 }, (_, i) => (y * 37 + i * 11) & 0xff)
    )
    const picture = decodePng(png(4, rows))
    expect(picture?.width).toBe(4)
    expect(picture?.height).toBe(10)
    rows.forEach((row, y) =>
      row.forEach((v, i) => {
        const x = Math.floor(i / 3)
        expect(picture?.rgba[(y * 4 + x) * 4 + (i % 3)]).toBe(v)
      })
    )
  })

  it("reads RGBA, and refuses what isn't an 8-bit RGB or RGBA PNG", () => {
    const picture = decodePng(png(1, [[1, 2, 3, 4]], true))
    expect([...(picture?.rgba ?? [])]).toEqual([1, 2, 3, 4])
    expect(decodePng(new Uint8Array([1, 2, 3]))).toBeNull()
    const grey = png(1, [[9, 9, 9]])
    grey[8 + 8 + 9] = 0 // colour type 0
    expect(decodePng(grey)).toBeNull()
  })

  it("refuses a row whose filter PNG doesn't define", () => {
    const rows = [[1, 2, 3]]
    const bytes = png(1, rows)
    const good = decodePng(bytes)
    expect(good).not.toBeNull()
    // The same picture with its one row's filter byte set to 5.
    const raw = new Uint8Array([5, 1, 2, 3])
    const bad = new Uint8Array([
      ...bytes.subarray(0, 33),
      ...chunk("IDAT", [...deflateSync(raw)]),
      ...chunk("IEND", []),
    ])
    expect(decodePng(bad)).toBeNull()
  })
})

describe("wrappedColoursOf", () => {
  it("finds the cyan and the card the emulator drew in Mochi's own CSS", () => {
    const sources = themeSources()
    const colours = wrappedColoursOf([
      sources.base,
      ...Object.values(sources.themes),
    ])
    expect(colours).toContainEqual([0, 245, 231])
    expect(colours).toContainEqual([1, 253, 248])
    // Mochi's cream itself is in gamut once clamped, so it is never a finding.
    expect(colours).not.toContainEqual([255, 245, 231])
  })
})

describe("wrappedIn", () => {
  const screen = (cyan: number, of: number): Uint8Array =>
    png(of, [
      Array.from({ length: of }, (_, x) => (x < cyan ? CYAN : CREAM)).flat(),
    ])

  it("names a wrapped colour covering a real share of the picture", () => {
    const picture = decodePng(screen(60, 100))
    if (picture === null) throw new Error("unread")
    expect(wrappedIn(picture, [[0, 245, 231]])).toEqual([
      { colour: [0, 245, 231], share: 0.6 },
    ])
  })

  it("counts a pixel within 2 on every channel, and none further", () => {
    const near = decodePng(png(2, [[1, 243, 233, 3, 245, 231]]))
    if (near === null) throw new Error("unread")
    expect(wrappedIn(near, [[0, 245, 231]])).toEqual([
      { colour: [0, 245, 231], share: 0.5 },
    ])
  })

  it("names nothing in a picture drawn right, or below the share", () => {
    const right = decodePng(screen(0, 100))
    const speck = decodePng(screen(0, 1000))
    if (right === null || speck === null) throw new Error("unread")
    expect(wrappedIn(right, [[0, 245, 231]])).toEqual([])
    expect(WRAPPED_SHARE).toBeGreaterThan(0)
    const few = decodePng(screen(4, 1000))
    if (few === null) throw new Error("unread")
    expect(wrappedIn(few, [[0, 245, 231]])).toEqual([])
  })
})
