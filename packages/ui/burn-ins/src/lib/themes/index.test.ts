import { SEASONS, VIDEO_THEMES } from "@burn-ins/lib/themes"
import { moonlitDusk } from "@burn-ins/lib/themes/moonlit-dusk"
import type { Season, VideoTheme } from "@burn-ins/lib/themes/types"
import { VIM_COLOURS } from "@burn-ins/lib/themes/types"
import { describe, expect, it } from "vitest"

const TIMES = [0, 1.7, 9.6, 57, 191.9]
const SCREEN = { x: 1220, y: 238, w: 420, h: 282 }
const along = (s: number): readonly [number, number] => [
  236 + 90 * s,
  400 + 132 * s,
]

/** Everything a theme and a season put on screen at `t`, by the part it is. */
const drawn = (
  theme: VideoTheme,
  season: Season,
  t: number
): Readonly<Record<string, string>> => ({
  still: theme.place.still(),
  moving: theme.place.moving(t),
  "moving behind a house": theme.place.moving(t, true),
  near: theme.place.near(t),
  far: theme.place.far(SCREEN),
  light: theme.place.light(10, 10, 1, theme.roots.glow, 1),
  page: theme.page.css + theme.page.furniture("the paper"),
  code: theme.code.css + theme.code.furniture("Vim"),
  lifted: theme.lifted.css + theme.lifted.tag,
  trail: theme.trail(along, 0.6, t, [theme.roots.love, theme.roots.glow]),
  pointer: season.pointer?.(theme.roots, 0.5) ?? theme.pointer.drawn,
  keys: theme.keys,
  laptop: theme.ingredient.laptop(SCREEN),
  chip: theme.ingredient.chip,
  cast: theme.cast.light + theme.cast.shadow,
  ...(season.sky === null
    ? {}
    : { sky: season.sky(0.4, theme.place.horizon, theme.roots, 70) }),
  ...(season.edge === null ? {} : { edge: season.edge(SCREEN, theme) }),
})

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string): number => {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const idsIn = (svg: string): ReadonlyArray<string> =>
  [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1] ?? "")

describe.each(VIDEO_THEMES.map((theme) => [theme.name, theme] as const))(
  "%s",
  (_, theme) => {
    describe.each(SEASONS.map((season) => [season.id, season] as const))(
      "over the season %s",
      (__, season) => {
        it.each(TIMES)("draws every part at %s s", (t) => {
          for (const [part, svg] of Object.entries(drawn(theme, season, t))) {
            expect(svg, part).not.toBe("")
            expect(svg, part).not.toMatch(/NaN|undefined|Infinity|\[object/)
          }
        })

        it("draws the same thing again at the same moment", () => {
          expect(drawn(theme, season, 9.6)).toEqual(drawn(theme, season, 9.6))
        })

        it("names no gradient or clip that it doesn't define", () => {
          const all = Object.values(drawn(theme, season, 9.6)).join("")
          const known = new Set(idsIn(all))
          const named = [...all.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])
          expect(named.filter((id) => !known.has(id ?? ""))).toEqual([])
        })
      }
    )

    it("can be read: code, page, link and caption against their ground", () => {
      const { roots, filmed, caption } = theme
      expect(contrast(roots.ink, roots.glass)).toBeGreaterThan(7)
      expect(contrast(roots.paperInk, roots.paper)).toBeGreaterThan(7)
      expect(contrast(filmed.page.link, roots.paper)).toBeGreaterThan(4.5)
      expect(
        contrast(
          caption.colours.text,
          caption.plate?.colour ?? caption.colours.stroke
        )
      ).toBeGreaterThan(7)
    })

    it("films Vim on the same ground it draws around it", () => {
      expect(theme.filmed.vim.bg0).toBe(theme.roots.glass)
      expect(theme.filmed.vim.fg0).toBe(theme.roots.ink)
      expect(new Set(Object.keys(theme.filmed.vim))).toEqual(
        new Set(VIM_COLOURS)
      )
    })

    it("brings a container to rest, and a lift all the way", () => {
      const rest = { dx: 0, dy: 0, turn: 0, scale: 1, solid: 1 }
      for (const move of [theme.moves.page, theme.moves.code]) {
        const { dx, dy, turn, scale, solid } = move(1, false)
        expect({
          dx: dx + 0,
          dy: dy + 0,
          turn: turn + 0,
          scale,
          solid,
        }).toEqual(rest)
        expect(move(0, false).solid).toBe(0)
        expect(move(0, true).solid).toBe(0)
      }
      expect(theme.moves.lift(0)).toBeCloseTo(0)
      expect(theme.moves.lift(1)).toBeCloseTo(1)
    })
  }
)

it("keeps each theme's names and drawn ids its own", () => {
  expect(new Set(VIDEO_THEMES.map((t) => t.id)).size).toBe(VIDEO_THEMES.length)
  const ids = VIDEO_THEMES.flatMap((t) => idsIn(t.place.still()))
  expect(new Set(ids).size).toBe(ids.length)
})

it("adds nothing without a season", () => {
  expect(SEASONS[0]).toEqual({
    id: "none",
    pointer: null,
    sky: null,
    edge: null,
  })
})

it("does not compile a theme that leaves a part out", () => {
  const { trail: _trail, ...rest } = moonlitDusk
  // @ts-expect-error a theme is whole: `trail` is missing
  const partial: VideoTheme = rest
  expect(partial).not.toHaveProperty("trail")
})
