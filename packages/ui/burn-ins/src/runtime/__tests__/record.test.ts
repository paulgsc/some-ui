/** @vitest-environment node */
import { frameName, FRAMES, PORTRAIT } from "@burn-ins/lib/geometry"
import { SAMPLES, SIDELINE_HOSTS } from "@burn-ins/lib/samples"
import { createRecorder, type RecordPorts } from "@burn-ins/runtime/record"
import { describe, expect, it } from "vitest"

const ports: RecordPorts = {
  fontsReady: () => Promise.resolve(),
  imagesReady: () => Promise.resolve(),
  afterPaint: () => Promise.resolve(),
}

/** A recorder whose component draws whatever it is shown, at once. */
const drawing = (): ReturnType<typeof createRecorder> => {
  const r = createRecorder(ports)
  r.subscribe(() => r.drew(r.getSnapshot().seq))
  return r
}

describe("the recording protocol", () => {
  it("says why a burn-in can't be loaded", () => {
    const r = drawing()
    expect(r.load({ kind: "card", design: "v9", params: {} }).ok).toBe(false)
  })

  it("draws in the scene's layout, and refuses a layout it doesn't know or a kind not drawn there", () => {
    const r = drawing()
    const frame = { width: 1920, height: 1080 }
    expect(
      r.load({
        kind: "title-bar",
        design: "sideline-v1",
        params: SAMPLES["title-bar"],
        frame,
        layout: "sideline-talk",
      })
    ).toEqual({ ok: true, value: { runtimeMs: null } })
    expect(r.getSnapshot().geometry.layout).toBe("sideline-talk")
    expect(
      r.load({
        kind: "title-bar",
        design: "sideline-v1",
        params: {},
        frame,
        layout: "sideline",
      })
    ).toEqual({ ok: false, problems: ["no such layout: sideline"] })
    expect(
      r.load({
        kind: "headline",
        design: "v1",
        params: SAMPLES.headline,
        frame,
        layout: "sideline-card",
      })
    ).toEqual({
      ok: false,
      problems: [
        "the headline burn-in (v1): it is drawn in the cards layout, not sideline-card",
      ],
    })
  })

  it("refuses a video whose burn-in names a layout it doesn't know, rather than checking around it", () => {
    const r = drawing()
    expect(
      r.check({
        burnIns: [
          {
            kind: "disclosure",
            design: "lower-third-v1",
            params: SAMPLES.disclosure,
            startFrame: 0,
            frames: 30,
            layout: "sideline-tlak",
          },
        ],
        fps: 30,
        frame: { width: 1920, height: 1080 },
      })
    ).toEqual([
      "the disclosure burn-in (lower-third-v1): no such layout: sideline-tlak",
    ])
  })

  it("leaves a burn-in that can't be drawn in its own layout to load, which says why (and marks a refusal for fit)", () => {
    const r = drawing()
    const frame = { width: 1920, height: 1080 }
    const bar = {
      kind: "title-bar",
      design: "sideline-v1",
      params: SAMPLES["title-bar"],
      startFrame: 0,
      frames: 30,
    }
    expect(r.check({ burnIns: [bar], fps: 30, frame })).toEqual([])
    expect(r.load({ ...bar, frame }).ok).toBe(false)
  })

  it("refuses a whole-video Mochi host recorded in a talk scene's layout over a card's scene", () => {
    const r = drawing()
    const frame = { width: 1920, height: 1080 }
    const mochi = {
      kind: "host",
      design: "cast-v1",
      params: SIDELINE_HOSTS[0],
      startFrame: 0,
      frames: 30,
    }
    expect(
      r.check({
        burnIns: [
          {
            ...mochi,
            layout: "sideline-talk",
            layouts: ["sideline-talk", "sideline-card"],
          },
        ],
        fps: 30,
        frame,
      })
    ).toEqual([
      "the host burn-in (cast-v1): the card's panel covers the left sideline, where mochi stands (in the sideline-card layout of a scene under it)",
    ])
    // Recorded in the card's layout, it is load that refuses it.
    expect(r.load({ ...mochi, frame, layout: "sideline-card" })).toEqual({
      ok: false,
      problems: [
        "the host burn-in (cast-v1): the card's panel covers the left sideline, where mochi stands",
      ],
    })
  })

  it("lets a whole-video Tin Bird host span a talk and a card scene, where its sideline keeps one box", () => {
    const r = drawing()
    expect(
      r.check({
        burnIns: [
          {
            kind: "host",
            design: "cast-v1",
            params: SIDELINE_HOSTS[1],
            startFrame: 0,
            frames: 30,
            layout: "sideline-talk",
            layouts: ["sideline-talk", "sideline-card"],
          },
        ],
        fps: 30,
        frame: { width: 1920, height: 1080 },
      })
    ).toEqual([])
  })

  it("refuses captions over scenes whose caption bands differ, recorded once", () => {
    const r = drawing()
    expect(
      r.check({
        burnIns: [
          {
            kind: "captions",
            design: "sideline",
            params: SAMPLES.captions,
            startFrame: 0,
            frames: 30,
            layout: "cards",
            layouts: ["cards", "sideline-talk"],
          },
        ],
        fps: 30,
        frame: { width: 1920, height: 1080 },
      })
    ).toEqual([
      "the captions burn-in (sideline): it is drawn differently there than in the cards layout it is recorded in (in the sideline-talk layout of a scene under it)",
    ])
  })

  it("refuses a whole-video host over scenes it would be drawn differently in, recorded once", () => {
    const r = drawing()
    expect(
      r.check({
        burnIns: [
          {
            kind: "host",
            design: "cast-v1",
            params: SIDELINE_HOSTS[1],
            startFrame: 0,
            frames: 30,
            layout: "cards",
            layouts: ["cards", "sideline-talk"],
          },
        ],
        fps: 30,
        frame: { width: 1920, height: 1080 },
      })
    ).toEqual([
      "the host burn-in (cast-v1): it is drawn differently there than in the cards layout it is recorded in (in the sideline-talk layout of a scene under it)",
    ])
  })

  it("refuses a burn-in over scenes in a layout it isn't drawn in, naming the layout", () => {
    const r = drawing()
    const bar = {
      kind: "title-bar",
      design: "sideline-v1",
      params: SAMPLES["title-bar"],
      startFrame: 0,
      frames: 30,
      layout: "sideline-talk",
    }
    const frame = { width: 1920, height: 1080 }
    expect(
      r.check({
        burnIns: [{ ...bar, layouts: ["sideline-talk", "cards"] }],
        fps: 30,
        frame,
      })
    ).toEqual([
      "the title-bar burn-in (sideline-v1): it is drawn in the sideline-talk or sideline-card or sideline-moment layout, not cards (in the cards layout of a scene under it)",
    ])
    expect(
      r.check({
        burnIns: [
          {
            ...bar,
            layouts: ["sideline-talk", "sideline-card", "sideline-moment"],
          },
        ],
        fps: 30,
        frame,
      })
    ).toEqual([])
  })

  it("waits for the moment to be drawn before answering", async () => {
    const r = createRecorder(ports)
    expect(
      r.load({ kind: "headline", design: "v1", params: SAMPLES.headline })
    ).toEqual({ ok: true, value: { runtimeMs: null } })
    let answered = false
    const seek = r.seek(0).then(() => {
      answered = true
    })
    await Promise.resolve()
    expect(answered).toBe(false)
    expect(r.getSnapshot().frame?.kind).toBe("headline")
    r.drew(r.getSnapshot().seq)
    await seek
    expect(answered).toBe(true)
  })

  it("gives equal keys for equal pictures, and shows nothing new for them", async () => {
    const r = drawing()
    r.load({ kind: "captions", design: "gridiron", params: SAMPLES.captions })
    const a = await r.seek(0)
    const seq = r.getSnapshot().seq
    expect(await r.seek(10)).toBe(a)
    expect(r.getSnapshot().seq).toBe(seq)
    expect(await r.seek(1500)).not.toBe(a)
  })

  it("draws in the short when it is given no frame", () => {
    const r = drawing()
    r.load({ kind: "headline", design: "v1", params: SAMPLES.headline })
    expect(r.getSnapshot().geometry.frame).toEqual(PORTRAIT)
  })

  it.each(FRAMES.map((frame) => ({ frame, name: frameName(frame) })))(
    "draws on a stage the size of the video's frame ($name)",
    ({ frame }) => {
      const r = drawing()
      expect(
        r.load({
          kind: "captions",
          design: "gridiron",
          params: SAMPLES.captions,
          frame,
        })
      ).toEqual({ ok: true, value: { runtimeMs: expect.any(Number) } })
      expect(r.getSnapshot().geometry.frame).toEqual(frame)
    }
  )

  it("checks a video's burn-ins in the short when it is given no frame", () => {
    const r = drawing()
    const at = { startFrame: 0, frames: 30 }
    const both = [
      { kind: "headline", design: "v1", params: SAMPLES.headline, ...at },
      { kind: "card", design: "v1", params: SAMPLES.card, ...at },
    ]
    expect(r.check({ burnIns: both, fps: 30 }).join()).toMatch(
      /both draw in the header/
    )
  })
})
