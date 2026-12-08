/**
 * What the landing reads of a slot's file when the site is built (C1064): a
 * PNG's size, an MP4's picture size, whether it carries sound and how long
 * it runs. Built here
 * from the boxes themselves, so the readers are held to the layout's own
 * rules rather than to one encoder's output.
 */
import { mp4HasSound, mp4Seconds, mp4Size, pngSize } from "@/landing/media"
import { describe, expect, it } from "vitest"

const u32 = (n: number): Array<number> => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
]
const text = (s: string): Array<number> => [...s].map((c) => c.charCodeAt(0))

/** One box: its size, its type and its body. */
const box = (type: string, ...body: Array<Array<number>>): Array<number> => {
  const flat = body.flat()
  return [...u32(8 + flat.length), ...text(type), ...flat]
}

/** A tkhd's matrix: the identity, or a quarter turn. */
const IDENTITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]
const QUARTER = [0, 0x10000, 0, -0x10000 >>> 0, 0, 0, 0, 0, 0x40000000]

/** A track of `handler`, its header ending in `width` x `height` (16.16 fixed). */
const trak = (
  handler: string,
  width: number,
  height: number,
  matrix: Array<number> = IDENTITY
): Array<number> =>
  box(
    "trak",
    box(
      "tkhd",
      new Array<number>(40).fill(0),
      matrix.flatMap(u32),
      u32(width * 65536),
      u32(height * 65536)
    ),
    box(
      "mdia",
      box("hdlr", u32(0), u32(0), text(handler), new Array<number>(12).fill(0))
    )
  )

const mp4 = (...tracks: Array<Array<number>>): Uint8Array =>
  new Uint8Array([
    ...box("ftyp", text("isom"), u32(0)),
    ...box("moov", box("mvhd", new Array<number>(100).fill(0)), ...tracks),
    ...box("mdat", [1, 2, 3]),
  ])

describe("mp4Size and mp4HasSound", () => {
  it("read the video track's size, whatever the track order", () => {
    const vertical = mp4(trak("soun", 0, 0), trak("vide", 1080, 1920))
    expect(mp4Size(vertical)).toEqual({ width: 1080, height: 1920 })
    expect(mp4HasSound(vertical)).toBe(true)
  })

  it("read a clip turned a quarter by the shape it shows at", () => {
    const turned = mp4(trak("vide", 1080, 1920, QUARTER))
    expect(mp4Size(turned)).toEqual({ width: 1920, height: 1080 })
  })

  it("find no sound in a clip with only a picture", () => {
    const silent = mp4(trak("vide", 1920, 1080))
    expect(mp4Size(silent)).toEqual({ width: 1920, height: 1080 })
    expect(mp4HasSound(silent)).toBe(false)
  })

  it("read nothing from a file with no picture, or that isn't an MP4", () => {
    expect(mp4Size(mp4(trak("soun", 0, 0)))).toBeNull()
    expect(mp4Size(new Uint8Array([0, 0, 0, 9, 1, 2, 3]))).toBeNull()
    expect(mp4Size(new Uint8Array())).toBeNull()
  })
})

describe("pngSize", () => {
  it("reads the size from the header", () => {
    const png = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...u32(13),
      ...text("IHDR"),
      ...u32(800),
      ...u32(600),
    ])
    expect(pngSize(png)).toEqual({ width: 800, height: 600 })
  })

  it("reads nothing from a file that isn't a PNG", () => {
    expect(pngSize(new Uint8Array(32))).toBeNull()
  })
})

describe("mp4Seconds", () => {
  /** A movie of `moov` holding only its header. */
  const movie = (mvhd: Array<number>): Uint8Array =>
    new Uint8Array([
      ...box("ftyp", text("isom"), u32(0)),
      ...box("moov", box("mvhd", mvhd)),
    ])

  it("reads a version 0 header's duration over its timescale", () => {
    // version and flags, two dates, the timescale, the duration, the rest.
    const v0 = [u32(0), u32(0), u32(0), u32(1000), u32(20200)].flat()
    expect(mp4Seconds(movie([...v0, ...new Array<number>(80).fill(0)]))).toBe(
      20.2
    )
  })

  it("reads a version 1 header's 64-bit duration", () => {
    const v1 = [
      [1, 0, 0, 0],
      u32(0),
      u32(0),
      u32(0),
      u32(0),
      u32(90000),
      u32(1),
      u32(0),
    ].flat()
    expect(mp4Seconds(movie([...v1, ...new Array<number>(80).fill(0)]))).toBe(
      0x100000000 / 90000
    )
  })

  it("reads nothing from a header that ends before its duration, says none, or is of an unknown version", () => {
    const head = [u32(0), u32(0), u32(0), u32(1000)].flat()
    // A box follows the cut header, so its duration would read the next
    // box's size (12) were the header's own end not checked.
    const cut = new Uint8Array([
      ...box("ftyp", text("isom"), u32(0)),
      ...box("moov", box("mvhd", head), box("free", u32(5000))),
    ])
    expect(mp4Seconds(cut)).toBeNull()
    const none = [...head, ...u32(0), ...new Array<number>(80).fill(0)]
    expect(mp4Seconds(movie(none))).toBeNull()
    const unknown = [
      ...head,
      ...u32(0xffffffff),
      ...new Array<number>(80).fill(0),
    ]
    expect(mp4Seconds(movie(unknown))).toBeNull()
    const v1Unknown = [
      [1, 0, 0, 0],
      u32(0),
      u32(0),
      u32(0),
      u32(0),
      u32(1000),
      u32(0xffffffff),
      u32(0xffffffff),
    ].flat()
    expect(
      mp4Seconds(movie([...v1Unknown, ...new Array<number>(80).fill(0)]))
    ).toBeNull()
    const v2 = [[2, 0, 0, 0], u32(0), u32(0), u32(1000), u32(5000)].flat()
    expect(
      mp4Seconds(movie([...v2, ...new Array<number>(80).fill(0)]))
    ).toBeNull()
  })

  it("reads nothing from a file with no header, or a timescale of 0", () => {
    expect(mp4Seconds(mp4(trak("vide", 1080, 1920)))).toBeNull()
    expect(mp4Seconds(new Uint8Array())).toBeNull()
    expect(
      mp4Seconds(movie([u32(0), u32(0), u32(0), u32(0), u32(5)].flat()))
    ).toBeNull()
  })
})
