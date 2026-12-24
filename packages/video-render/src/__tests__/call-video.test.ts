/**
 * CV1 (promise, #2671): every scene of a call's video shows the whole still
 * the stage recorded and holds it still, from its first frame to its last.
 *
 * Family: every week (how many scenes, how long each is said), every frame
 * of a scene's hold, the transitions into and out of it, and the frame's
 * shape: the call's 16:9 and a short's 9:16 (FEED3, `stillsCutList` makes
 * both cut lists). Proof: the
 * call's own cut list, for the sample week and the week of 2026-10-30, each
 * scene said for a different length (`TAKES_MS`), rendered by the real
 * ffmpeg in the call's pinned series at a small frame of each shape, each still a dark
 * field in a white border at the frame's edges. Every frame of the video,
 * transitions included, has the border exactly where it was drawn, so no
 * frame is zoomed, panned or cropped; and every frame of a scene's hold is
 * its first. Tolerance: the encoder's own noise (`NOISE`).
 *
 * The week of 2026-10-30 is read from `paulgsc/testing` at the commit that
 * added it, since data lives there and not here. Without a network it is
 * skipped locally and fails under CI.
 */

import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { sampleWeek } from "@video-render/__tests__/sample-week"
import {
  CALL_ID,
  callCutList,
  callFormat,
  callScenes,
  parseCallWeek,
} from "@video-render/call"
import type { CallWeek } from "@video-render/call"
import { nodePorts, readSeries } from "@video-render/node"
import { render } from "@video-render/render"
import type { BurnInRequest, Compositions, Ports } from "@video-render/render"
import type { Series } from "@video-render/series"
import { stillFile } from "@video-render/stills"
import { allEnded, make } from "@video-render/testing"
import { TRANSITION_MS } from "@video-render/vocabulary"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

/** The frames rendered: the call's 16:9, and a short's 9:16. */
type Shape = { readonly W: number; readonly H: number }
const WIDE: Shape = { W: 128, H: 72 }
const TALL: Shape = { W: 72, H: 128 }
const FPS = 30
const BORDER = 4
/**
 * The most a pixel of a held still may differ from frame to frame: the
 * encoder's noise on a still is a level or so, and any motion moves the
 * border by a whole pixel, a change of about 200.
 */
const NOISE = 8
/** Each scene's take, by its place in the week: short, long and between. */
const TAKES_MS = [300, 2_100, 900, 600] as const
const takeMs = (i: number): number => TAKES_MS[i % TAKES_MS.length] ?? 600

const OCT_30 =
  "https://raw.githubusercontent.com/paulgsc/testing/aecb9131591e1ee443f34caff32ae564af569844/call/2026-10-30.json"

let root = ""
let oct30: CallWeek | null = null

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "call-video-"))
  try {
    const response = await fetch(OCT_30)
    if (!response.ok) throw new Error(`${OCT_30}: ${String(response.status)}`)
    const parsed = parseCallWeek(await response.json())
    if (!parsed.ok) throw new Error(parsed.problems.join("; "))
    oct30 = parsed.value
  } catch (error) {
    // Under CI an unread week is a failure, never a skip that proved nothing.
    if (process.env["CI"]) throw error
  }
}, 60_000)

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true })
})

type Hold = { readonly id: string; readonly from: number; readonly to: number }

/**
 * `week`'s call rendered in its own folder, each scene a framed still, in a
 * frame of `shape`: the series' own, its picture filling the frame.
 */
type Rendered = { frames: Buffer; holds: ReadonlyArray<Hold> }

/**
 * Each still and take, by its file's name in `root`: drawn once and copied
 * to each render that needs it. The renders ask for 248 and 62 of them
 * differ; starting an ffmpeg is most of what drawing one costs.
 */
const inputs = new Map<string, Promise<string>>()

function input(name: string, args: ReadonlyArray<string>): Promise<string> {
  const kept =
    inputs.get(name) ??
    make(nodePorts(root), [...args, name]).then(() => join(root, name))
  inputs.set(name, kept)
  return kept
}

/** Each render by its folder's name, so two tests of one render share it. */
const rendered = new Map<string, Promise<Rendered>>()

function renderWeek(
  week: CallWeek,
  name: string,
  options: { readonly captions?: boolean; readonly shape?: Shape } = {}
): Promise<Rendered> {
  const kept = rendered.get(name) ?? renderNew(week, name, options)
  rendered.set(name, kept)
  return kept
}

