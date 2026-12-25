import {
  BT709,
  duckExpr,
  panExpr,
  planAssembly,
  planBed,
  planJoin,
  planMix,
  planSegment,
  planVoice,
  readLoudness,
  TO_VIDEO,
} from "@video-render/plan"
import type { Assembly, Facts, Mix, Scene } from "@video-render/plan"
import { resolve } from "@video-render/resolve"
import { cutList, MOTIONS, series, shot, SUM } from "@video-render/testing"
import { place } from "@video-render/timing"
import { TRANSITIONS } from "@video-render/vocabulary"
import type { Background, MotionKind } from "@video-render/vocabulary"
import { describe, expect, it } from "vitest"

const FACTS: Facts = new Map([
  ["captures/walk.mp4", { width: 824, height: 1830, durationMs: 60_000 }],
  ["captures/wide.mp4", { width: 1280, height: 720, durationMs: 60_000 }],
  ["captures/still.png", { width: 640, height: 480, durationMs: 0 }],
])

const PLACED = {
  id: "S1",
  cut: undefined,
  startFrame: 0,
  frames: 60,
  overlapFrames: 0,
}

function scene(over: Parameters<typeof shot>[1]): Scene {
  const r = resolve(cutList([shot("S1", over)], { look: "plain" }), series())
  const s = r.ok ? r.value.shots[0] : undefined
  if (!s) throw new Error("fixture")
  return { shot: s, placed: PLACED }
}

const graph = (s: Scene): string => {
  const args = planSegment(s, series(), FACTS, "out.mkv").args
  return args[args.indexOf("-filter_complex") + 1] ?? ""
}

/** What each motion leaves in a scene's filters. */
const DRAWN: ReadonlyArray<[MotionKind, string]> = [
  ["still", "crop=824:1230:0:'0'"],
  ["push-in", "(1+0.1*min(t/2,1))"],
  ["pull-out", "(1+0.1*(1-min(t/2,1)))"],
  ["pan", "if(lt(t,0),0,if(lt(t,0.8),"],
  ["punch-in", "max(1,1+0.2*min(max((t-0.3)/0.15,0),1)-0.2*"],
  ["freeze", "trim=duration=0.500000"],
]

const ZOOMS: ReadonlyArray<MotionKind> = ["push-in", "pull-out", "punch-in"]

describe("planSegment", () => {
  it.each(DRAWN)("draws %s", (kind, expected) => {
    const g = graph(scene({ overrides: { motion: MOTIONS[kind] } }))
    expect(g).toContain(expected)
    // Only a zoom scales per frame.
    expect(g.includes("eval=frame")).toBe(ZOOMS.includes(kind))
  })

  it("holds the first frame for a freeze at the start", () => {
    expect(
      graph(scene({ overrides: { motion: { kind: "freeze", atMs: 0 } } }))
    ).toContain("[0:v]trim=end_frame=1,setpts=PTS-STARTPTS,tpad=")
  })

  it("zooms about the window's centre", () => {
    const z = "(1+0.1*min(t/2,1))"
    expect(
      graph(scene({ overrides: { motion: MOTIONS["push-in"] } }))
    ).toContain(
      `crop=972:1450:x='(2*trunc(972*${z}/2)-972)/2':y='(2*trunc(1450*${z}/2)-1450)/2'`
    )
  })

  it("crops a source wider than the window at its sides, unstretched", () => {
    const g = graph(
      scene({
        picture: {
          kind: "capture",
          source: "captures/wide.mp4",
          inMs: 0,
          speed: 1,
          cssWidth: 1280,
          framing: { mode: "crop", zoom: 1, x: 0, y: 0 },
          taps: [],
        },
      })
    )
    // 482 by 720 is the window's shape (972 by 1450) at the source's height.
    expect(g).toContain("crop=482:720:0:'0'")
  })

  it.each<[Background, string]>([
    [{ kind: "as-captured" }, "color=c=#111821:s=1080x1920:r=30"],
    [{ kind: "blurred" }, "split=2[src][blur]"],
    [
      { kind: "image", image: { file: "kit/bg.png", sha256: SUM } },
      "force_original_aspect_ratio=increase",
    ],
  ])("puts %o behind the picture", (background, expected) => {
    const { args } = planSegment(
      scene({ overrides: { background } }),
      series(),
      FACTS,
      "out.mkv"
    )
    expect(args.join(" ")).toContain(expected)
  })

  it("fits a still inside the window and centres it", () => {
    expect(
      graph(scene({ picture: { kind: "still", source: "captures/still.png" } }))
    ).toContain(
      "scale=972:730:flags=lanczos,setsar=1[pic];[bg][pic]overlay=x=54:y=610"
    )
  })

  it("cuts a still to its content before it fits it", () => {
    const content = { x: 40, y: 30, width: 320, height: 240 }
    expect(
      graph(
        scene({
          picture: { kind: "still", source: "captures/still.png", content },
        })
      )
    ).toContain("[src]crop=320:240:40:30,scale=")
  })

  it("refuses a still whose content runs outside its file", () => {
    const content = { x: 400, y: 0, width: 320, height: 240 }
    expect(() =>
      graph(
        scene({
          picture: { kind: "still", source: "captures/still.png", content },
        })
      )
    ).toThrow("S1: its content runs outside captures/still.png (640x480)")
  })

  it("fits a picture in the window its series gives the scene's layout", () => {
    const framed = series({
      windows: { cards: { x: 100, y: 120, width: 640, height: 480 } },
    })
    const s = scene({
      picture: { kind: "still", source: "captures/still.png" },
    })
    const args = planSegment(s, framed, FACTS, "out.mkv").args
    expect(args[args.indexOf("-filter_complex") + 1]).toContain(
      "scale=640:480:flags=lanczos,setsar=1[pic];[bg][pic]overlay=x=100:y=120"
    )
  })
})

