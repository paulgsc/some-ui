var HostLive = (() => {
  var __defProp = Object.defineProperty
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor
  var __getOwnPropNames = Object.getOwnPropertyNames
  var __hasOwnProp = Object.prototype.hasOwnProperty
  var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: !0 })
    },
    __copyProps = (to, from, except, desc) => {
      if ((from && typeof from == "object") || typeof from == "function")
        for (let key of __getOwnPropNames(from))
          !__hasOwnProp.call(to, key) &&
            key !== except &&
            __defProp(to, key, {
              get: () => from[key],
              enumerable:
                !(desc = __getOwnPropDesc(from, key)) || desc.enumerable,
            })
      return to
    }
  var __toCommonJS = (mod) =>
    __copyProps(__defProp({}, "__esModule", { value: !0 }), mod)

  // ../../../../../tmp/claude-0/s/158089062987/scratchpad/lab/live-entry.ts
  var live_entry_exports = {}
  __export(live_entry_exports, {
    LIVENESS_POLICY: () => LIVENESS_POLICY,
    idleAt: () => idleAt,
    livenessAt: () => livenessAt,
  })

  // src/brand/host-draw.ts
  var TAU = Math.PI * 2,
    clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    smooth = (p) => {
      let q = clamp(p, 0, 1)
      return q * q * (3 - 2 * q)
    },
    easeOutBack = (u, c) => {
      let p = clamp(u, 0, 1) - 1
      return 1 + (c + 1) * p * p * p + c * p * p
    }
  var lerp = (a, b2, e) => a + (b2 - a) * e,
    num = (v) => {
      let r = Math.round(v * 1e3) / 1e3
      return String(r === 0 ? 0 : r)
    },
    changed = (nodes, part, change) =>
      nodes.map((node) => {
        let children =
            node.children === void 0
              ? void 0
              : changed(node.children, part, change),
          attrs =
            node.attrs["data-part"] === part ? change(node.attrs) : node.attrs
        return children === void 0
          ? { tag: node.tag, attrs }
          : { tag: node.tag, attrs, children }
      }),
    moved = (nodes, part, transform) =>
      changed(nodes, part, (attrs) => ({ ...attrs, transform })),
    movedFurther = (nodes, part, transform) =>
      changed(nodes, part, (attrs) => {
        let before = attrs.transform
        return {
          ...attrs,
          transform:
            before === void 0 ? transform : `${transform} ${String(before)}`,
        }
      }),
    retouched = (nodes, part, attrs, transform) => {
      let set = changed(nodes, part, (own) => ({ ...own, ...attrs }))
      return transform === void 0 ? set : movedFurther(set, part, transform)
    }

  // src/brand/host-live.ts
  var LIVENESS_POLICY = {
      /** A word counts as stressed from here, 0 to 1. */
      stressFrom: 0.5,
      /** The mouth's least opening on a word, before its stress adds the rest. */
      mouthLeast: 0.6,
      /** The spring on a stressed word: its height in drawing units, decay per s and frequency in Hz. */
      springUnits: 2.7,
      springDecay: 4,
      springHz: 2.2,
      /** Sway, in degrees, and its frequency in Hz. */
      swayDeg: 1.6,
      swayHz: 0.22,
      /** The bob, in drawing units, its frequency in Hz, and how far an open mouth lowers it. */
      bobUnits: 1,
      bobHz: 0.37,
      mouthDip: 1.4,
      /** Talk that tires: a sweat bead each `fatigueEveryMs` of talking, rested at `restPerMs` ms per ms of silence. */
      fatigueEveryMs: 2e4,
      restPerMs: 0.5,
      /** A pause long enough to play in, the share of them played in, and the longest act. */
      playPauseMs: 800,
      playShare: 0.65,
      playMostMs: 1200,
      /** In silence no word bounds (a listener, or before the first word or after the last): a chance to play each this long (C1567). */
      quietPlayEveryMs: 4e3,
      /** A point: how long it lasts, and the least time between two. */
      pointMs: 1430,
      pointEveryMs: 5e3,
    },
    PLAY_ACTS = {
      mochi: ["squash", "wobble"],
      "tin-owlet": ["hop", "spin", "swing"],
    },
    draw = (a, b2) => {
      let x2 = Math.sin(a * 12.9898 + b2 * 78.233) * 43758.5453
      return x2 - Math.floor(x2)
    },
    stressOf = (w) => w.stress ?? 0,
    wordAt = (words, tMs) =>
      words.find((w) => tMs >= w.startMs && tMs < w.endMs)
  function mouthAt(words, tMs) {
    let w = wordAt(words, tMs)
    if (w === void 0) return 0
    let u = (tMs - w.startMs) / Math.max(60, w.endMs - w.startMs),
      P = LIVENESS_POLICY
    return (
      Math.sin(Math.PI * u) *
      (P.mouthLeast +
        (1 - P.mouthLeast) * Math.max(stressOf(w), draw(w.startMs, 1)))
    )
  }
  function fatigueAt(words, tMs) {
    let P = LIVENESS_POLICY,
      talk = 0,
      last = words[0]?.startMs ?? 0,
      next = P.fatigueEveryMs,
      since = -1
    for (let w of words) {
      if (w.startMs > tMs) break
      ;((talk =
        Math.max(0, talk - P.restPerMs * Math.max(0, w.startMs - last)) +
        (Math.min(w.endMs, tMs) - w.startMs)),
        (last = w.endMs),
        talk >= next &&
          ((since = Math.min(w.endMs, tMs)), (next += P.fatigueEveryMs)))
    }
    return since < 0 ? 0 : pulseEnvelope(tMs - since, NOTES_POLICY.holdMs)
  }
  function pulseEnvelope(intoMs, holdMs) {
    let f = NOTES_POLICY.fadeMs
    return intoMs < 0 || intoMs >= holdMs
      ? 0
      : smooth(Math.min(1, intoMs / f, (holdMs - intoMs) / f))
  }
  function livenessAt(who, words, seed, tMs, hears = []) {
    let P = LIVENESS_POLICY,
      s = tMs / 1e3,
      mouth = mouthAt(words, tMs),
      lastStress = [...words]
        .reverse()
        .find((w) => w.startMs <= tMs && stressOf(w) >= P.stressFrom),
      dt = lastStress === void 0 ? 1 / 0 : (tMs - lastStress.startMs) / 1e3,
      spring = Number.isFinite(dt)
        ? Math.exp(-P.springDecay * dt) * Math.cos(TAU * P.springHz * dt)
        : 0,
      sway = Math.sin(TAU * P.swayHz * s + seed) * P.swayDeg,
      body = {
        dx: 0,
        dy:
          Math.sin(TAU * P.bobHz * s + seed * 0.7) * P.bobUnits -
          P.mouthDip * mouth -
          P.springUnits * spring,
        rot: sway,
        sx: 1 + 0.05 * spring,
        sy: 1 - 0.06 * spring,
      }
    return {
      mouth,
      body,
      fatigue: fatigueAt(words, tMs),
      play: playAt(who, conversationOf(words, hears), seed, tMs),
    }
  }
  var merged = /* @__PURE__ */ new WeakMap()
  function conversationOf(words, hears) {
    if (hears.length === 0) return words
    let byHears = merged.get(words) ?? /* @__PURE__ */ new WeakMap()
    merged.set(words, byHears)
    let kept = byHears.get(hears)
    if (kept !== void 0) return kept
    let out = [],
      join = (w) => {
        let last = out.at(-1)
        last !== void 0 && w.startMs <= last.endMs
          ? (last.endMs = Math.max(last.endMs, w.endMs))
          : out.push({ startMs: w.startMs, endMs: w.endMs })
      },
      i = 0,
      j = 0
    for (; i < words.length || j < hears.length;) {
      let a = words[i],
        b2 = hears[j]
      b2 === void 0 || (a !== void 0 && a.startMs <= b2.startMs)
        ? (a !== void 0 && join(a), (i += 1))
        : (join(b2), (j += 1))
    }
    return (byHears.set(hears, out), out)
  }
  function playAt(who, words, seed, tMs) {
    let P = LIVENESS_POLICY
    if (words.some((w) => w.startMs <= tMs && tMs < w.endMs)) return null
    let before = [...words].reverse().find((w) => w.endMs <= tMs),
      after = words.find((w) => w.startMs > tMs),
      lo = before?.endMs ?? -1 / 0,
      hi = after?.startMs ?? 1 / 0,
      from,
      span
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      let pause = hi - lo
      if (pause < P.playPauseMs || draw(lo, seed) >= P.playShare) return null
      ;((from = lo), (span = Math.min(pause - 200, P.playMostMs)))
    } else {
      let slot = Math.floor(tMs / P.quietPlayEveryMs) * P.quietPlayEveryMs
      if (
        ((from = Math.max(lo, slot)),
        (span = P.playMostMs),
        from + span + 200 > hi || draw(slot, seed) >= P.playShare)
      )
        return null
    }
    let u = (tMs - from - 100) / span
    if (u <= 0 || u >= 1) return null
    let acts = PLAY_ACTS[who],
      act = acts[Math.floor(draw(from, seed + 3) * acts.length)] ?? acts[0]
    return act === void 0 ? null : { act, u }
  }
  var NOTES_POLICY = {
    /** A note fires a pulse from this weight (after its word's stress scales it). */
    fireFrom: 0.5,
    /** A different emotion takes over only by this margin over what is showing… */
    margin: 0.15,
    /** …and only this long after the last change. */
    dwellMs: 1200,
    /** How long a pulse shows, and how long it eases in and out. */
    holdMs: 4e3,
    fadeMs: 450,
    /** The floor: a scene this long, with a word this stressed and no note of its own, gets one mid-scene. */
    floorSceneMs: 2e4,
    floorStress: 0.6,
    /** The ceiling: at most the intro plus this many notes a minute. */
    perMinute: 4,
  }

  // ../core-utils/dist/@some-ui/core-utils.es.js
  var b = "America/Los_Angeles",
    ne = new Intl.DateTimeFormat("en-CA", {
      timeZone: b,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }),
    re = new Intl.DateTimeFormat("en-GB", {
      timeZone: b,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }),
    x = new Intl.DateTimeFormat("en-US", {
      timeZone: b,
      weekday: "long",
    })
  var Pe = 1831565813
  function Y(e) {
    let t = e | 0 || Pe
    return () => ((t ^= t << 13), (t ^= t >>> 17), (t ^= t << 5), t >>> 0)
  }
  function X(e) {
    let t = e >>> 0
    return (
      (t = Math.imul(t ^ (t >>> 16), 2246822507)),
      (t = Math.imul(t ^ (t >>> 13), 3266489909)),
      (t ^ (t >>> 16)) >>> 0
    )
  }
  function Le(e) {
    let t = Y(X(e))
    return () => t() / 2 ** 32
  }

  // src/brand/cast.ts
  var el = (tag, attrs, children) =>
    children ? { tag, attrs, children } : { tag, attrs }
  var INK = "#472b1b"
  var TIN_OWLET_RIG = {
    lens: { left: 38.5, right: 57.5 },
    eyeLine: 41,
    tuftRoot: { left: { x: 36, y: 25 }, right: { x: 60, y: 25 } },
    lidTravel: 14.8,
  }

  // src/brand/host-mochi.ts
  function touched(nodes, touches, how = "further") {
    let out = nodes
    for (let [part, { transform, ...attrs }] of touches) {
      let move = transform === void 0 ? void 0 : String(transform)
      out =
        how === "replace" && move !== void 0
          ? retouched(moved(out, part, move), part, attrs)
          : retouched(out, part, attrs, move)
    }
    return out
  }
  var figureAt = (f) => ({
      transform: `translate(${num(f.dx)} ${num(f.dy)}) rotate(${num(f.tilt)} 48 84) translate(48 84) scale(${num(1 + (1 - f.stretch) * 0.85)} ${num(f.stretch)}) translate(-48 -84)`,
    }),
    SIGNS = [
      "question",
      "bang",
      "bulb",
      "swirl",
      "sweat",
      "vein",
      "puff",
      "dots",
      "sparks",
    ]
  var REST = {
      stretch: 1,
      tilt: 0,
      dx: 0,
      dy: 0,
      faceX: 0,
      faceY: 0,
      eyeW: 1,
      eyeH: 1,
      eyeX: 0,
      eyeY: 0,
      happyEyes: !1,
      blush: 0.7,
      cheekSize: 1,
      antennaLeft: 0,
      antennaRight: 0,
      signs: {},
      phase: 0,
    },
    wave = (s, period, offset = 0) => Math.sin(TAU * (s / period + offset)),
    pop = (s, at, dur) => easeOutBack((s - at) / dur, 1.4),
    arrive = (s) => smooth(s / 0.38)
  function mouthD(m) {
    if (m.kind === "wave") {
      let x0 = 48 - m.w,
        step = (2 * m.w) / 4,
        pts = [0, 1, 2, 3].map(
          (i) =>
            `Q${num(x0 + step * (i + 0.5))} ${num(62.2 + (i % 2 === 0 ? -m.amp : m.amp))} ${num(x0 + step * (i + 1))} ${num(62.2)}`
        )
      return `M${num(x0)} ${num(62.2)}${pts.join("")}`
    }
    let c = 62.2 + m.corner
    return `M${num(48 - m.w)} ${num(c)}Q48 ${num(62.2 + m.low)} ${num(48 + m.w)} ${num(c)}Q48 ${num(62.2 + m.up)} ${num(48 - m.w)} ${num(c)}Z`
  }
  var SMILE = { kind: "crescent", w: 4.4, corner: 0, low: 6.4, up: 2.2 },
    GRIN = {
      kind: "crescent",
      w: 5.8,
      corner: -0.8,
      low: 9.6,
      up: 1.4,
    },
    OH = { kind: "crescent", w: 2, corner: 0, low: 3.8, up: -2.6 },
    FLAT = { kind: "crescent", w: 3.8, corner: 0, low: 1.1, up: -0.7 },
    FROWN = {
      kind: "crescent",
      w: 4.4,
      corner: 2.4,
      low: 0.8,
      up: -1.4,
    },
    GRIT = { kind: "crescent", w: 5.2, corner: 1.6, low: 3, up: -0.8 },
    brows = (left, right = left) => [left, right],
    SIGN_SCALE = 1.4,
    SIGN_AT = {
      question: { x: 82, y: 24 },
      bang: { x: 83, y: 25 },
      bulb: { x: 74, y: 27 },
      swirl: { x: 81, y: 18 },
      sweat: { x: 72, y: 33 },
      vein: { x: 71, y: 35 },
      puff: { x: 30, y: 68 },
      dots: { x: 80, y: 22 },
    },
    SPARKS = [
      { x: 14, y: 30, off: 0 },
      { x: 84, y: 44, off: 0.33 },
      { x: 20, y: 70, off: 0.66 },
    ]
  function posed(nodes, p) {
    let touches = [["figure", figureAt(p)]]
    if (
      (touches.push([
        "face",
        { transform: `translate(${num(p.faceX)} ${num(p.faceY)})` },
      ]),
      touches.push([
        "eyes",
        {
          transform: `translate(${num(p.eyeX)} ${num(p.eyeY)}) translate(48 55) scale(${num(p.eyeW)} ${num(p.eyeH)}) translate(-48 -55)`,
          opacity: p.happyEyes ? 0 : 1,
        },
      ]),
      p.happyEyes && touches.push(["eyes-happy", { opacity: 1 }]),
      touches.push([
        "cheeks",
        {
          transform: `translate(48 62) scale(${num(p.cheekSize)}) translate(-48 -62)`,
          opacity: num(clamp(p.blush, 0, 1)),
        },
      ]),
      p.brows !== void 0)
    ) {
      let [left, right] = p.brows
      ;(touches.push([
        "brow-left",
        {
          opacity: 1,
          transform: `translate(${num(p.eyeX * 0.4)} ${num(-left.lift)}) rotate(${num(left.turn)} 39.5 48)`,
        },
      ]),
        touches.push([
          "brow-right",
          {
            opacity: 1,
            transform: `translate(${num(p.eyeX * 0.4)} ${num(-right.lift)}) rotate(${num(-right.turn)} 56.5 48)`,
          },
        ]))
    }
    ;(p.mouth !== void 0 &&
      touches.push([
        "mouth",
        p.mouth.kind === "wave"
          ? {
              d: mouthD(p.mouth),
              fill: "none",
              stroke: INK,
              "stroke-width": 1.5,
              "stroke-linecap": "round",
            }
          : { d: mouthD(p.mouth) },
      ]),
      touches.push([
        "antenna-left",
        { transform: `rotate(${num(p.antennaLeft)} 40 27)` },
      ]),
      touches.push([
        "antenna-right",
        { transform: `rotate(${num(-p.antennaRight)} 56 27)` },
      ]))
    for (let sign of SIGNS) {
      let strength = p.signs[sign]
      strength !== void 0 &&
        touches.push(...signTouches(sign, clamp(strength, 0, 1.2), p.phase))
    }
    return touched(nodes, touches)
  }
  function signTouches(sign, strength, phase2) {
    let shown = num(clamp(strength, 0, 1))
    if (sign === "sparks")
      return SPARKS.map(({ x: x2, y, off }, i) => {
        let tw = Math.max(0, Math.sin(TAU * (phase2 + off)))
        return [
          `spark-${String(i + 1)}`,
          {
            opacity: num(clamp(strength, 0, 1) * tw),
            transform: `translate(${String(x2)} ${String(y)}) rotate(${num(90 * phase2)}) scale(${num(0.6 + 0.7 * tw)})`,
          },
        ]
      })
    let at = SIGN_AT[sign],
      place = (dx, dy, scale, turn = 0) =>
        `translate(${num(at.x + dx)} ${num(at.y + dy)}) rotate(${num(turn)}) scale(${num(SIGN_SCALE * scale)})`
    switch (sign) {
      case "question":
      case "bang":
        return [
          [
            sign,
            {
              opacity: shown,
              transform: place(
                0,
                -1.6 * Math.sin(TAU * phase2),
                strength,
                8 * Math.sin(TAU * phase2 * 0.5)
              ),
            },
          ],
        ]
      case "bulb":
        return [
          [
            sign,
            {
              opacity: shown,
              transform: place(
                0,
                -1.2 * Math.sin(TAU * phase2),
                strength * (1 + 0.05 * Math.sin(TAU * phase2 * 2))
              ),
            },
          ],
        ]
      case "swirl":
        return [
          [
            sign,
            { opacity: shown, transform: place(0, 0, strength, 360 * phase2) },
          ],
        ]
      case "sweat":
        return [
          [
            sign,
            {
              opacity: num(
                clamp(strength, 0, 1) * (phase2 < 0.8 ? 1 : (1 - phase2) / 0.2)
              ),
              transform: place(0, 9 * phase2, 1),
            },
          ],
        ]
      case "vein":
        return [
          [
            sign,
            {
              opacity: shown,
              transform: place(
                0,
                0,
                strength * (0.9 + 0.3 * Math.abs(Math.sin(TAU * phase2)))
              ),
            },
          ],
        ]
      case "puff":
        return [
          [
            sign,
            {
              opacity: num(clamp(strength, 0, 1) * Math.sin(Math.PI * phase2)),
              transform: place(-8 * phase2, -3 * phase2, 0.8 + 0.7 * phase2),
            },
          ],
        ]
      case "dots":
        return [1, 2, 3].map((n) => [
          `dot-${String(n)}`,
          {
            opacity: num(
              clamp(strength, 0, 1) * smooth((phase2 - (n - 1) * 0.22) / 0.12)
            ),
            transform: place(
              (n - 2) * 7,
              -1.2 * Math.sin(TAU * (phase2 + n * 0.15)),
              1
            ),
          },
        ])
      default: {
        let never = sign
        throw new Error(`no such sign: ${String(never)}`)
      }
    }
  }
  function toward(over, e) {
    let mix = (a, b2) => (b2 === void 0 ? a : lerp(a, b2, e)),
      brow = (b2) => ({ turn: b2.turn * e, lift: b2.lift * e })
    return {
      ...REST,
      ...over,
      stretch: mix(REST.stretch, over.stretch),
      tilt: mix(0, over.tilt),
      dx: mix(0, over.dx),
      dy: mix(0, over.dy),
      faceX: mix(0, over.faceX),
      faceY: mix(0, over.faceY),
      eyeW: mix(1, over.eyeW),
      eyeH: mix(1, over.eyeH),
      eyeX: mix(0, over.eyeX),
      eyeY: mix(0, over.eyeY),
      blush: mix(REST.blush, over.blush),
      cheekSize: mix(1, over.cheekSize),
      antennaLeft: mix(0, over.antennaLeft),
      antennaRight: mix(0, over.antennaRight),
      ...(over.brows === void 0
        ? {}
        : { brows: brows(brow(over.brows[0]), brow(over.brows[1])) }),
      signs: Object.fromEntries(
        Object.entries(over.signs ?? {}).map(([k, v]) => [k, v * e])
      ),
    }
  }
  var posedBy = (at) => (nodes, tMs) => {
      let s = Math.max(0, tMs) / 1e3
      return posed(nodes, toward(at(s), arrive(s)))
    },
    MOCHI_EMOTIONS = {
      neutral: posedBy((s) => ({
        antennaLeft: 3 * wave(s, 4.1),
        antennaRight: 3 * wave(s, 4.7, 0.3),
      })),
      // Leaning in: taller, eyes wide, brows up, antennas twitching forward.
      curious: posedBy((s) => ({
        stretch: 1.04,
        tilt: 6 + 2 * wave(s, 2.6),
        eyeW: 1.14,
        eyeH: 1.16,
        brows: brows({ turn: -6, lift: 2 }),
        mouth: OH,
        antennaLeft: 12 + 5 * Math.max(0, wave(s, 1.3)),
        antennaRight: 12 + 5 * Math.max(0, wave(s, 1.3, 0.4)),
      })),
      // Wooden: half-lidded, a flat mouth, low brows, antennas drooping, still.
      taciturn: posedBy(() => ({
        stretch: 0.98,
        eyeH: 0.42,
        eyeY: 0.6,
        brows: brows({ turn: 0, lift: -1.4 }),
        mouth: FLAT,
        blush: 0.35,
        antennaLeft: -8,
        antennaRight: -8,
      })),
      // Hungry (C1542): sagging, eyes down, mouth open, antennas drooping and
      // swaying slowly. Its colour, wan, is `./host-role`'s tint.
      hungry: posedBy((s) => ({
        stretch: 0.95,
        tilt: 2 * wave(s, 3.4),
        eyeH: 0.86,
        eyeY: 1.2,
        mouth: OH,
        blush: 0.3,
        antennaLeft: -14 + 3 * wave(s, 3.4),
        antennaRight: -14 + 3 * wave(s, 3.4, 0.5),
      })),
      // Hopping: squash at the floor, stretch in the air, eyes shut in a smile.
      happy: posedBy((s) => {
        let h = Math.abs(Math.sin((Math.PI * s) / 0.9))
        return {
          stretch: 0.93 + 0.12 * h,
          dy: -4 * h,
          happyEyes: !0,
          mouth: GRIN,
          blush: 1,
          cheekSize: 1.2,
          antennaLeft: 10 * wave(s, 0.9, 0.15),
          antennaRight: 10 * wave(s, 0.9, 0.3),
          signs: { sparks: 1 },
          phase: (s / 1.8) % 1,
        }
      }),
      // Head tilted, one brow up and one down, a crooked mouth.
      perplexed: posedBy((s) => ({
        tilt: -11 + 1.5 * wave(s, 2.2),
        faceX: -1,
        brows: brows({ turn: -14, lift: 3 }, { turn: 10, lift: -0.6 }),
        eyeW: 1.05,
        mouth: { kind: "wave", w: 3.6, amp: 1.1 },
        antennaLeft: 14,
        antennaRight: -10,
      })),
      // Trembling: worried brows, wide darting eyes, a wavy mouth, a sliding drop.
      anxious: posedBy((s) => ({
        stretch: 0.96,
        dx: 0.55 * Math.sin(TAU * 13 * s),
        brows: brows({ turn: -16, lift: 1.6 }),
        eyeW: 0.9,
        eyeH: 1.12,
        eyeX: 1.6 * Math.sign(wave(s, 1.4)),
        mouth: { kind: "wave", w: 4, amp: 0.9 },
        antennaLeft: -10 + 2.5 * Math.sin(TAU * 9 * s),
        antennaRight: -10 + 2.5 * Math.sin(TAU * 9 * s + 1),
        signs: { sweat: 1 },
        phase: (s / 1.6) % 1,
      })),
      // Slumped, a huff every couple of seconds: it rises, sinks, and sighs out.
      frustrated: posedBy((s) => {
        let u = (s / 2.2) % 1,
          huff = u < 0.25 ? smooth(u / 0.25) : 1 - smooth((u - 0.25) / 0.5)
        return {
          stretch: 0.92 + 0.07 * huff,
          faceY: 1,
          brows: brows({ turn: 12, lift: -0.6 }),
          eyeH: 0.62,
          eyeY: 0.6,
          mouth: FROWN,
          antennaLeft: -14 + 6 * huff,
          antennaRight: -14 + 6 * huff,
          signs: { puff: u > 0.3 ? 1 : 0 },
          phase: clamp((u - 0.3) / 0.6, 0, 1),
        }
      }),
      // Tall and shaking, brows hard down, a gritted mouth, flushed, a vein throbbing.
      angry: posedBy((s) => ({
        stretch: 1.06,
        dx: 0.8 * Math.sin(TAU * 9 * s),
        brows: brows({ turn: 24, lift: -1.2 }),
        eyeH: 0.72,
        mouth: GRIT,
        blush: 1,
        cheekSize: 1.3,
        antennaLeft: 14 + 1.5 * Math.sin(TAU * 11 * s),
        antennaRight: 14 + 1.5 * Math.sin(TAU * 11 * s + 0.7),
        signs: { vein: 1 },
        phase: (s / 0.62) % 1,
      })),
      // A slow, proud bow: upright with its eyes shut, then down, then up again.
      ceremonious: posedBy((s) => {
        let u = (s / 3.2) % 1,
          bow =
            u < 0.25
              ? 0
              : u < 0.5
                ? smooth((u - 0.25) / 0.25)
                : u < 0.75
                  ? 1 - smooth((u - 0.5) / 0.25)
                  : 0
        return {
          stretch: 1.03 - 0.11 * bow,
          faceY: -1 + 4 * bow,
          happyEyes: !0,
          mouth: SMILE,
          blush: 0.95,
          antennaLeft: 6 - 22 * bow,
          antennaRight: 6 - 22 * bow,
          signs: { sparks: 0.9 },
          phase: (s / 2.4) % 1,
        }
      }),
      // Asking: a question mark pops in and bobs, head tilting, brows up, mouth round.
      question: posedBy((s) => ({
        tilt:
          8 *
          Math.sign(wave(s, 2.4, 0.25)) *
          smooth(Math.abs(wave(s, 2.4, 0.25)) * 3),
        brows: brows({ turn: -8, lift: 2.4 }),
        eyeW: 1.08,
        eyeH: 1.08,
        mouth: OH,
        antennaLeft: 12,
        antennaRight: 12,
        signs: { question: pop(s, 0.05, 0.42) },
        phase: (s / 1.6) % 1,
      })),
      // Lost: a swirl spinning, the head wobbling, eyes wandering, brows see-sawing.
      confusion: posedBy((s) => ({
        tilt: 7 * wave(s, 1.8),
        eyeW: 0.9,
        eyeH: 0.9,
        eyeX: 1.5 * wave(s, 1.1),
        brows: brows(
          { turn: -10 * wave(s, 1.8), lift: 1.4 },
          { turn: 10 * wave(s, 1.8), lift: 1.4 }
        ),
        mouth: { kind: "wave", w: 3.4, amp: 1 },
        antennaLeft: 10 * wave(s, 1.5),
        antennaRight: -10 * wave(s, 1.5, 0.2),
        signs: { swirl: pop(s, 0, 0.4) },
        phase: (s / 1.4) % 1,
      })),
      // Raising one: a bang pops, it starts back and stiffens, brows knit.
      issue: posedBy((s) => {
        let start = s < 0.5 ? Math.sin((Math.PI * s) / 0.5) : 0
        return {
          stretch: 1.04 + 0.02 * start,
          dy: -1.5 * start,
          brows: brows({ turn: 9, lift: 0.4 }),
          eyeW: 1.1,
          eyeH: 1.1,
          mouth: FLAT,
          antennaLeft: 11 + 4 * Math.max(0, wave(s, 2.1)),
          antennaRight: 11 + 4 * Math.max(0, wave(s, 2.1, 0.5)),
          signs: { bang: pop(s, 0.05, 0.36) },
          phase: (s / 1.2) % 1,
        }
      }),
      // Aha: a bulb lights over it, it springs up, eyes wide, a small smile.
      intuition: posedBy((s) => {
        let spring = s < 0.6 ? Math.sin((Math.PI * s) / 0.6) : 0
        return {
          stretch: 1.03 + 0.03 * spring,
          dy: -1.2 * spring,
          brows: brows({ turn: -6, lift: 2.6 }),
          eyeW: 1.16,
          eyeH: 1.18,
          mouth: SMILE,
          blush: 0.9,
          antennaLeft: 14,
          antennaRight: 14,
          signs: { bulb: pop(s, 0, 0.45) },
          phase: (s / 1.8) % 1,
        }
      }),
      // Holding back: three dots fill in, eyes slide aside, one brow up, a sway.
      hesitation: posedBy((s) => ({
        stretch: 0.98,
        tilt: -3 + 2 * wave(s, 2.4),
        eyeX: -1.8,
        eyeY: 0.8,
        brows: brows({ turn: 0, lift: 0 }, { turn: -10, lift: 2 }),
        mouth: { kind: "wave", w: 3, amp: 0.6 },
        antennaLeft: 0,
        antennaRight: -9,
        signs: { dots: 1 },
        phase: (s / 1.8) % 1,
      })),
    }

  // src/brand/host-role.ts
  var ROLE_LOOKS = {
    "tin-owlet": {
      default: { theme: "tin", costume: [] },
      analyst: { theme: "slate", costume: ["tie"], prop: "clipboard" },
      coach: { theme: "field", costume: ["cap", "whistle"] },
      fan: { theme: "team", costume: ["scarf"], prop: "pennant" },
      presenter: { theme: "tin", costume: ["bow-tie"], prop: "microphone" },
    },
    mochi: {
      default: { theme: "honey", costume: [] },
      analyst: { theme: "slate", costume: ["tie"], prop: "clipboard" },
      coach: { theme: "field", costume: ["cap", "whistle"] },
      fan: { theme: "team", costume: ["scarf"], prop: "pennant" },
      presenter: { theme: "honey", costume: ["bow-tie"], prop: "microphone" },
    },
  }
  var EVERYDAY = {
    "tin-owlet": ROLE_LOOKS["tin-owlet"].default,
    mochi: ROLE_LOOKS.mochi.default,
  }

  // src/brand/host-tin-owlet.ts
  var FOLDED = -180,
    REST2 = {
      lidLeft: 0,
      lidRight: 0,
      slant: 0,
      lowLid: 0,
      tuftLeft: 0,
      tuftRight: 0,
      beak: 0,
      wingLeft: FOLDED,
      wingRight: FOLDED,
      x: 0,
      y: 0,
      tilt: 0,
      stretch: 0,
      lookX: 0,
      lookY: 0,
    },
    phase = (s, period) => (((s / period) % 1) + 1) % 1,
    wave2 = (s, period, shift = 0) => Math.sin(TAU * (s / period + shift)),
    between = (p, from, to) => smooth((p - from) / (to - from)),
    g = (transform, opacity, children) =>
      el("g", { transform, opacity: num(clamp(opacity, 0, 1)) }, children),
    path = (attrs) => el("path", attrs),
    circle = (cx, cy, r, fill) => el("circle", { cx, cy, r, fill }),
    sweat = (x2, y, opacity) =>
      g(`translate(${num(x2)} ${num(y)}) scale(1.4)`, opacity, [
        path({
          d: "M0 -5C2.6 -1 3.6 1.2 3.6 2.6A3.6 3.6 0 0 1 -3.6 2.6C-3.6 1.2 -2.6 -1 0 -5Z",
          fill: "#9fdcff",
          stroke: "#e8f7ff",
          "stroke-width": 0.6,
        }),
        circle(-1.2, 1.6, 0.9, "#ffffff"),
      ]),
    puff = (x2, y, size, opacity) =>
      g(`translate(${num(x2)} ${num(y)}) scale(${num(size)})`, opacity, [
        circle(0, 0, 3.4, "#f4f7fa"),
        circle(-3, 1.4, 2.4, "#f4f7fa"),
        circle(3, 1.4, 2.4, "#f4f7fa"),
      ]),
    spark = (x2, y, size, turn, opacity) =>
      g(
        `translate(${num(x2)} ${num(y)}) rotate(${num(turn)}) scale(${num(size)})`,
        opacity,
        [
          path({
            d: "M0 -6L1.4 -1.4L6 0L1.4 1.4L0 6L-1.4 1.4L-6 0L-1.4 -1.4Z",
            fill: "#fff1b0",
          }),
        ]
      ),
    question = (x2, y, opacity) =>
      g(`translate(${num(x2)} ${num(y)}) scale(1.35)`, opacity, [
        path({
          d: "M-3.4 -4.2C-3.4 -8.6 3.4 -8.6 3.4 -4.2C3.4 -1.2 0 -1.4 0 2",
          fill: "none",
          stroke: "#4ff0d8",
          "stroke-width": 2.4,
          "stroke-linecap": "round",
        }),
        circle(0, 6, 1.4, "#4ff0d8"),
      ]),
    vein = (x2, y, size, opacity) =>
      g(`translate(${num(x2)} ${num(y)}) scale(${num(size)})`, opacity, [
        path({
          d: "M-1.2 -5Q-1.2 -1.2 -5 -1.2M1.2 -5Q1.2 -1.2 5 -1.2M-1.2 5Q-1.2 1.2 -5 1.2M1.2 5Q1.2 1.2 5 1.2",
          fill: "none",
          stroke: "#ff5a4f",
          "stroke-width": 1.8,
          "stroke-linecap": "round",
        }),
      ]),
    dot = (x2, y, opacity) =>
      g(`translate(${num(x2)} ${num(y)})`, opacity, [
        circle(0, 0, 2.6, "#d7e0e8"),
      ]),
    neutral = (s) => ({
      pose: {
        ...REST2,
        lidLeft: 0.12,
        lidRight: 0.12,
        tilt: 1.4 * wave2(s, 7.7),
      },
      effects: [],
    }),
    curious = (s) => {
      let side = clamp(1.8 * wave2(s, 4), -1, 1),
        twitch = Math.max(0, wave2(s, 2, 0.1)) ** 8
      return {
        pose: {
          ...REST2,
          tilt: 13 * side,
          x: 2 * side,
          tuftLeft: -20 - 12 * twitch,
          tuftRight: -20 - 12 * twitch,
          beak: 0.12,
          stretch: 0.04,
          y: -1,
          lookX: 0.8 * side,
          lookY: -1,
        },
        effects: [],
      }
    },
    taciturn = (s) => {
      let p = phase(s, 5),
        fade = 1 - between(p, 0.85, 0.97)
      return {
        pose: {
          ...REST2,
          lidLeft: 0.55,
          lidRight: 0.55,
          slant: -3,
          tuftLeft: 12,
          tuftRight: 12,
          stretch: -0.02,
          lookX: -1.2,
        },
        effects: [0, 1, 2].map((i) =>
          dot(
            68 + 7 * i,
            20,
            between(p, 0.15 + 0.18 * i, 0.22 + 0.18 * i) * fade
          )
        ),
      }
    },
    happy = (s) => {
      let hop = Math.abs(Math.sin((TAU / 2) * (s / 0.9))),
        flap = wave2(s, 0.45)
      return {
        pose: {
          ...REST2,
          lowLid: 0.62,
          tuftLeft: -16,
          tuftRight: -16,
          beak: 0.3,
          wingLeft: 25 + 22 * flap,
          wingRight: 25 + 22 * flap,
          y: -5 * hop,
          stretch: 0.05 * (hop - 0.5),
        },
        effects: [
          spark(14, 24, 1, 40 * s, Math.max(0, wave2(s, 1.1))),
          spark(84, 30, 0.8, -50 * s, Math.max(0, wave2(s, 1.1, 0.4))),
          spark(78, 12, 0.6, 30 * s, Math.max(0, wave2(s, 1.1, 0.7))),
        ],
      }
    },
    perplexed = (s) => ({
      pose: {
        ...REST2,
        lidLeft: 0.42,
        lidRight: 0,
        slant: -6,
        tuftLeft: 16,
        tuftRight: -12,
        beak: 0.15,
        wingRight: 36 + 10 * wave2(s, 0.34),
        tilt: -9 + 1.2 * wave2(s, 2.6),
        lookX: -0.6,
        lookY: -1,
      },
      effects: [question(80, 14 + 1.5 * wave2(s, 1.4), 1)],
    }),
    anxious = (s) => {
      let drip = phase(s, 1.4),
        dart = clamp(3 * wave2(s, 1.8), -1, 1)
      return {
        pose: {
          ...REST2,
          lidLeft: 0.22,
          lidRight: 0.22,
          slant: 20,
          tuftLeft: 30,
          tuftRight: 30,
          beak: 0.14 * Math.max(0, Math.sign(wave2(s, 0.15))),
          wingLeft: -72 + 7 * wave2(s, 0.11),
          wingRight: -72 + 7 * wave2(s, 0.11, 0.5),
          x: 0.5 * wave2(s, 0.077) + 0.3 * wave2(s, 0.058),
          tilt: 0.8 * wave2(s, 0.091),
          stretch: -0.02,
          lookX: 1.3 * dart,
        },
        effects: [
          sweat(72, 24 + 16 * drip, drip < 0.85 ? 1 : (1 - drip) / 0.15),
        ],
      }
    },
    frustrated = (s) => {
      let p = phase(s, 2.6),
        fling = between(p, 0.04, 0.2) * (1 - between(p, 0.42, 0.62)),
        slump = between(p, 0.45, 0.65) * (1 - between(p, 0.9, 1)),
        sigh = between(p, 0.5, 0.95)
      return {
        pose: {
          ...REST2,
          lidLeft: 0.45 - 0.25 * fling,
          lidRight: 0.45 - 0.25 * fling,
          slant: -6,
          tuftLeft: 20 - 30 * fling,
          tuftRight: 20 - 30 * fling,
          beak: 0.5 * fling + 0.2 * slump,
          wingLeft: FOLDED + (FOLDED * -1 + 55) * fling + 100 * slump,
          wingRight: FOLDED + (FOLDED * -1 + 55) * fling + 100 * slump,
          y: -2 * fling + 2.2 * slump,
          stretch: 0.04 * fling - 0.05 * slump,
        },
        effects: [
          puff(
            50 + 18 * sigh,
            57 - 10 * sigh,
            0.5 + 0.6 * sigh,
            0.85 * Math.sin(Math.PI * sigh)
          ),
        ],
      }
    },
    angry = (s) => {
      let p = phase(s, 0.9),
        stamp = Math.abs(wave2(s, 1.6))
      return {
        pose: {
          ...REST2,
          lidLeft: 0.42,
          lidRight: 0.42,
          slant: -24,
          tuftLeft: -24,
          tuftRight: -24,
          beak: 0.25 + 0.25 * stamp,
          wingLeft: -45 + 22 * stamp,
          wingRight: -45 + 22 * stamp,
          x: 1.1 * wave2(s, 0.11),
          y: 1,
          stretch: -0.04,
        },
        effects: [
          puff(30 - 5 * p, 18 - 12 * p, 0.7 + 0.7 * p, Math.sin(Math.PI * p)),
          puff(66 + 5 * p, 18 - 12 * p, 0.7 + 0.7 * p, Math.sin(Math.PI * p)),
          vein(72, 28, 0.9 + 0.2 * stamp, 1),
        ],
      }
    },
    ceremonious = (s) => {
      let p = phase(s, 3.2),
        tada = between(p, 0.02, 0.18) * (1 - between(p, 0.45, 0.6)),
        bow = between(p, 0.5, 0.65) * (1 - between(p, 0.85, 0.98)),
        burst = between(p, 0.1, 0.25) * (1 - between(p, 0.35, 0.5))
      return {
        pose: {
          ...REST2,
          lidLeft: 0.6 * bow,
          lidRight: 0.6 * bow,
          lowLid: 0.4 * tada,
          tuftLeft: -12 * tada + 10 * bow,
          tuftRight: -12 * tada + 10 * bow,
          beak: 0.2 * tada,
          wingLeft: FOLDED + 205 * tada,
          wingRight: FOLDED + 205 * tada + 150 * bow,
          y: -2 * tada + 3 * bow,
          tilt: 6 * bow,
          stretch: 0.05 * tada - 0.06 * bow,
        },
        effects: [
          spark(16, 22, 0.7 + 0.5 * burst, 90 * p, burst),
          spark(80, 18, 0.6 + 0.6 * burst, -90 * p, burst),
          spark(48, 6, 0.5 + 0.4 * burst, 60 * p, burst),
        ],
      }
    },
    wingAngle = (side, elevation) =>
      side === "right" ? -elevation : 180 + elevation
  function posed2(nodes, pose, effects, s, moment) {
    let out = nodes,
      pointWith = moment.pointing
        ? moment.aim.x >= 0
          ? "right"
          : "left"
        : void 0
    for (let side of ["left", "right"]) {
      let cx = TIN_OWLET_RIG.lens[side],
        lid = side === "left" ? pose.lidLeft : pose.lidRight,
        slant = side === "left" ? -pose.slant : pose.slant
      ;((out = moved(
        out,
        `lid-${side}`,
        `rotate(${num(slant)} ${num(cx)} ${num(TIN_OWLET_RIG.eyeLine)}) translate(0 ${num(TIN_OWLET_RIG.lidTravel * clamp(lid, 0, 1))})`
      )),
        (out = moved(
          out,
          `low-lid-${side}`,
          `translate(0 ${num(-8 * clamp(pose.lowLid, 0, 1))})`
        )))
      let tuft = side === "left" ? -pose.tuftLeft : pose.tuftRight,
        root = TIN_OWLET_RIG.tuftRoot[side]
      out = moved(
        out,
        `tuft-${side}`,
        `rotate(${num(tuft)} ${num(root.x)} ${num(root.y)})`
      )
      let angle =
        pointWith === side
          ? (Math.atan2(moment.aim.y, moment.aim.x) * 180) / Math.PI -
            pose.tilt +
            2.5 * Math.sin(TAU * (s / 1.3))
          : wingAngle(side, side === "left" ? pose.wingLeft : pose.wingRight)
      out = moved(out, `wing-${side}`, `rotate(${num(angle)})`)
    }
    let open = clamp(pose.beak, 0, 1)
    return (
      (out = moved(out, "beak-low", `translate(0 ${num(5 * open)})`)),
      (out = moved(
        out,
        "mouth",
        `translate(48 51.3) scale(${num(1 + 0.9 * open)} ${num(1 + 3.8 * open)}) translate(-48 -51.3)`
      )),
      !moment.pointing &&
        (pose.lookX !== 0 || pose.lookY !== 0) &&
        (out = changed(out, "eyes", (attrs) => ({
          ...attrs,
          transform:
            `translate(${num(pose.lookX)} ${num(pose.lookY)}) ${String(attrs.transform ?? "")}`.trimEnd(),
        }))),
      (out = moved(
        out,
        "figure",
        `translate(${num(pose.x)} ${num(pose.y)}) rotate(${num(pose.tilt)} 48 84) translate(48 84) scale(${num(1 - 0.4 * pose.stretch)} ${num(1 + pose.stretch)}) translate(-48 -84)`
      )),
      [...out, ...effects]
    )
  }
  var drawn = (loop) => (nodes, tMs, moment) => {
      let s = Math.max(0, tMs) / 1e3,
        { pose, effects } = loop(s)
      return posed2(nodes, pose, effects, s, moment)
    },
    TIN_OWLET_EMOTIONS = {
      neutral: drawn(neutral),
      curious: drawn(curious),
      taciturn: drawn(taciturn),
      // Hungry moves as taciturn does until a rig pass gives it motion of its
      // own; its colour is what tells it apart (`./host-role`, C1542).
      hungry: drawn(taciturn),
      happy: drawn(happy),
      perplexed: drawn(perplexed),
      anxious: drawn(anxious),
      frustrated: drawn(frustrated),
      angry: drawn(angry),
      ceremonious: drawn(ceremonious),
    }

  // src/brand/host.ts
  var SHARED_EMOTIONS = [
      "neutral",
      "curious",
      "taciturn",
      "happy",
      "perplexed",
      "anxious",
      "frustrated",
      "angry",
      "ceremonious",
      // The owner, 2026-11-26: "when they're hungry, they can actually change
      // color" (C1542). Its colour is `./host-role`'s tint.
      "hungry",
    ],
    EMOTIONS = {
      "tin-owlet": [...SHARED_EMOTIONS],
      // The owner's own beats (2026-11-24): "questions, confusion, issues,
      // intuitions. And hesitations."
      mochi: [
        ...SHARED_EMOTIONS,
        "question",
        "confusion",
        "issue",
        "intuition",
        "hesitation",
      ],
    }
  function ticks(seed, every, spread, untilS) {
    let r = Le(seed),
      out = []
    for (let s = 0.6 + r() * every; s <= untilS; s += every + r() * spread)
      out.push({ s, a: r(), b: r(), c: r() })
    return out
  }
  function blinkAt(seed, s) {
    let closed = 0
    for (let b2 of ticks(seed, 2.3, 3.2, s))
      for (let at of b2.a < 0.22 ? [b2.s, b2.s + 0.3] : [b2.s]) {
        let p = (s - at) / 0.19
        p >= 0 && p <= 1 && (closed = Math.max(closed, 1 - Math.abs(2 * p - 1)))
      }
    return smooth(closed)
  }
  function glanceAt(seed, s) {
    let last = ticks(seed ^ 2654435769, 1.4, 2.2, s).at(-1)
    return last === void 0 || last.c < 0.33
      ? { x: 0, y: 0 }
      : { x: (last.a - 0.5) * 0.7, y: (last.b - 0.5) * 0.4 }
  }
  function idleAt(seed, tMs) {
    let s = Math.max(0, tMs) / 1e3
    return {
      blink: blinkAt(seed, s),
      breath: Math.sin((TAU * s) / 3.4),
      glance: glanceAt(seed, s),
      keyTurn: 130 * s,
    }
  }
  return __toCommonJS(live_entry_exports)
})()
