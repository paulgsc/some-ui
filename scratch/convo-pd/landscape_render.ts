// Session-only (not committed): "Does the 49ers offense have an author?", landscape, frame by frame over main's rig.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { hostAt, type Beat } from "@some-ui/styles/brand/host"
import { M } from "./__moments-lib"

const S = process.env.S!
const W = 960, H = 540, FPS = 24
const TL = JSON.parse(readFileSync(`${S}/ipep/timeline.json`, "utf8"))
const P = JSON.parse(readFileSync(`${S}/ipep/poses.json`, "utf8"))
const C = JSON.parse(readFileSync(`${S}/nfl/ipcards.json`, "utf8"))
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
  bet: ["intuition", 0.8], ip: ["intuition", 1], author: ["intuition", 0.9], different: ["curious", 0.7],
  signature: ["intuition", 0.8], gambling: ["frustrated", 0.7], lottery: ["perplexed", 0.6], nobody: ["ceremonious", 0.8],
  theory: ["intuition", 0.8], intent: ["intuition", 0.8], remote: ["intuition", 0.8], intuition: ["intuition", 0.8],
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
const FIT = JSON.parse(readFileSync(`${S}/ipep/board_fit.json`, "utf8")) as Record<string, { lines: string[]; size: number }>
const ITEMS = [{"tag": "INSIGHT", "text": "MOTION ON 77% OF PLAYS \u00b7 MOST IN THE NFL"}, {"tag": "INSIGHT", "text": "FEWEST DEEP THROWS \u00b7 3RD IN 20-YARD PASSES"}, {"tag": "", "text": "GO NINERS!"}, {"tag": "INSIGHT", "text": "PURDY: NO. 1 WHEN THE PLAY RUNS AS DRAWN"}, {"tag": "WEEKS 1-12", "text": "2026 REGULAR SEASON \u00b7 NFLVERSE + FTN"}]
const LED = `<pattern id="ledfine" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#000" opacity="0.18"/><rect x="0.2" y="0.2" width="0.6" height="0.6" fill="#fff" opacity="0.05"/></pattern><pattern id="led" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#000" opacity="0.45"/><circle cx="1.5" cy="1.5" r="1" fill="#000" opacity="0"/><rect x="0.6" y="0.6" width="1.8" height="1.8" fill="#fff" opacity="0.06"/></pattern>`
const BX = 336, BY = 46, BW = 288, BH = 162 // the jumbotron, 16:9, above the stands
const BIG: Record<string, number> = { "td-run": 1.75, backflip: 1.45, goalpost: 0.2, fumble: 1.05, laptop: 1.18, "flag-stomp": 0.85, offset: 0.9 }
function ceremonyFace(sc: Scene, mt: number): string { // drawn at 960x540, then fitted into the board
  const mk = sc.mark!
  return `<rect width="960" height="540" fill="${NAVY}"/>${T(125, 230, 26, (sc.section ?? "").replace(" OF 6", ""), STEEL, 900)}<g transform="translate(125 290) scale(0.78) translate(-125 -290)">${stamp(mk, smooth(mt / 0.3), 125, 290)}</g>` +
    `<svg x="250" y="0" width="460" height="540" viewBox="0 190 540 634" preserveAspectRatio="xMidYMid slice">${M[sc.moment!]!.frame(Math.max(0, mt))}</svg>` +
    T(835, 230, 22, "THE CALLS SO FAR", STEEL, 900) + T(835, 280, 26, `${sc.score![0]} TD`, "#3ddc84", 900) + T(835, 315, 26, `${sc.score![1]} FLAG`, "#ffd200", 900) + T(835, 350, 26, `${sc.score![2]} OFFSET`, "#c3a6ff", 900)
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
    `<rect x="${x}" y="${y}" width="${w}" height="18" fill="#aa0000" opacity="0.55"/>${T(x + w / 2, y + 13, 10, "NINERS FAITHFUL", "#ffe9e9", 800)}`
}
function boardB(tS: number): string { // a ribbon board along the front of the stands, scrolling slowly
  const y = 300, h = 24, speed = 34
  const line = ITEMS.map((t) => (t.tag ? `${t.tag}: ${t.text}` : t.text)).join("   •   ") + "   •   "
  const span = line.length * 8.75, off = -((tS * speed) % span)
  let s = `<rect x="0" y="${y - 3}" width="${W}" height="${h + 6}" fill="#0f1d15"/><rect x="0" y="${y}" width="${W}" height="${h}" fill="#050c08"/>`
  for (const dx of [0, span, 2 * span]) s += `<text x="${(off + dx).toFixed(1)}" y="${y + 17}" font-family="${FONT}" font-weight="800" font-size="15" fill="${GOLD}" opacity="0.8" letter-spacing="1">${esc(line)}</text>`
  return s + `<rect x="0" y="${y}" width="${W}" height="${h}" fill="url(#led)"/>`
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
  if (BOARD === "B") s += boardB(tS)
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
function chrome(section: string, score: number[]): string {
  let s = `<rect width="${W}" height="40" fill="#0d2416"/><rect y="40" width="${W}" height="3" fill="${RED}"/>`
  s += T(16, 27, 15, "DOES THE 49ERS OFFENSE HAVE AN AUTHOR?", "#fff", 800, "start") + T(W / 2 + 40, 27, 14, section, STEEL, 700)
  const chip = (x: number, label: string, n: number, col: string) => `<rect x="${x}" y="9" width="74" height="22" rx="11" fill="${col}" opacity="0.18"/>${T(x + 37, 25, 13, `${label} ${n}`, col, 800)}`
  return s + chip(W - 250, "TD", score[0]!, "#3ddc84") + chip(W - 168, "FLAG", score[1]!, "#ffd200") + chip(W - 86, "OFFSET", score[2]!, "#c3a6ff")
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
  const l = LINES.find((x) => (x.id === "dmid" || x.id === "dend") && tS >= x.start - 0.2 && tS <= x.end + 0.3); if (!l) return ""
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
  v1: "BET 1 · BIG PLAYS WITHOUT LOTTERY TICKETS", v2: "BET 2 · A SIGNATURE YOU COULD RECOGNISE", v3: "BET 3 · PURDY STAYS INSIDE THE PLAY",
  v4: "BET 4 · THE POINTS BELONG TO THE PLAY CALLER", v5: "BET 5 · WHEN THE PLAY RUNS AS DRAWN", v6: "BET 6 · NO FAVOURITE TARGET",
}
function cardBody(id: string, r: number): string {
  const X = 48, Y = 118
  if (id === "v1") return bars(X, Y, 270, "THROWS 20+ YARDS IN THE AIR", (C.v1.deep as [string, number][]).slice(0, 5).map(([t, v]) => [team(t), v, t === "SF"]), (v) => pct(v, 1), r, 0.12) +
    bars(X + 290, Y, 270, "PASSES THAT GAIN 20+ YARDS", (C.v1.expl as [string, number][]).slice(0, 5).map(([t, v]) => [team(t), v, t === "SF"]), (v) => pct(v, 1), r, 0.14) +
    T(X, Y + 222, 15, "Fewest deep throws in football (32nd), yet 3rd in 20-yard passes.", "#e8efe9", 600, "start")
  if (id === "v2") return bars(X, Y, 540, "PLAYS WITH PRE-SNAP MOTION", (C.v2.motion as [string, number][]).slice(0, 6).map(([t, v]) => [team(t), v, t === "SF"]), (v) => pct(v), r, 0.8) +
    T(X, Y + 256, 15, "The most motion in the league: three plays in four.", "#e8efe9", 600, "start")
  if (id === "v3") { const rows: [string, number, boolean][] = (C.v3.low as [string, number][]).slice(0, 4).map(([q, v]) => [qb(q), v, false]); rows.push(["PURDY", C.v3.purdy, true])
    return bars(X, Y, 540, "DROPBACKS THAT BREAK THE PLAY (SCRAMBLES)", rows, (v) => `${pct(v, 1)} · 1 in ${Math.round(1 / v)}`, r, 0.11) +
      T(X, Y + 222, 15, `Purdy is ${C.v3.rank}th of ${C.v3.of} starters. The fewest above; Purdy's is the gold bar.`, "#e8efe9", 600, "start") }
  if (id === "v4") return bars(X, Y, 540, "TOUCHDOWNS FROM SCRAMBLES AND BROKEN PLAYS", [[`${C.v4.zero} TEAMS`, 0.001, false], ["LEAGUE", C.v4.league, false], ["NINERS", C.v4.share_SF, true], [team(C.v4.high[0][0]), C.v4.high[0][1], false]], (v) => (v < 0.01 ? "0%" : pct(v)), r, 0.26) +
    T(X, Y + 188, 15, `${C.v4.SF[0]} of the Niners' ${C.v4.SF[1]} touchdowns. ${C.v4.rank}th of 32: more than most.`, "#e8efe9", 600, "start")
  if (id === "v5") return bars(X, Y, 540, "EXPECTED POINTS PER DROPBACK, PLAY RUN AS DRAWN", (C.v5.top as [string, number][]).slice(0, 6).map(([q, v]) => [qb(q), v, q === "B.Purdy"]), (v) => `+${v.toFixed(2)}`, r, 0.4) +
    T(X, Y + 256, 15, "First of every starter, by a wide margin.", "#e8efe9", 600, "start")
  if (id === "v6") { const top = (C.v6.top_SF as [string, number][]).map(([p, v]) => [qb(p), v, p === "G.Kittle"] as [string, number, boolean])
    const e = smooth(r * 1.5 - 0.3)
    return bars(X, Y, 300, "SHARE OF NINERS TARGETS", top, (v) => pct(v), r, 0.3) +
      `<g opacity="${e}">${T(X + 420, Y + 8, 15, "TOUCHES IN A 100-YARD GAME", STEEL, 800)}${T(X + 360, Y + 92, 64, String(C.v6.touches_SF), GOLD, 900)}${T(X + 480, Y + 92, 64, String(C.v6.touches_league), "#c8d4df", 900)}${T(X + 360, Y + 118, 14, "NINERS", GOLD, 800)}${T(X + 480, Y + 118, 14, "LEAGUE", "#c8d4df", 800)}</g>` +
      T(X, Y + 222, 15, "A number-one target, yes. But their big games come on fewer touches.", "#e8efe9", 600, "start") }
  return ""
}
function stamp(mark: string, e: number, x = 330, y = 410): string {
  const [txt, col, bg] = mark === "right" ? ["TOUCHDOWN ✓", "#3ddc84", "#0d3b22"] : mark === "wrong" ? ["FLAG ✗", "#ffd200", "#1a1500"] : ["OFFSETTING", "#c3a6ff", "#1d1533"]
  return `<g transform="translate(${x} ${y}) rotate(-5) scale(${0.6 + 0.4 * e})" opacity="${e}"><rect x="-140" y="-28" width="280" height="56" rx="10" fill="${bg}" stroke="${col}" stroke-width="6"/>${T(0, 12, 32, txt, col, 900)}</g>`
}
function panel(title: string): string {
  return `<rect x="24" y="58" width="612" height="384" rx="18" fill="${NAVY}" opacity="0.96" stroke="#24405a" stroke-width="2"/>${T(48, 92, 17, title, "#fff", 900, "start")}<rect x="48" y="100" width="560" height="2" fill="${RED}"/>`
}
function scatter(r: number): string {
  const X0 = 84, Y0 = 400, Wd = 520, Hd = 270, xs = (v: number) => X0 + (v / 0.18) * Wd, ys = (v: number) => Y0 - ((v + 0.1) / 0.5) * Hd
  let s = `<line x1="${X0}" y1="${Y0}" x2="${X0 + Wd}" y2="${Y0}" stroke="#3a4d63"/><line x1="${X0}" y1="${Y0}" x2="${X0}" y2="${Y0 - Hd}" stroke="#3a4d63"/>`
  s += T(X0 + Wd, Y0 + 26, 13, "BREAKS THE PLAY MORE →", STEEL, 800, "end") + `<text transform="translate(${X0 - 16} ${Y0}) rotate(-90)" font-family="${FONT}" font-weight="800" font-size="13" fill="${STEEL}">MORE FROM THE PLAY AS DRAWN →</text>`
  ;(C.qb as [string, string, number, number][]).forEach(([q, , tail, epa], k) => {
    const e = smooth(r * 2 - k * 0.03), hi = q === "B.Purdy", lab = hi || q === "M.Stafford" || q === "J.Goff"
    s += `<circle cx="${xs(tail)}" cy="${ys(epa)}" r="${(hi ? 9 : 6) * e}" fill="${hi ? GOLD : lab ? "#7fb7e6" : "#4f6a85"}" stroke="#07120c" stroke-width="1.5"/>`
    if (lab && e > 0.5) s += T(xs(tail) + 12, ys(epa) + 5, 14, qb(q), hi ? GOLD : "#7fb7e6", 800, "start")
  })
  return s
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
  const line = LINES.find((l) => l.id === sc.id)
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
    return s + `<g opacity="${e}"><rect x="250" y="80" width="460" height="150" rx="18" fill="#07120c" opacity="0.85"/>${T(480, 135, 34, "DOES THE 49ERS OFFENSE", "#fff", 900)}${T(480, 175, 34, "HAVE AN AUTHOR?", GOLD, 900)}${T(480, 210, 15, "A fan's intuition, six bets, and what the data says", STEEL, 700)}</g>`
  }
  if (sc.kind === "talk") return s + mochiSide(tS, 40) + tinSide(tS) + disclosure(tS)
  if (sc.kind === "verdict") {
    const r = (tS - sc.start - 0.3) / 1.4
    return s + mochiSide(tS, 40) + panel(BET_TITLE[sc.id!]!) + cardBody(sc.id!, r) + stamp(sc.mark!, smooth((tS - sc.start - 0.2) / 0.3)) + tinSide(tS)
  }
  if (sc.kind === "review") {
    const r = (tS - sc.start - 0.3) / 2
    return s + mochiSide(tS, 40) + panel("UPON FURTHER REVIEW · 28 STARTERS") + scatter(r) + tinSide(tS)
  }
  if (sc.kind === "final") {
    const e = smooth((tS - sc.start) / 0.4), sc3 = sc.score!
    return s + mochiSide(tS, 40) + `<g opacity="${e}">${panel("FINAL")}${T(130, 260, 96, String(sc3[0]), "#3ddc84", 900)}${T(330, 260, 96, String(sc3[1]), "#ffd200", 900)}${T(530, 260, 96, String(sc3[2]), "#c3a6ff", 900)}${T(130, 300, 18, "TOUCHDOWNS", "#3ddc84", 900)}${T(330, 300, 18, "FLAGS", "#ffd200", 900)}${T(530, 300, 18, "OFFSET", "#c3a6ff", 900)}</g>` + tinSide(tS)
    void line
  }
  if (sc.kind === "endcard") {
    const L = [
      ["THE INTUITION", "Mochi is the owner, in their own voice. No data analysis, no NFL database, no coaches."],
      ["THE ANALYSIS", "Claude (AI) tested each bet and wrote Tin Bird's lines."],
      ["THE DATA", `nflverse play-by-play and FTN charting, 2026 regular season, weeks ${C.weeks[0]} to ${C.weeks[1]}.`],
      ["THE VOICE", "Tin Bird is Chatterbox-Turbo (Resemble AI), which marks its audio with an inaudible watermark."],
      ["BREAKS THE PLAY", "A scramble or scramble drill; touchdowns also count off-script throws outside the pocket."],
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
  const score = cur.kind === "verdict" && tS < cur.start + 0.4 ? cur.scoreBefore! : cur.score ?? l?.score ?? [0, 0, 0]
  const g = P.ghost[frameOf(tS)] ?? 1
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(g)}${body}${cur.kind === "moment" || cur.kind === "endcard" || cur.kind === "title" ? "" : captions(tS)}${chrome(section, score)}</svg>`
}
const [from, to] = [Number(process.argv[2]), Number(process.argv[3])]
const out = process.argv[4] ?? `${S}/ipep/frames`
mkdirSync(out, { recursive: true })
const n = Math.ceil(TL.total * FPS)
const only = process.env.ONLY?.split(",").map(Number)
for (let k = from; k < Math.min(to, n); k++) if (!only || only.includes(k)) writeFileSync(`${out}/f${String(k).padStart(5, "0")}.svg`, frameAt(k / FPS))
console.log("frames", from, Math.min(to, n), "of", n)