describe("planAssembly", () => {
  function assembly(over: Partial<Assembly> = {}): Assembly {
    const shots = TRANSITIONS.map((t, i) =>
      shot(`S${i}`, i === 0 ? {} : { overrides: { transitionIn: t } })
    )
    const r = resolve(cutList(shots), series())
    if (!r.ok) throw new Error(r.problems.join("\n"))
    const p = place(
      r.value.shots.map((s) => ({
        id: s.shot.id,
        durationMs: 2000,
        transitionIn: s.transitionIn,
      })),
      30
    )
    if (!p.ok) throw new Error(p.problems.join("\n"))
    const scenes = r.value.shots.map((s, i) => {
      const placed = p.value.shots[i]
      if (!placed) throw new Error("fixture")
      return { shot: s, placed }
    })
    return {
      scenes,
      segments: scenes.map((s) => `${s.shot.shot.id}.mkv`),
      totalFrames: p.value.totalFrames,
      layers: [],
      mix: "mix.wav",
      ...over,
    }
  }
  const filters = (a: Assembly): string => {
    const args = planAssembly(a, series(), "video.mp4").args
    return args[args.indexOf("-filter_complex") + 1] ?? ""
  }

  it("draws a card's ground in RGB too, so it matches a scene with a picture", () => {
    const g = graph(scene({ picture: { kind: "card" } }))
    expect(g).toContain("[bg]format=gbrp[framed]")
    expect(g).toContain(`${TO_VIDEO},format=yuv420p[v]`)
  })

  it("makes every encode BT.709, from RGB once, tagged so (SFEED10)", () => {
    const a = assembly({ layers: [{ file: "captions.mov", startFrame: 0 }] })
    const tagged = (args: ReadonlyArray<string>): boolean =>
      args.join(" ").includes(BT709.join(" "))
    const segment = planSegment(a.scenes[0]!, series(), FACTS, "s.mkv").args
    expect(tagged(segment)).toBe(true)
    expect(segment.join(" ")).toContain(`${TO_VIDEO},format=yuv420p[v]`)
    expect(tagged(planJoin(a.scenes, a.segments, series(), "p.mkv").args)).toBe(
      true
    )
    const final = planAssembly(a, series(), "video.mp4").args
    expect(tagged(final)).toBe(true)
    // A layer over the joined video is turned to video by the same matrix.
    expect(filters(a)).toContain(`${TO_VIDEO},format=yuva420p,setpts`)
  })

  it("joins every transition at its frame", () => {
    const a = assembly()
    const f = filters(a)
    expect(f).toContain(
      "[s0][s1]xfade=transition=fade:duration=0.400000:offset=1.600000[j1]"
    )
    expect(f).toContain(
      "xfade=transition=fadeblack:duration=0.500000:offset=3.100000"
    )
    expect(f).toContain(
      "xfade=transition=slideup:duration=0.366667:offset=4.733333"
    )
    expect(f).toContain("xfade=transition=wipeleft")
    expect(f).toContain("xfade=transition=zoomin")
    const cut = filters({
      ...a,
      scenes: a.scenes.map((s, i) =>
        i === 1 ? { ...s, shot: { ...s.shot, transitionIn: "cut" } } : s
      ),
    })
    expect(cut).toContain("[s0][s1]concat=n=2:v=1:a=0[j1]")
  })

  it("lays a burn-in from its frame on", () => {
    expect(
      filters(assembly({ layers: [{ file: "b.mov", startFrame: 45 }] }))
    ).toContain("setpts=PTS-STARTPTS+1.500000/TB[l0in]")
  })
})

