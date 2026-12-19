// The essay's stage data: the owner's raw reading (the take and each phone clip, read before any
// cleanup) and the agents' syllables, remapped from source time onto the essay's timeline through the
// cut list, then VOICE-LAB's game, misheard moments and retention over it. Mochi speaks the owner's
// syllables; Tin Bird speaks the agents' and its own lines'.
// Usage: node stagedata.js <lab dir> <essay.json> <build dir> <out.json>   (run from the essay's folder)
const fs = require("fs")
const path = require("path")
const [lab, cfg, B, out] = process.argv.slice(2)
const L = (f) => require(path.resolve(lab, f))
const { readWordsDoc, misheardMoments, redact } = L("misheard.js")
const { retention, RETENTION_WEIGHTS } = L("retention.js")
const { game } = L("game.js")
const J = (f) => JSON.parse(fs.readFileSync(f, "utf8"))
const E = J(cfg)
const C = J(`${B}/cut.json`)
const RO = J(E.take.owner.reading)
const MO = J(E.take.owner.map)
const AGENTS = Object.entries(E.take.agents).map(([who, a]) => ({
  who,
  R: J(a.reading),
  map: J(a.map),
}))
// phone clips, each read raw on its own
const PHONE = Object.fromEntries(
  Object.entries(E.phone).map(([name, p]) => [name, J(p.reading)])
)
const TICK = RO.tick
const N = Math.ceil(C.dur / TICK)
// Corrections to the owner's heard words: [heard, said, sure, cause?]. A transcriber's slip costs
// nothing; the cause "enunciation" (a word said so it was heard as another) is the speaker's.
const FIXES = E.fixes
// Corrections to the agents' heard words, for captions: [heard, said]
const IV_FIXES = E.interviewerFixes || []

const toConcat = (map, s) => {
  for (const [c, a, b] of map) if (s >= a && s < b) return c + (s - a)
  return null
}
const fromConcat = (map, c) => {
  for (const [c0, a, b] of map)
    if (c >= c0 && c < c0 + (b - a)) return a + (c - c0)
  return null
}
const pieces = []
for (const t of C.turns)
  for (const p of t.pieces)
    pieces.push({ ...p, who: t.who, src: t.src, n: t.n })
const pieceAtEssay = (tau) => pieces.find((p) => tau >= p.t0 && tau < p.t1)
const toEssay = (src, who, s) => {
  const p = pieces.find(
    (q) => q.src === src && q.who === who && s >= q.a && s < q.b
  )
  return p ? { tau: p.t0 + (s - p.a) / p.f, p } : null
}

// ticks
const silent = { lv: 0, f0: null, c: "silent", pause: 0 }
const ticks = new Array(N)
for (let i = 0; i < N; i++) {
  const tau = i * TICK
  const p = pieceAtEssay(tau)
  if (!p || p.who !== "ow") {
    ticks[i] = silent
    continue
  }
  const s = p.a + (tau - p.t0) * p.f
  if (PHONE[p.src]) {
    const R = PHONE[p.src]
    ticks[i] =
      R.ticks[Math.min(R.ticks.length - 1, Math.floor(s / TICK))] || silent
    continue
  }
  const c = toConcat(MO, s)
  ticks[i] =
    c == null
      ? silent
      : RO.ticks[Math.min(RO.ticks.length - 1, Math.floor(c / TICK))] || silent
}
// events: t0 must land in a kept owner piece; t1 clipped to that piece; pause kinds dropped when clipped
const PAUSEY = new Set(["hesitate", "dryOut", "breath"])
const events = []
const place = (e, src, sOf) => {
  const s0 = sOf(e.t0)
  const s1 = sOf(e.t1)
  if (s0 == null) return
  const m = toEssay(src, "ow", s0)
  if (!m) return
  const full = s1 == null ? null : s1
  let t1 = full == null ? m.p.t1 : m.p.t0 + (full - m.p.a) / m.p.f
  const clipped = t1 > m.p.t1
  if (clipped && PAUSEY.has(e.kind)) return
  t1 = Math.min(t1, m.p.t1)
  const o = { ...e, t0: m.tau, t1 }
  if (o.len != null) o.len = o.len / m.p.f
  events.push(o)
}
for (const e of RO.events) place(e, "take", (c) => fromConcat(MO, c))
for (const [src, R] of Object.entries(PHONE))
  for (const e of R.events) place(e, src, (s) => s)