async function renderNew(
  week: CallWeek,
  name: string,
  {
    captions = false,
    shape = WIDE,
  }: { readonly captions?: boolean; readonly shape?: Shape }
): Promise<Rendered> {
  const { W, H } = shape
  // The series the week's own template version is drawn in.
  const pinned = await readSeries(
    join(import.meta.dirname, "../sample/series", CALL_ID),
    callFormat(week.template.version).series.version
  )
  if (!pinned.ok) throw new Error(pinned.problems.join("; "))
  const series: Series = {
    ...pinned.value,
    frame: { width: W, height: H, fps: FPS },
    window: { x: 0, y: 0, width: W, height: H },
  }
  const dir = join(root, name)
  await mkdir(dir)
  const ports = nodePorts(dir)
  const scenes = callScenes(week)
  for (const [i, scene] of scenes.entries()) {
    const file = stillFile(i, scene.id)
    // A different dark field per scene, so the next scene's frame can't pass
    // for this one's.
    const hex = (16 + ((i * 7) % 64)).toString(16).padStart(2, "0")
    const still = await input(`still-${W}x${H}-${hex}.png`, [
      "-f",
      "lavfi",
      "-i",
      `color=c=white:s=${W}x${H}:d=1`,
      "-vf",
      `drawbox=x=${BORDER}:y=${BORDER}:w=${W - 2 * BORDER}:h=${H - 2 * BORDER}:color=0x${hex}${hex}${hex}:t=fill`,
      "-frames:v",
      "1",
    ])
    const ms = takeMs(i)
    const take = await input(`take-${ms}.wav`, [
      "-f",
      "lavfi",
      "-i",
      `sine=f=330:d=${ms / 1000}:r=48000`,
      "-c:a",
      "pcm_s16le",
    ])
    await copyFile(still, join(dir, `${file}.png`))
    await copyFile(take, join(dir, `${file}.wav`))
  }
  // Each take's words, spread over it, for its captions.
  const takes = scenes.map((s, i) => {
    if (s.said === "") return null
    const ms = takeMs(i)
    const said = s.said.split(/\s+/).slice(0, 12)
    const each = Math.floor(ms / said.length)
    return {
      ms,
      words: said.map((text, k) => ({
        text,
        startMs: k * each,
        endMs: (k + 1) * each - 1,
      })),
    }
  })
  const cut = callCutList(week, takes)
  // The brand intro and outro are a composition from version 4 (HYPER5),
  // which home draws with HyperFrames; here, each is drawn as its own still,
  // so CV1's checks read every scene alike.
  const stills = new Map(scenes.map((s, i) => [s.id, stillFile(i, s.id)]))
  const compositions: Compositions = {
    pin: () => Promise.resolve("test"),
    record: async (request) => {
      await make(ports, [
        "-loop",
        "1",
        "-i",
        `${stills.get(request.scene) ?? request.scene}.png`,
        "-frames:v",
        String(request.frames),
        "-r",
        String(FPS),
        "-c:v",
        "ffv1",
        request.out,
      ])
      return { ok: true }
    },
  }
  const done = await render(
    captions ? cut : { ...cut, burnIns: [] },
    series,
    {
      ...ports,
      compositions,
      ...(captions ? { recordBurnIn: band(ports) } : {}),
    },
    { workDir: "work", out: "call.mp4" }
  )
  if (!done.ok) throw new Error(done.problems.join("\n"))
  await make(ports, [
    "-i",
    "call.mp4",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "gray",
    "frames.gray",
  ])
  const fade = Math.round((TRANSITION_MS.crossfade / 1000) * FPS)
  const holds = done.value.shotTimes.map((t, i, all) => {
    const start = Math.round((t.startMs / 1000) * FPS)
    const end = start + Math.round((t.durationMs / 1000) * FPS)
    return {
      id: t.id,
      from: start + (i === 0 ? 0 : fade),
      to: end - (i === all.length - 1 ? 0 : fade),
    }
  })
  return { frames: await readFile(join(dir, "frames.gray")), holds }
}

/**
 * Where a frame's border isn't where the still drew it: on each side, the
 * border's innermost pixel is white and the next one in is dark, so a move
 * of a pixel either way, or a crop, is seen.
 */
function moved(frame: Buffer, { W, H }: Shape): Array<string> {
  const at = (x: number, y: number): number => frame[y * W + x] ?? -1
  const sides = [
    ["left", (d: number): number => at(d, H / 2)],
    ["right", (d: number): number => at(W - 1 - d, H / 2)],
    ["top", (d: number): number => at(W / 2, d)],
    ["bottom", (d: number): number => at(W / 2, H - 1 - d)],
  ] as const
  return sides
    .filter(([, px]) => px(BORDER - 1) < 200 || px(BORDER) > 120)
    .map(([side]) => side)
}

/** Every frame whose border moved, by the scene showing it: none when none. */
function everyFrame(
  frames: Buffer,
  holds: ReadonlyArray<Hold>,
  shape: Shape = WIDE
): Array<string> {
  const size = shape.W * shape.H
  const problems: Array<string> = []
  for (let n = 0; n * size < frames.length; n++) {
    const sides = moved(frames.subarray(n * size, (n + 1) * size), shape)
    if (sides.length === 0) continue
    const near = holds.filter((h) => h.from <= n).at(-1)?.id ?? "the start"
    problems.push(`frame ${n} (around ${near}): its ${sides.join(", ")} moved`)
  }
  return problems
}