/** How deep an expression's brackets nest. */
function depthOf(expr: string): number {
  let deep = 0
  let deepest = 0
  for (const c of expr) {
    if (c === "(") deepest = Math.max(deepest, ++deep)
    if (c === ")") deep--
  }
  return deepest
}

/** What ffmpeg reads one of our expressions as, at a time in seconds. */
function readAt(expr: string): (t: number) => number {
  let at = 0
  let t = 0
  const need = (token: string): void => {
    if (!eat(token))
      throw new Error(
        `no ${token} at ${String(at)}: ${expr.slice(at, at + 40)}`
      )
  }
  const eat = (token: string): boolean => {
    if (!expr.startsWith(token, at)) return false
    at += token.length
    return true
  }
  const terms = (): number => {
    let sum = factors()
    for (;;) {
      if (eat("+")) sum += factors()
      else if (eat("-")) sum -= factors()
      else return sum
    }
  }
  const factors = (): number => {
    let product = value()
    for (;;) {
      if (eat("*")) product *= value()
      else if (eat("/")) product /= value()
      else return product
    }
  }
  const value = (): number => {
    if (eat("max(")) return two(Math.max)
    if (eat("min(")) return two(Math.min)
    if (eat("clip(")) {
      const [x, low, high] = three()
      return Math.min(Math.max(x, low), high)
    }
    if (eat("if(")) {
      const [when, then, or] = three()
      return when === 0 ? or : then
    }
    if (eat("lt(")) return two((a, b) => (a < b ? 1 : 0))
    if (eat("cos(")) {
      const x = terms()
      need(")")
      return Math.cos(x)
    }
    if (eat("PI")) return Math.PI
    if (eat("-")) return -value()
    if (eat("(")) {
      const inner = terms()
      need(")")
      return inner
    }
    if (eat("t")) return t
    const digits = /^[\d.]+/.exec(expr.slice(at, at + 16))?.[0] ?? ""
    const read = Number(digits)
    if (digits === "" || Number.isNaN(read))
      throw new Error(`no number at ${String(at)}: ${expr.slice(at, at + 40)}`)
    at += digits.length
    return read
  }
  const two = (pick: (a: number, b: number) => number): number => {
    const a = terms()
    need(",")
    const b = terms()
    need(")")
    return pick(a, b)
  }
  const three = (): readonly [number, number, number] => {
    const a = terms()
    need(",")
    const b = terms()
    need(",")
    const c = terms()
    need(")")
    return [a, b, c]
  }
  return (seconds) => {
    at = 0
    t = seconds
    const read = terms()
    if (at !== expr.length) throw new Error(`unread: ${expr.slice(at)}`)
    return read
  }
}

describe("the sound", () => {
  const take = { file: "voice/a.wav", inMs: 0, outMs: 1000, atMs: 2000 }

  it("lowers the bed while each take plays, with ramps either side", () => {
    // Full until 1.8 s, down by 1.6 s to 2 s ... 3 s, back up by 3.4 s.
    expect(duckExpr([take], -10)).toBe(
      "1-0.683772*min(clip((t-1.800)/0.2,0,1),clip((3.400-t)/0.4,0,1))"
    )
    expect(duckExpr([], -10)).toBe("1")
  })

  it.each([1, 2, 3, 12, 98, 640])(
    "BDK1: lowers it under every one of %i lines, in an expression ffmpeg can read",
    (count) => {
      const takes = Array.from({ length: count }, (_, i) => ({
        ...take,
        atMs: 2000 + i * 3000,
      }))
      const expr = duckExpr(takes, -10)
      // Three for a line's own ramps, one for each halving of the lines.
      expect(depthOf(expr)).toBeLessThanOrEqual(3 + Math.ceil(Math.log2(count)))

      const under = 10 ** (-10 / 20)
      const gain = readAt(expr)
      for (const { atMs } of takes) {
        expect(gain(atMs / 1000 + 0.5)).toBeCloseTo(under, 5)
        expect(gain(atMs / 1000 + 1.9)).toBeCloseTo(1, 5)
        expect(gain(atMs / 1000 - 0.1)).toBeCloseTo((1 + under) / 2, 5)
      }
    }
  )

  it.each(["under-voice", "up-between-lines"] as const)(
    "makes the bed for %s from one input",
    (music) => {
      const args = planBed(music, [take], 90, series(), "bed.wav")?.args ?? []
      expect(args.filter((a) => a === "-i")).toHaveLength(1)
      expect(args.join(" ")).toContain(
        music === "under-voice" ? "volume=-14dB" : "volume=-8dB"
      )
    }
  )

  it("has no bed when the series has no music", () => {
    expect(
      planBed("under-voice", [], 90, series({ music: undefined }), "bed.wav")
    ).toBeNull()
  })

  it("sums the parts, each cue at its time", () => {
    const mix = (over: Partial<Mix> = {}): string =>
      planMix(
        { totalFrames: 60, voice: null, bed: null, cues: [], ...over },
        series(),
        "mix.wav"
      ).args.join(" ")
    const f = mix({
      voice: "voice-level.wav",
      bed: "bed.wav",
      cues: [{ file: "kit/click.wav", atMs: 400 }],
    })
    expect(f).toContain("amix=inputs=3:normalize=0")
    // The click is heard from 400 ms: that much silence, then it (#2785).
    expect(f).toContain("anullsrc=r=48000:cl=mono,atrim=duration=0.400000,")
    expect(f).toContain("[c0w][c0s]concat=n=2:v=0:a=1,volume=-8dB,")
    expect(mix()).toContain("anullsrc=r=48000:cl=mono")
  })
})