// the owner's words, in essay time, with fixes
const words = []
const capWords = []
for (const p of pieces)
  for (const [w, s, e] of p.words) {
    const a = p.t0 + Math.max(0, s - p.a) / p.f
    const b = Math.max(a, p.t0 + Math.min(p.b - p.a, e - p.a) / p.f)
    if (p.who === "ow")
      words.push([w, Number(a.toFixed(3)), Number(b.toFixed(3)), 0.9])
    capWords.push({ who: p.who, w, a, b })
  }
// whisper's own word probabilities, for the owner's take words
const probs = new Map()
for (const w of J("words.json").words)
  probs.set(`${w.text}@${(w.startMs / 1000).toFixed(2)}`, w.p ?? w.probability)
const fixes = []
const low = words.map((w) => w[0].toLowerCase().replace(/[^a-z0-9' ]/g, ""))
for (const [heard, said, sure, cause] of FIXES) {
  const h = heard
    .toLowerCase()
    .replace(/[^a-z0-9' ]/g, "")
    .split(" ")
  for (let i = 0; i + h.length <= low.length; i++)
    if (h.every((x, k) => low[i + k] === x)) {
      fixes.push({
        at: [i, i + h.length],
        said,
        sure: sure ? 0.95 : 0.6,
        ...(cause ? { cause } : {}),
      })
      break
    }
}
const doc = {
  schema: "voice-words/1",
  take: { file: "essay", seconds: C.dur },
  heard_by: "whisper small.en",
  corrected_by: "Claude, by ear from context",
  words,
  fixes,
}
const R = { tick: TICK, dur: C.dur, ticks, events, syl: [] }
const mis = misheardMoments(readWordsDoc(doc), events)
const evs = events
  .concat(mis)
  .sort((a, b) => a.t0 - b.t0 || a.kind.localeCompare(b.kind))
const spans = (who) =>
  C.turns
    .filter((t) => t.who === who)
    .map((t) => [t.pieces[0].t0, t.pieces.at(-1).t1])
const agent = [
  ...AGENTS.flatMap(({ who }) => spans(who)),
  ...spans("tb"),
  ...spans("demo"),
  C.title,
  C.end,
].sort((a, b) => a[0] - b[0])
const T = game({ ...R, events: evs }, agent)
const V = retention(T.evs, ticks, TICK, T.pops, RETENTION_WEIGHTS)
// the same take with the "stop" mishear put on the transcriber, for the before/after figure
const V0 = retention(
  T.evs.map((e) =>
    e.cause && e.cause.kind === "enunciation" ? { ...e, cause: null } : e
  ),
  ticks,
  TICK,
  T.pops,
  RETENTION_WEIGHTS
)
// Mochi speaks the owner's syllables (the owner's call); Tin Bird speaks the interviewer's and its own lines'
const spoken = []
for (const [c, prom] of RO.syl) {
  const s = fromConcat(MO, c)
  if (s == null) continue
  const m = toEssay("take", "ow", s)
  if (m) spoken.push([m.tau, prom])
}
for (const [src, R] of Object.entries(PHONE))
  for (const [s, prom] of R.syl) {
    const m = toEssay(src, "ow", s)
    if (m) spoken.push([m.tau, prom])
  }
spoken.sort((a, b) => a[0] - b[0])
const tinSpoken = []
for (const { who, R, map } of AGENTS)
  for (const [c, prom] of R.syl) {
    const s = fromConcat(map, c)
    if (s == null) continue
    const m = toEssay("take", who, s)
    if (m) tinSpoken.push([m.tau, prom])
  }
for (const t of C.turns)
  if (t.who === "tb") {
    const R = J(t.file.replace("/lines/", "/R/").replace(/\.wav$/, ".json"))
    for (const [s, prom] of R.syl) tinSpoken.push([t.pieces[0].t0 + s, prom])
  }
tinSpoken.sort((a, b) => a[0] - b[0])
// captions: corrected and redacted words, grouped into lines per turn
const fixedText = new Map()
fixes.forEach((f) => {
  for (let i = f.at[0]; i < f.at[1]; i++)
    fixedText.set(i, i === f.at[0] ? f.said : "")
})
let oi = 0
const cap = capWords.map((c) => {
  let w = c.w
  if (c.who === "ow") {
    if (fixedText.has(oi)) w = fixedText.get(oi)
    oi++
  }
  return { ...c, w }
})
const caps = []
let cur = null
for (const c of cap) {
  if (!c.w) {
    if (cur) cur.b = c.b
    continue
  }
  if (
    !cur ||
    cur.who !== c.who ||
    `${cur.text} ${c.w}`.length > 44 ||
    c.a - cur.b > 0.6
  ) {
    cur = { who: c.who, a: c.a, b: c.b, text: c.w }
    caps.push(cur)
  } else {
    // a token the transcriber split off its number ("94", ".3%"; "46", "-yard") joins it again
    cur.text += /^[.%,]|^-[a-z]/.test(c.w) ? c.w : ` ${c.w}`
    cur.b = c.b
  }
}
// Words a transcriber hears the same wrong way every time ("cake" for kick), fixed in every caption, the
// owner's and the agents': [heard, said], whole words. A mishear the game should cost stays in "fixes".
const CAP_FIXES = (E.captionFixes || []).map(([h, s]) => [
  new RegExp(`\\b${h}\\b`, "g"),
  s,
])
for (const c of caps) {
  for (const [h, s] of IV_FIXES) c.text = c.text.replace(h, s)
  for (const [h, s] of CAP_FIXES) c.text = c.text.replace(h, s)
  const r = redact(c.text)
  c.text = r.text
  c.masked = r.masked
}
const masked = caps.filter((c) => c.masked).length
const turnsOut = C.turns.map((t) => ({
  n: t.n,
  who: t.who,
  t0: t.pieces[0].t0,
  t1: t.pieces.at(-1).t1,
}))
fs.writeFileSync(
  out,
  JSON.stringify({
    dur: C.dur,
    tick: TICK,
    title: C.title,
    cards: C.cards || [],
    end: C.end,
    F: T.F,
    pops: T.pops,
    evs: T.evs,
    agent,
    iv: AGENTS.flatMap(({ who }) => spans(who)).sort((a, b) => a[0] - b[0]),
    tin: spans("tb"),
    tinText: C.turns.filter((t) => t.who === "tb").map((t) => t.text),
    demo: spans("demo"),
    spoken,
    tinSpoken,
    ret: Array.from(V.curve),
    caps,
    turns: turnsOut,
    speed: C.speed,
  })
)
const kinds = {}
for (const e of T.evs) kinds[e.kind] = (kinds[e.kind] || 0) + 1
process.stdout.write(
  `${JSON.stringify({
    dur: C.dur,
    evs: T.evs.length,
    kinds,
    mis: mis.length,
    fixes: fixes.length,
    pops: T.pops.length,
    end: V.end,
    endIfTranscriber: V0.end,
    enunciation: T.evs
      .filter((e) => e.cause && e.cause.kind === "enunciation")
      .map((e) => [e.t0, e.heard, e.said]),
    caps: caps.length,
    masked,
    spoken: spoken.length,
    outs: T.F.at(-1).outs,
    score: T.F.at(-1).score,
  })}\n`
)
