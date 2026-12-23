// Session-only (not committed): "Time is the first-class thing" (forcing moments, cut B), landscape, frame by frame over main's rig.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { hostAt, type Beat } from "@some-ui/styles/brand/host"
import { M } from "./__moments-lib"

const S = process.env.S!
const W = 960, H = 540, FPS = 24
const TL = JSON.parse(readFileSync(`${S}/fe/timeline.json`, "utf8"))
const P = JSON.parse(readFileSync(`${S}/fe/poses.json`, "utf8"))
const C = JSON.parse(readFileSync(`${S}/fe/cards.json`, "utf8"))
const b64 = (s: string) => Buffer.from(s).toString("base64")
const smooth = (p: number) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q) }
const lerp = (a: number, b: number, e: number) => a + (b - a) * e
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const FONT = "Outfit, Inter, sans-serif"
const T = (x: number, y: number, size: number, text: string, fill = "#fff", weight = 800, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${FONT}" font-weight="${weight}" font-size="${size}" fill="${fill}">${esc(text)}</text>`
const GOLD = "#d9b25a", RED = "#aa0000", NAVY = "#0b1a2a", STEEL = "#9fb7c8", INK = "#0f1720"

type Word = { w: string; s: number; e: number }
type Line = { id: string; who: "mochi" | "tin"; kind: string; mark?: string; text: string; start: number; end: number; words: Word[]; section: string; score: number[]; scoreBefore: number[] }
type Scene = { kind: string; start: number; end: number; id?: string; mark?: string; moment?: string; score?: number[]; scoreBefore?: number[]; section?: string }
const LINES = TL.lines as Line[]
const SCENES = TL.scenes as Scene[]

// ---- the agent's proposed emotion notes on the owner's words (the owner may override any) ----
const NOTE: Record<string, [string, number]> = {
  time: ["intuition", 1], clock: ["intuition", 0.9], tree: ["curious", 0.7], shrinks: ["curious", 0.7], forcing: ["intuition", 0.9],
  uncountable: ["perplexed", 0.6], strategy: ["intuition", 0.8], disciplined: ["intuition", 0.8], scripted: ["intuition", 0.7],
  steady: ["intuition", 0.6], intuition: ["intuition", 0.8], wrong: ["ceremonious", 0.7], over: ["intuition", 0.7], plainly: ["frustrated", 0.5],
}
const TINT: Record<string, string> = { intuition: "#f2c14e", curious: "#7fb7e6", frustrated: "#ef6b57", perplexed: "#c3a6ff", ceremonious: "#ffb300" }
const noteOf = (w: string) => NOTE[w.toLowerCase().replace(/[^a-z]/g, "")]

// ---- the cast ----
const ms = (x: number) => Math.round(x * 1000)
const mochiWords = LINES.filter((l) => l.who === "mochi").flatMap((l) => l.words.map((w) => {
  const n = noteOf(w.w); return { startMs: ms(w.s), endMs: ms(w.e), ...(n ? { notes: [{ emotion: n[0], weight: n[1] }] } : {}) }
}))
const MOMENTS = (TL.scenes as Scene[]).filter((x) => x.kind === "moment")
const MOCHI: Beat[] = (P.segs as [number, string][]).map(([s, pose]) => {
  const m = MOMENTS.find((x) => s >= x.start && s < x.end)
  const out = pose === "out" || pose === "glance"
  const react = m && out ? (m.mark === "right" ? { emotion: "ceremonious", animation: "nfl-celebration" } : m.mark === "wrong" ? { emotion: "angry" } : { emotion: "perplexed" }) : undefined
  return { atMs: ms(s), character: "mochi", emotion: out ? "neutral" : "anxious", ...(react ?? {}),
    shot: "close-up", placement: "center", speaking: !react, words: mochiWords }
}) as unknown as Beat[]
const TIN: Beat[] = []
{
  let t = 0
  for (const l of LINES.filter((x) => x.who === "tin")) {
    if (l.start - 0.4 > t) TIN.push({ atMs: ms(t), character: "tin-owlet", role: "presenter", emotion: "neutral", shot: "close-up", placement: "center", speaking: false } as unknown as Beat)
    const verdict = l.kind === "verdict"
    const emotion = l.mark === "right" ? "happy" : l.mark === "wrong" ? "taciturn" : l.mark === "split" ? "perplexed" : l.id === "t10" ? "happy" : verdict ? "neutral" : "curious"
    TIN.push({ atMs: ms(Math.max(t, l.start - 0.4)), character: "tin-owlet", role: verdict ? "analyst" : "presenter", emotion, shot: "close-up", placement: "center", speaking: true,
      words: l.words.map((w) => ({ startMs: ms(w.s), endMs: ms(w.e) })) } as unknown as Beat)
    t = l.end + 0.3
  }
}
const cast = (beats: Beat[], seed: number, tS: number, size: number) => {
  const f = hostAt(beats, seed, ms(tS), { x: 0, y: 0, width: size, height: size })
  return f ? `<image width="${size}" height="${size}" opacity="${f.opacity}" href="data:image/svg+xml;base64,${b64(f.svg)}"/>` : ""
}


// ---- the stadium board: germane, dated call-outs in the stands (preview; items are the owner's examples) ----
const BOARD = (process.env.BOARD ?? "A") as "A" | "B" | "none"
const FIT = JSON.parse(readFileSync(`${S}/fe/board_fit.json`, "utf8")) as Record<string, { lines: string[]; size: number }>
const ITEMS = [{"tag": "INSIGHT", "text": "2 SCORES DOWN, 1:00 LEFT \u00b7 0 OF 169 WON"}, {"tag": "INSIGHT", "text": "WHEN ONLY GOING CAN WIN \u00b7 TEAMS GO 94%"}, {"tag": "", "text": "TIME IS THE FIRST-CLASS THING"}, {"tag": "INSIGHT", "text": "ABOUT 5 DRIVES A HALF \u00b7 EVERY TEAM, EVERY YEAR"}, {"tag": "THE DATA", "text": "NFLVERSE PLAY-BY-PLAY \u00b7 2019 TO 2026 WEEK 12"}]
const LED = `<pattern id="ledfine" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#000" opacity="0.18"/><rect x="0.2" y="0.2" width="0.6" height="0.6" fill="#fff" opacity="0.05"/></pattern><pattern id="led" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#000" opacity="0.45"/><circle cx="1.5" cy="1.5" r="1" fill="#000" opacity="0"/><rect x="0.6" y="0.6" width="1.8" height="1.8" fill="#fff" opacity="0.06"/></pattern>`
const BX = 336, BY = 46, BW = 288, BH = 162 // the jumbotron, 16:9, above the stands
const BIG: Record<string, number> = { "td-run": 1.75, backflip: 1.45, goalpost: 0.2, fumble: 1.05, laptop: 1.18, "flag-stomp": 0.85, offset: 0.9 }
function ceremonyFace(sc: Scene, mt: number): string { // drawn at 960x540, then fitted into the board
  const mk = sc.mark!
  return `<rect width="960" height="540" fill="${NAVY}"/>${T(125, 230, 26, (sc.section ?? "").replace(" OF 5", ""), STEEL, 900)}<g transform="translate(125 290) scale(0.78) translate(-125 -290)">${stamp(mk, smooth(mt / 0.3), 125, 290)}</g>` +
    `<svg x="250" y="0" width="460" height="540" viewBox="0 190 540 634" preserveAspectRatio="xMidYMid slice">${M[sc.moment!]!.frame(Math.max(0, mt))}</svg>` +
    T(835, 230, 22, "THE CALLS SO FAR", STEEL, 900) + T(835, 290, 30, `${sc.score![0]} TD`, "#3ddc84", 900) + T(835, 335, 30, `${sc.score![1]} FLAG`, "#ffd200", 900)
}
function boardA(tS: number, cer?: { sc: Scene; t: number }): string {
  const x = BX, y = BY, w = BW, h = BH
  let s = `<rect x="${x + 44}" y="${y + h}" width="8" height="${200 - y - h}" fill="#1c3024"/><rect x="${x + w - 52}" y="${y + h}" width="8" height="${200 - y - h}" fill="#1c3024"/>`
  if (cer) { // flashy: a halo, chaser bulbs, full brightness and a flash on the payoff
    const { sc, t } = cer, mt = t - 0.35, pay = mt - (BIG[sc.moment!] ?? 1)
    const col = sc.mark === "right" ? "#ffd76a" : sc.mark === "wrong" ? "#ffd200" : "#c3a6ff"
    s += `<radialGradient id="halo"><stop offset="0.45" stop-color="${col}" stop-opacity="0.5"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient><ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w * 0.8}" ry="${h * 0.95}" fill="url(#halo)" opacity="${(0.35 + 0.2 * Math.abs(Math.sin(t * 6))).toFixed(3)}"/>`
    s += `<rect x="${x - 9}" y="${y - 9}" width="${w + 18}" height="${h + 18}" rx="7" fill="#16241b"/>`
    const per = 2 * (w + h) + 72, nB = 56
    for (let i = 0; i < nB; i++) { // bulbs round the frame, a chase that runs
      const d = (i / nB) * per, lit = (i + Math.floor(t * 14)) % 3 === 0
      const [bx, by] = d < w + 18 ? [x - 9 + d, y - 6] : d < w + h + 36 ? [x + w + 6, y - 9 + (d - w - 18)] : d < 2 * w + h + 54 ? [x + w + 9 - (d - w - h - 36), y + h + 6] : [x - 6, y + h + 9 - (d - 2 * w - h - 54)]
      s += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.2" fill="${lit ? (i % 2 ? col : "#fff6e0") : "#3a3020"}"/>`
    }
    s += `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 960 540">${ceremonyFace(sc, mt)}</svg>`
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#ledfine)"/>`
    if (pay > 0 && pay < 0.45) s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" opacity="${(0.55 * (1 - pay / 0.45)).toFixed(3)}"/>`
    return s
  }
  const per = 8, k = Math.floor(tS / per), e = smooth((tS - k * per) / 0.8)
  const it = (i: number) => ITEMS[((i % ITEMS.length) + ITEMS.length) % ITEMS.length]!
  const face = (i: number, o: number) => {
    const t = it(i), f = FIT[t.text]
    if (!f) throw new Error(`the board refuses "${t.text}": no allowed size fits it (fit.py)`)
    const lh = f.size * 1.2, top = y + 18 + (h - 18) / 2 - ((t.tag ? 18 : 0) + lh * f.lines.length) / 2
    const tag = t.tag ? T(x + w / 2, top + 13, 13, t.tag, GOLD, 800) : ""
    const body = f.lines.map((l, j) => T(x + w / 2, top + (t.tag ? 18 : 0) + lh * (j + 0.8), f.size, l, "#f5f1e6", 800)).join("")
    return `<g opacity="${o.toFixed(3)}" class="fitbox" data-box="${x + 14} ${y + 18} ${w - 28} ${h - 18}">${tag}${body}</g>`
  }
  return s + `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="6" fill="#16241b"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#06100b"/>` +
    `<g opacity="0.82">${face(k - 1, 1 - e)}${face(k, e)}</g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#led)"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="18" fill="#aa0000" opacity="0.55"/>${T(x + w / 2, y + 13, 10, "THE CLOCK IS THE GAME", "#ffe9e9", 800)}`
}

// ---- the sideline stage ----
const defs = (g: number) => `<defs>
<linearGradient id="Lsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08140e"/><stop offset="1" stop-color="#173826"/></linearGradient>
<linearGradient id="Lturf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c7a3c"/><stop offset="1" stop-color="#1d5529"/></linearGradient>
<linearGradient id="vinyl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4d0000"/><stop offset="0.18" stop-color="#8a0000"/><stop offset="0.42" stop-color="#c41a1a"/><stop offset="0.55" stop-color="#b30f0f"/><stop offset="0.85" stop-color="#6e0000"/><stop offset="1" stop-color="#3a0000"/></linearGradient>
<linearGradient id="band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6e5a2a"/><stop offset="0.42" stop-color="#e2c27a"/><stop offset="0.55" stop-color="#cdab5f"/><stop offset="1" stop-color="#5a4920"/></linearGradient>
<radialGradient id="cap" cx="0.45" cy="0.4" r="0.7"><stop offset="0" stop-color="#c22"/><stop offset="1" stop-color="#5a0000"/></radialGradient>
<radialGradient id="shade" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="lamp" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff6cc" stop-opacity="0.35"/><stop offset="1" stop-color="#fff6cc" stop-opacity="0"/></radialGradient>
${LED}
<filter id="ghost" x="-20%" y="-20%" width="140%" height="140%">
 <feColorMatrix type="matrix" values="${[0.6 + 0.4 * (1 - g), 0, 0, 0, 0.35 * g, 0, 0.6 + 0.4 * (1 - g), 0, 0, 0.32 * g, 0, 0, 0.6 + 0.4 * (1 - g), 0, 0.12 * g, 0, 0, 0, 1, 0].map((v) => v.toFixed(3)).join(" ")}" result="c"/>
 <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="b"/><feFlood flood-color="#fff3a6" flood-opacity="${(0.55 * g).toFixed(3)}"/><feComposite in2="b" operator="in" result="glow"/>
 <feMerge><feMergeNode in="glow"/><feMergeNode in="c"/></feMerge></filter>
</defs>`
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const STANDS = (() => {
  let s = `<path d="M0 190 L${W} 190 L${W} 330 L0 330 Z" fill="#132a1d"/>`
  for (let i = 0; i < 160; i++) s += `<circle cx="${(hash(i) * W).toFixed(1)}" cy="${(200 + hash(i + 400) * 120).toFixed(1)}" r="4" fill="${[RED, GOLD, "#cfd8d3", "#5d7a69"][i % 4]}" opacity="0.4"/>`
  for (const x of [120, 480, 840]) s += `<rect x="${x - 2}" y="40" width="4" height="150" fill="#28402f"/><rect x="${x - 26}" y="34" width="52" height="16" rx="3" fill="#fff6cc"/><circle cx="${x}" cy="42" r="90" fill="url(#lamp)"/>`
  return s
})()
function stage(tS = 0, cer?: { sc: Scene; t: number }): string {
  let s = `<rect width="${W}" height="${H}" fill="url(#Lsky)"/>${STANDS}`
  if (BOARD === "A") s += boardA(tS, cer)
    s += `<path d="M0 330 L${W} 330 L${W} ${H} L0 ${H} Z" fill="url(#Lturf)"/>`
  for (let i = -6; i <= 12; i++) s += `<path d="M${480 + i * 70} 330 L${480 + i * 140} ${H}" stroke="#e9f5e9" stroke-opacity="0.13" stroke-width="2"/>`
  return s + `<rect x="0" y="328" width="${W}" height="4" fill="#e9f5e9" opacity="0.55"/>`
}
// the approved B v2 drawing, in its own coordinates, scaled onto the sideline
function dummy(): string {
  const x = 85, w = 210, top = 190, bot = 790, cx = x + w / 2
  let s = `<ellipse cx="${cx + 30}" cy="${bot + 6}" rx="${w * 0.72}" ry="26" fill="url(#shade)"/>`
  s += `<path d="M${x} ${top} L${x} ${bot} A${w / 2} 22 0 0 0 ${x + w} ${bot} L${x + w} ${top} Z" fill="url(#vinyl)"/>`
  for (const y of [330, 610]) s += `<path d="M${x} ${y} L${x} ${y + 46} A${w / 2} 20 0 0 0 ${x + w} ${y + 46} L${x + w} ${y} A${w / 2} 20 0 0 1 ${x} ${y} Z" fill="url(#band)"/>` +
    `<path d="M${x + 6} ${y + 4} A${w / 2 - 6} 18 0 0 0 ${x + w - 6} ${y + 4}" fill="none" stroke="#3d2f10" stroke-width="1.6" stroke-dasharray="5 5" opacity="0.6"/>`
  for (const sx of [cx - 46, cx + 52]) s += `<path d="M${sx} ${top + 20} L${sx} ${bot - 10}" stroke="#2a0000" stroke-width="1.8" stroke-dasharray="7 6" opacity="0.5"/>`
  s += `<ellipse cx="${cx}" cy="${top}" rx="${w / 2}" ry="22" fill="url(#cap)" stroke="#3a0000" stroke-width="3"/>`
  s += `<ellipse cx="${cx}" cy="${top}" rx="${w / 2 - 12}" ry="15" fill="none" stroke="#2a0000" stroke-width="1.6" stroke-dasharray="6 5" opacity="0.7"/>`
  for (const hy of [430, 520]) s += `<path d="M${x + 4} ${hy} q -34 4 -30 34 q 2 24 30 22" fill="none" stroke="#1a1a1a" stroke-width="9" stroke-linecap="round"/><path d="M${x + 4} ${hy} q -34 4 -30 34" fill="none" stroke="#555" stroke-width="2.5" opacity="0.6"/>`
  s += `<path d="M${x + 34} ${top + 30} L${x + 34} ${bot - 30}" stroke="#ffffff" stroke-opacity="0.16" stroke-width="16" stroke-linecap="round"/>`
  return s + `<text x="${cx}" y="${top + 110}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="40" fill="#e2c27a" opacity="0.85">SF</text>`
}
const frameOf = (tS: number) => Math.min(P.x.length - 1, Math.max(0, Math.round(tS * FPS)))
function mochiSide(tS: number, dx: number, scale = 0.5): string {
  const k = frameOf(tS), x = lerp(70, 225, P.x[k]) + P.tremor[k], g = P.ghost[k], SIZE = 330
  const f = hostAt(MOCHI, 26, ms(tS), { x: 0, y: 0, width: SIZE, height: SIZE })
  const mo = f ? `<g opacity="${(1 - 0.2 * g).toFixed(3)}" ${g > 0.05 ? `filter="url(#ghost)"` : ""}><ellipse cx="${x + SIZE / 2}" cy="${360 + SIZE * 0.9}" rx="${SIZE * 0.26}" ry="12" fill="#000" opacity="${0.3 * (1 - 0.5 * g)}"/><image x="${x}" y="360" width="${SIZE}" height="${SIZE}" href="data:image/svg+xml;base64,${b64(f.svg)}"/></g>` : ""
  return `<g transform="translate(${dx} ${352 - 790 * scale}) scale(${scale})">${mo}${dummy()}</g>`
}
const tinSide = (tS: number, x = 660, y = 140, size = 250) => `<g transform="translate(${x} ${y})"><ellipse cx="${size / 2}" cy="${size * 0.93}" rx="${size * 0.28}" ry="10" fill="#000" opacity="0.3"/>${cast(TIN, 31, tS, size)}</g>`

// ---- chrome and captions ----
const TITLE1 = "TIME IS THE", TITLE2 = "FIRST-CLASS THING"
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
function chrome(section: string, score: number[], tS: number): string {
  let s = `<rect width="${W}" height="40" fill="#0d2416"/><rect y="40" width="${W}" height="3" fill="${RED}"/>`
  s += T(16, 27, 15, `${TITLE1} ${TITLE2}`, "#fff", 800, "start") + T(470, 27, 14, section, STEEL, 700)
  // the game clock: the video's own time left, ticking every second; under two minutes it turns gold (the clock lock)
  const left = Math.max(0, TL.total - tS), late = left < 120
  s += `<rect x="${W - 296}" y="6" width="88" height="28" rx="6" fill="#020805" stroke="${late ? GOLD : "#2c4a37"}" stroke-width="1.5"/>`
  s += T(W - 290, 25, 10, "TIME", STEEL, 800, "start") + `<text x="${W - 214}" y="27" text-anchor="end" font-family="'DejaVu Sans Mono', monospace" font-weight="700" font-size="18" fill="${late ? GOLD : "#ff9d3c"}">${mmss(Math.ceil(left))}</text>`
  const chip = (x: number, label: string, n: number, col: string) => `<rect x="${x}" y="9" width="80" height="22" rx="11" fill="${col}" opacity="0.18"/>${T(x + 40, 25, 13, `${label} ${n}`, col, 800)}`
  return s + chip(W - 196, "TD", score[0]!, "#3ddc84") + chip(W - 106, "FLAG", score[1]!, "#ffd200")
}
function captions(tS: number): string {
  const l = LINES.find((x) => tS >= x.start - 0.1 && tS <= x.end + 0.35); if (!l) return ""
  const rows: Word[][] = [[]]; let len = 0
  for (const w of l.words) { if (len + w.w.length > 58) { rows.push([]); len = 0 } rows[rows.length - 1]!.push(w); len += w.w.length + 1 }
  const cur = rows.findIndex((r) => r.some((w) => tS < w.e)); const ri = cur < 0 ? rows.length - 1 : cur
  const show = rows.slice(Math.max(0, ri - 1), ri + 1)
  const mochi = l.who === "mochi"
  let s = `<rect x="16" y="${H - 92}" width="${W - 32}" height="80" rx="14" fill="#07120c" opacity="0.88"/>`
  s += `<rect x="30" y="${H - 104}" width="${mochi ? 86 : 96}" height="22" rx="11" fill="${mochi ? GOLD : STEEL}"/>${T(30 + (mochi ? 43 : 48), H - 88, 12, mochi ? "MOCHI" : "TIN BIRD", INK, 900)}`
  show.forEach((r, j) => {
    let tsp = ""
    for (const w of r) {
      const n = mochi ? noteOf(w.w) : undefined, said = tS >= w.s, on = said && tS < w.e + 0.12
      tsp += `<tspan fill="${n && said ? TINT[n[0]] : said ? "#ffffff" : "#6f8478"}" font-weight="${on ? 800 : 600}">${esc(w.w)} </tspan>`
    }
    s += `<text x="40" y="${H - 58 + j * 32}" font-family="Inter, sans-serif" font-size="23">${tsp}</text>`
  })
  return s
}
const disclosure = (tS: number) => {
  const l = LINES.find((x) => (x.id === "seam" || x.id === "note") && tS >= x.start - 0.2 && tS <= x.end + 0.3); if (!l) return ""
  return `<rect x="560" y="64" width="380" height="58" rx="12" fill="#07120c" opacity="0.85"/>${T(750, 88, 15, "THE INTUITION: MOCHI, THE OWNER", GOLD, 800)}${T(750, 110, 15, "THE DATA ANALYSIS AND TIN BIRD: AI", STEEL, 800)}`
}

// ---- cards ----
const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`
const team = (t: string) => (t === "SF" ? "NINERS" : t)
const qb = (q: string) => q.replace(/^[A-Z]\./, "").toUpperCase()
function bars(x: number, y: number, w: number, title: string, rows: [string, number, boolean][], fmt: (v: number) => string, reveal: number, max?: number): string {
  const m = max ?? Math.max(...rows.map((r) => r[1])); let s = T(x, y, 15, title, STEEL, 800, "start")
  rows.forEach(([name, v, hi], k) => {
    const yy = y + 16 + k * 34, bw = Math.max(2, (w - 130) * (v / m) * smooth(reveal * 1.5 - k * 0.12))
    s += T(x + 104, yy + 21, 15, name, hi ? GOLD : "#c8d4df", hi ? 900 : 700, "end") + `<rect x="${x + 112}" y="${yy + 6}" width="${bw}" height="22" rx="5" fill="${hi ? GOLD : "#3a4d63"}"/>` + T(x + 120 + bw, yy + 22, 14, fmt(v), hi ? GOLD : "#c8d4df", 800, "start")
  })
  return s
}
const BET_TITLE: Record<string, string> = {
  v_long: "BET 1 · A LONG SCORING DRIVE IS WORTH MORE", v_flag: "BET 2 · THE TRAILING TEAM'S LONG DRIVES HELP THE LEADER",
  v_disc: "BET 3 · DISCIPLINED TEAMS WIN THE SHORT GAMES", v_niners: "BET 4 · THE NINERS PLAY SHORT GAMES AND SCORE",
  v_clock: "BET 5 · A LEADER CAN WIN ON THE CLOCK",
}
const pts = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}`
const TEAM: Record<string, string> = { SF: "NINERS", LA: "LAR" }
function cardBody(id: string, r: number): string {
  const X = 48, Y = 118
  if (id === "v_long") return T(X, Y, 15, "TOUCHDOWN DRIVES BY LENGTH: WIN % ABOVE EXPECTED", "#fff", 800, "start") + bars(X, Y + 26, 280, "TEAM AHEAD", (C.long.lead as [string, number][]).map(([k, v], i) => [k, v, i === 3]), pts, r, 0.14) +
    bars(X + 300, Y + 26, 236, "EVERYONE ELSE", (C.long.other as [string, number][]).map(([k, v]) => [k, v, false]), pts, r, 0.14) +
    T(X, Y + 204, 14, `Drive length: quickest ${C.long.mins[0]} min, longest ${C.long.mins[3]} min (medians).`, STEEL, 600, "start") +
    T(X, Y + 232, 15, "Ahead, the longer the drive, the more it pays. Everyone else: flat.", "#e8efe9", 600, "start")
  if (id === "v_flag") return bars(X, Y, 540, "LEADER'S WIN RATE AFTER A LATE TD, BY TIME LEFT", ([...C.flag] as [string, number, number][]).reverse().map(([k, v]) => [k, v, k === "UNDER 2:00"]), (v) => pct(v), r, 0.6) +
    T(X, Y + 186, 15, "The later the touchdown, the worse for the leader, not better.", "#e8efe9", 600, "start") +
    T(X, Y + 212, 14, "A late touchdown ties it or takes the lead. The clock helps only while you're ahead.", STEEL, 600, "start")
  if (id === "v_disc") return bars(X, Y, 540, "THE STEADIER TEAM'S WIN % ABOVE THE SPREAD, BY GAME LENGTH", (C.disc as [string, number][]).map(([k, v], i) => [k.replace(" DRIVES", ""), v, i === 0]), pts, r, 0.12) +
    T(X, Y + 152, 15, "About the same in every kind of game: discipline helps everywhere.", "#e8efe9", 600, "start") +
    `<g opacity="${smooth(r * 1.5 - 0.4)}">${T(X + 90, Y + 212, 52, String(C.disc_halves.toFixed(1)), GOLD, 900)}${T(X + 290, Y + 212, 52, "3", "#c8d4df", 900)}` +
    T(X + 90, Y + 234, 13, "DRIVES A HALF, REAL", GOLD, 800) + T(X + 290, Y + 234, 13, "THE BET'S SHORT GAME", "#c8d4df", 800) + `</g>`
  if (id === "v_niners") { const N = C.niners
    return bars(X, Y, 540, `FEWEST DRIVES PER GAME, ${N.season}: POINTS PER GAME`, (N.fewest as [string, number, number][]).map(([t, d, p]) => [`${TEAM[t] ?? t} · ${d}`, p, t === "SF"]), (v) => v.toFixed(1), r, 32) +
      T(X, Y + 236, 15, `The Niners: ${N.sf_rank}nd fewest drives, ${N.sf_pts_rank}rd in scoring. League: ${N.league_poss} drives, ${N.league_pts} points.`, "#e8efe9", 600, "start") }
  if (id === "v_clock") return bars(X, Y, 540, "DOWN TWO SCORES: HOW OFTEN THE TRAILING TEAM WON", ([...C.clock] as [string, number, number, number][]).reverse().map(([k, v, n, w]) => [`${k} MIN`, Math.max(v, 0.0015), k === "0-1" || k === "1-2"] as [string, number, boolean]), (v) => (v < 0.002 ? "0 of 169" : pct(v)), r, 0.2) +
    T(X, Y + 236, 15, "For two scores, the game is over at about two minutes.", "#e8efe9", 600, "start")
  return ""
}
function review(r: number): string {
  return bars(48, 118, 540, "WHEN GOING GAINS 5-10 POINTS: HOW OFTEN TEAMS WENT", (C.catch as [string, number, number][]).map(([k, v, n]) => [k, v, k === "UNDER 5%"]), (v) => pct(v), r, 1) +
    T(48, 284, 13, "BY WHAT KICKING OR PUNTING STILL LEAVES (WIN PROBABILITY)", STEEL, 800, "start") +
    `<g opacity="${smooth(r - 0.6)}">${T(48, 322, 16, "Deciding: it's probability. The best choice wins most often.", "#e8efe9", 700, "start")}${T(48, 348, 16, "How coaches decide: the tree's shape, read as a ratio.", GOLD, 700, "start")}</g>`
}
function stamp(mark: string, e: number, x = 330, y = 410): string {
  const [txt, col, bg] = mark === "right" ? ["TOUCHDOWN ✓", "#3ddc84", "#0d3b22"] : mark === "wrong" ? ["FLAG ✗", "#ffd200", "#1a1500"] : ["OFFSETTING", "#c3a6ff", "#1d1533"]
  return `<g transform="translate(${x} ${y}) rotate(-5) scale(${0.6 + 0.4 * e})" opacity="${e}"><rect x="-140" y="-28" width="280" height="56" rx="10" fill="${bg}" stroke="${col}" stroke-width="6"/>${T(0, 12, 32, txt, col, 900)}</g>`
}
function panel(title: string): string {
  return `<rect x="24" y="58" width="612" height="384" rx="18" fill="${NAVY}" opacity="0.96" stroke="#24405a" stroke-width="2"/>${T(48, 92, 17, title, "#fff", 900, "start")}<rect x="48" y="100" width="560" height="2" fill="${RED}"/>`
}
function fieldFx(sc: Scene, t: number): string {
  let s = ""
  if (sc.mark === "right") {
    for (let k = 0; k < 3; k++) { const t0 = 0.6 + k * 0.9, e = t - t0; if (e < 0 || e > 1.6) continue
      const cxk = [170, 800, 650][k]!, cyk = [90, 80, 150][k]!
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r = 70 * smooth(e / 0.8)
        s += `<circle cx="${(cxk + Math.cos(a) * r).toFixed(1)}" cy="${(cyk + Math.sin(a) * r + 18 * e * e).toFixed(1)}" r="2.6" fill="${i % 2 ? GOLD : "#ff5a4f"}" opacity="${(1 - e / 1.6).toFixed(3)}"/>` } }
    if (t > 2.6) for (let i = 0; i < 70; i++) { const e = t - 2.6 - hash(i + 50) * 0.6; if (e < 0) continue
      s += `<rect x="${(hash(i) * W + Math.sin(e * 3 + i) * 12).toFixed(1)}" y="${(-10 + e * (160 + hash(i + 9) * 120)).toFixed(1)}" width="6" height="10" fill="${[GOLD, RED, "#fff"][i % 3]}" transform="rotate(${((e * 300 + i * 40) % 360).toFixed(0)} ${(hash(i) * W).toFixed(1)} ${(e * 200).toFixed(1)})"/>` }
  } else {
    const flags = sc.mark === "split" ? [[300, -1], [560, 1]] : [[330, -1]]
    for (const [fx0, dir] of flags) { const e = smooth((t - 2.9) / 0.7); if (t < 2.9) continue
      const fx = lerp(dir! < 0 ? -40 : W + 40, fx0!, e), fy = lerp(300, 420, e) - Math.sin(e * Math.PI) * 120
      s += `<g transform="translate(${fx.toFixed(1)} ${fy.toFixed(1)}) rotate(${(dir! * (1 - e) * 540).toFixed(0)})"><path d="M-22 -15 Q0 -24 22 -15 L22 13 Q0 5 -22 13 Z" fill="#ffd200" stroke="#8a6d00" stroke-width="2"/></g>` }
  }
  return s
}
// ---- scenes ----
function draw(sc: Scene, tS: number): string {
  if (sc.kind === "moment") {
    const t = tS - sc.start, dur = sc.end - sc.start
    const z = t < 0.5 ? smooth(t / 0.5) : t > dur - 0.7 ? 1 - smooth((t - (dur - 0.7)) / 0.6) : 1
    const Z = (0.9 * W) / BW, sZ = 1 + (Z - 1) * z, cx = BX + BW / 2, cy = BY + BH / 2
    const tx = lerp(cx, W / 2, z), ty = lerp(cy, 43 + (H - 43) / 2, z)
    const world = stage(tS, { sc, t }) + fieldFx(sc, t) + mochiSide(tS, 40) + tinSide(tS)
    return `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${sZ.toFixed(4)}) translate(${-cx} ${-cy})">${world}</g>`
  }
  let s = stage(tS)
  if (sc.kind === "title") {
    s += mochiSide(tS, 40) + tinSide(tS)
    const e = smooth(tS / 0.6)
    return s + `<g opacity="${e}"><rect x="250" y="80" width="460" height="150" rx="18" fill="#07120c" opacity="0.85"/>${T(480, 135, 36, TITLE1, "#fff", 900)}${T(480, 177, 36, TITLE2, GOLD, 900)}${T(480, 212, 15, "A fan's intuition about the clock, five bets, and what the data says", STEEL, 700)}</g>`
  }
  if (sc.kind === "talk") return s + mochiSide(tS, 40) + tinSide(tS) + disclosure(tS)
  if (sc.kind === "verdict") {
    const r = (tS - sc.start - 0.3) / 1.4
    return s + mochiSide(tS, 40) + panel(BET_TITLE[sc.id!]!) + `<g class="fitbox" data-box="36 64 588 372">${cardBody(sc.id!, r)}</g>` + stamp(sc.mark!, smooth((tS - sc.start - 0.2) / 0.3), 470, 400) + tinSide(tS)
  }
  if (sc.kind === "review") {
    const r = (tS - sc.start - 0.3) / 2
    return s + mochiSide(tS, 40) + panel("UPON FURTHER REVIEW · IS IT JUST PROBABILITY?") + `<g class="fitbox" data-box="36 64 588 372">${review(r)}</g>` + tinSide(tS)
  }
  if (sc.kind === "final") {
    const e = smooth((tS - sc.start) / 0.4), sc3 = sc.score!
    return s + mochiSide(tS, 40) + `<g opacity="${e}">${panel("FINAL")}${T(210, 260, 110, String(sc3[0]), "#3ddc84", 900)}${T(450, 260, 110, String(sc3[1]), "#ffd200", 900)}${T(210, 300, 18, "TOUCHDOWNS", "#3ddc84", 900)}${T(450, 300, 18, "FLAGS", "#ffd200", 900)}</g>` + tinSide(tS)
  }
  if (sc.kind === "endcard") {
    const L = [
      ["THE INTUITION", "Mochi is the owner, in their own voice. No data analysis, no NFL database."],
      ["THE ANALYSIS", "Claude (AI) tested each bet, built the win-probability model and wrote Tin Bird's lines."],
      ["THE DATA", "nflverse play-by-play, 2019 to 2025 and 2026 through week 12: 46,823 drives."],
      ["THE VOICE", "Tin Bird is Chatterbox-Turbo (Resemble AI), which marks its audio with an inaudible watermark."],
      ["THE CLOCK", "The clock up top is this video's own time left."],
    ]
    s += `<rect x="24" y="58" width="720" height="384" rx="18" fill="${NAVY}" opacity="0.96"/>`
    L.forEach(([h, b], i) => { s += T(48, 100 + i * 66, 14, h!, GOLD, 900, "start") + T(48, 122 + i * 66, 15, b!, "#e8efe9", 600, "start") })
    return s + tinSide(tS, 740, 190, 200)
  }
  return s
}
const XF = 0.3
function frameAt(tS: number): string {
  let i = SCENES.findIndex((x) => tS < x.end); if (i < 0) i = SCENES.length - 1
  const cur = SCENES[i]!, next = SCENES[i + 1], prev = SCENES[i - 1]
  let body = draw(cur, tS)
  if (next && tS > cur.end - XF / 2) { const e = smooth((tS - (cur.end - XF / 2)) / XF); body = `<g>${body}</g><g opacity="${e.toFixed(3)}">${draw(next, Math.max(tS, next.start))}</g>` }
  else if (prev && tS < cur.start + XF / 2) { const e = smooth((tS - (cur.start - XF / 2)) / XF); body = `<g>${draw(prev, Math.min(tS, prev.end - 0.001))}</g><g opacity="${e.toFixed(3)}">${body}</g>` }
  const l = LINES.filter((x) => x.start <= tS + 0.05).pop()
  const section = cur.section ?? l?.section ?? "THE INTUITION"
  const score = cur.kind === "verdict" && tS < cur.start + 0.4 ? cur.scoreBefore! : cur.score ?? l?.score ?? [0, 0]
  const g = P.ghost[frameOf(tS)] ?? 1
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(g)}${body}${cur.kind === "moment" || cur.kind === "endcard" || cur.kind === "title" ? "" : captions(tS)}${chrome(section, score, tS)}</svg>`
}
const [from, to] = [Number(process.argv[2]), Number(process.argv[3])]
const out = process.argv[4] ?? `${S}/fe/frames`
mkdirSync(out, { recursive: true })
const n = Math.ceil(TL.total * FPS)
const only = process.env.ONLY?.split(",").map(Number)
for (let k = from; k < Math.min(to, n); k++) if (!only || only.includes(k)) writeFileSync(`${out}/f${String(k).padStart(5, "0")}.svg`, frameAt(k / FPS))
console.log("frames", from, Math.min(to, n), "of", n)