describe("a mix's inputs (VR1 over ffmpeg's versions, #2785)", () => {
  /** Each input `amix` reads, and the chain that makes it. */
  function amixInputs(args: ReadonlyArray<string>): Array<string> {
    const graph = args[args.indexOf("-filter_complex") + 1] ?? ""
    const chains = graph.split(";")
    const mix = chains.find((c) => c.includes("amix=")) ?? ""
    const labels = mix.slice(0, mix.indexOf("amix=")).match(/\[[^\]]+\]/g)
    return (labels ?? []).map(
      (label) => chains.find((c) => c.endsWith(label)) ?? `none for ${label}`
    )
  }

  it("places each after exact silence, and pads it to the whole length, so all end on the same sample", () => {
    const voice = planVoice(
      [
        { file: "a.wav", inMs: 0, outMs: 800, atMs: 100 },
        { file: "b.wav", inMs: 0, outMs: 800, atMs: 1100 },
      ],
      2000,
      "voice.wav"
    )
    const mix = planMix(
      {
        totalFrames: 60,
        voice: "voice-level.wav",
        bed: "bed.wav",
        cues: [{ file: "kit/click.wav", atMs: 400 }],
      },
      series(),
      "mix.wav"
    )
    for (const [args, total] of [
      [voice?.args ?? [], "2.000000"],
      [mix.args, "2.000000"],
    ] as const) {
      const graph = args[args.indexOf("-filter_complex") + 1] ?? ""
      const inputs = amixInputs(args)
      expect(inputs.length).toBeGreaterThan(1)
      // Nothing in the graph, upstream chains included, is placed by
      // `adelay`, which ffmpeg 9 can lose.
      expect(graph).not.toContain("adelay")
      for (const chain of inputs)
        expect(chain).toMatch(
          new RegExp(
            `apad=whole_dur=${total},atrim=duration=${total}\\[[^\\]]+\\]$`
          )
        )
    }
  })
})

describe("readLoudness", () => {
  it("reads ffmpeg's measurement, and nothing else", () => {
    const stderr =
      'size=N/A\n[Parsed_loudnorm_0 @ 0x0] \n{\n\t"input_i" : "-23.10",\n\t"input_tp" : "-4.20",\n\t"input_lra" : "1.10",\n\t"input_thresh" : "-33.40",\n\t"target_offset" : "0.20"\n}\n'
    expect(readLoudness(stderr)?.input_i).toBe("-23.10")
    expect(readLoudness("no json here")).toBeNull()
  })
})

describe("a pan", () => {
  it.each([1, 2, 3, 4, 7, 98, 640])(
    "BDK1: eases to every one of %i keys, in an expression ffmpeg can read",
    (count) => {
      const keys = Array.from(
        { length: count },
        (_, i) => [500 + i * 1000, (i * 37) % 200] as const
      )
      const expr = panExpr(keys, (y) => y * 2)
      // Four for a step's own easing, one for each halving of the keys.
      expect(depthOf(expr)).toBeLessThanOrEqual(4 + Math.ceil(Math.log2(count)))
      const top = readAt(expr)
      expect(top(0)).toBe(0)
      expect(top(count + 1)).toBe((((count - 1) * 37) % 200) * 2)
      keys.forEach(([ms, y], i) => {
        expect(top(ms / 1000)).toBeCloseTo(y * 2, 5)
        const next = keys[i + 1]
        if (next) expect(top(ms / 1000 + 0.5)).toBeCloseTo(y + next[1], 5)
      })
    }
  )
})