/** Why a scene's hold isn't its whole still, held: none when it is. */
function problemsOf(
  frames: Buffer,
  hold: Hold,
  { W, H }: Shape = WIDE
): Array<string> {
  const size = W * H
  const frame = (n: number): Buffer => frames.subarray(n * size, (n + 1) * size)
  const first = frame(hold.from)
  const at = (x: number, y: number): number => first[y * W + x] ?? -1
  const problems: Array<string> = []
  if (hold.to - hold.from < 2) problems.push(`${hold.id}: it holds no frames`)
  const edge = Math.floor(BORDER / 2)
  for (const [x, y, side] of [
    [edge, H / 2, "left"],
    [W - 1 - edge, H / 2, "right"],
    [W / 2, edge, "top"],
    [W / 2, H - 1 - edge, "bottom"],
  ] as const) {
    if (at(x, y) < 200) problems.push(`${hold.id}: its ${side} edge is cut off`)
  }
  if (at(W / 2, H / 2) > 120)
    problems.push(`${hold.id}: its middle isn't its own still`)
  for (let n = hold.from + 1; n < hold.to; n++) {
    const f = frame(n)
    let most = 0
    for (let k = 0; k < size; k++)
      most = Math.max(most, Math.abs((f[k] ?? 0) - (first[k] ?? 0)))
    if (most > NOISE) {
      problems.push(`${hold.id}: frame ${n - hold.from} of its hold moved`)
      break
    }
  }
  return problems
}

/** How much of the frame's foot the stand-in captions fill: a quarter. */
const bandOf = (H: number): number => Math.round(H / 4)

/**
 * A stand-in for the recorder: each scene's captions as white filling the
 * band at the frame's foot, clear above it. `@some-ui/burn-ins` holds that a
 * real caption stays inside its band (`captionSpace`); this holds that the
 * renderer lays a scene's recording exactly where it was drawn.
 */
const band =
  (ports: Ports) =>
  async (r: BurnInRequest): Promise<boolean> => {
    const { width: W, height: H, fps } = r.frame
    const ran = await ports.ffmpeg({
      args: [
        ...["-v", "error", "-y", "-f", "lavfi", "-i"],
        `color=c=white:s=${W}x${bandOf(H)}:r=${fps}:d=${(r.frames / fps).toFixed(3)},format=rgba,` +
          `pad=${W}:${H}:0:${H - bandOf(H)}:color=black@0`,
        ...["-c:v", "png", r.out],
      ],
    })
    return ran.ok
  }

// The renders are apart, each in a folder of its own, so they run side by side.
describe.concurrent("a call's captions", () => {
  it.each([
    ["16:9", WIDE],
    ["9:16", TALL],
  ] as const)(
    "are laid over each scene where they were drawn, at a %s frame's foot",
    async (name, shape) => {
      const sample = sampleWeek()
      const tag = name.replace(":", "x")
      const [plain, said] = await allEnded([
        renderWeek(sample, `plain-${tag}`, { shape }),
        renderWeek(sample, `said-${tag}`, { captions: true, shape }),
      ])
      expect(said.frames.length).toBe(plain.frames.length)
      const { W, H } = shape
      const size = W * H
      const above = (H - bandOf(H)) * W
      let drawn = 0
      for (let n = 0; n * size < said.frames.length; n++) {
        const a = said.frames.subarray(n * size, (n + 1) * size)
        const b = plain.frames.subarray(n * size, (n + 1) * size)
        for (let k = 0; k < size; k++) {
          const differs = Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > NOISE
          if (differs && k < above)
            throw new Error(`frame ${n}: a caption drew over the picture`)
          if (differs) drawn++
        }
      }
      expect(drawn).toBeGreaterThan(0)
    },
    240_000
  )
})

describe.concurrent("a call's video (CV1)", () => {
  it("shows each scene's whole still and holds it, for the sample week", async () => {
    const sample = sampleWeek()
    // The same render the 16:9 captions case compares against.
    const { frames, holds } = await renderWeek(sample, "plain-16x9")
    expect(holds).toHaveLength(callScenes(sample).length)
    expect(holds.flatMap((h) => problemsOf(frames, h))).toEqual([])
    expect(everyFrame(frames, holds)).toEqual([])
  }, 240_000)

  it("shows each scene's whole still and holds it in a 9:16 frame, a short's", async () => {
    const sample = sampleWeek()
    // The same render the 9:16 captions case compares against.
    const { frames, holds } = await renderWeek(sample, "plain-9x16", {
      shape: TALL,
    })
    expect(holds.flatMap((h) => problemsOf(frames, h, TALL))).toEqual([])
    expect(everyFrame(frames, holds, TALL)).toEqual([])
  }, 240_000)

  it("shows each scene's whole still and holds it, for the week of 2026-10-30", async (context) => {
    if (oct30 === null) {
      context.skip()
      return
    }
    const { frames, holds } = await renderWeek(oct30, "oct-30")
    expect(holds).toHaveLength(callScenes(oct30).length)
    expect(holds.flatMap((h) => problemsOf(frames, h))).toEqual([])
    expect(everyFrame(frames, holds)).toEqual([])
  }, 240_000)
})
