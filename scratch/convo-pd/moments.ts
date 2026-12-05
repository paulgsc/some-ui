// Session-only (not committed): the approved moments (portrait 540x960), shared by the IP essay.
import { hostAt, type Beat } from "@some-ui/styles/brand/host"
const W = 540, H = 960, FPS = 24
const smooth = (p: number) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q) }
const lerp = (a: number, b: number, e: number) => a + (b - a) * e
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
type Emo = "happy" | "ceremonious" | "angry" | "frustrated" | "anxious" | "curious" | "intuition" | "taciturn" | "neutral" | "perplexed"
function mochi(emotion: Emo, tMs: number, size: number, opts: { animation?: boolean; atMs?: number } = {}): string {
  const beat = { atMs: 0, character: "mochi", role: "fan", emotion, shot: "close-up", placement: "center", speaking: false, ...(opts.animation ? { animation: "nfl-celebration" } : {}) } as Beat
  const f = hostAt([beat], 26, Math.max(0, tMs - (opts.atMs ?? 0)), { x: 0, y: 0, width: size, height: size })
  return f ? `<image width="${size}" height="${size}" href="data:image/svg+xml;base64,${Buffer.from(f.svg).toString("base64")}"/>` : ""
}
function tin(emotion: Emo, tMs: number, size: number, target?: { x: number; y: number }): string {
  const beat = { atMs: 0, character: "tin-owlet", role: "coach", emotion, shot: "close-up", placement: "center", speaking: false, ...(target ? { target, words: [{ startMs: 0, endMs: 400, cue: true }] } : {}) } as Beat
  const f = hostAt([beat], 31, Math.max(0, tMs), { x: 0, y: 0, width: size, height: size })
  return f ? `<image width="${size}" height="${size}" href="data:image/svg+xml;base64,${Buffer.from(f.svg).toString("base64")}"/>` : ""
}
const b64 = (s: string) => Buffer.from(s).toString("base64")
// ---- stages ----
const FIELD_Y = 520
function field(scrollX = 0): string {
  let s = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1a36"/><stop offset="1" stop-color="#27406b"/></linearGradient></defs>`
  s += `<rect width="${W}" height="${H}" fill="url(#sky)"/>`
  // stadium lights
  for (const x of [70, 470]) s += `<rect x="${x - 3}" y="110" width="6" height="230" fill="#33425c"/><rect x="${x - 30}" y="96" width="60" height="22" rx="4" fill="#fff6cc"/><circle cx="${x}" cy="107" r="70" fill="#fff6cc" opacity="0.08"/>`
  // stands
  s += `<path d="M0 380 L540 380 L540 ${FIELD_Y} L0 ${FIELD_Y} Z" fill="#1b2a44"/>`
  for (let i = 0; i < 90; i++) s += `<circle cx="${(i * 37) % 540 + 6}" cy="${392 + (i % 5) * 24}" r="5" fill="${["#aa0000", "#b3995d", "#d9d9d9", "#7f93a8"][i % 4]}" opacity="0.55"/>`
  // grass with yard stripes
  s += `<rect y="${FIELD_Y}" width="${W}" height="${H - FIELD_Y}" fill="#2e8b3f"/>`
  for (let i = -2; i < 12; i++) { const x = ((i * 90 - scrollX) % 1080 + 1080) % 1080 - 90; s += `<rect x="${x}" y="${FIELD_Y}" width="45" height="${H - FIELD_Y}" fill="#2a8039"/><rect x="${x}" y="${FIELD_Y}" width="3" height="${H - FIELD_Y}" fill="#e9f5e9" opacity="0.8"/>` }
  return s
}
const endZone = (x: number) => `<rect x="${x}" y="${FIELD_Y}" width="${W}" height="${H - FIELD_Y}" fill="#b3995d"/><rect x="${x}" y="${FIELD_Y}" width="6" height="${H - FIELD_Y}" fill="#fff"/><text x="${x + 120}" y="${FIELD_Y + 330}" font-family="Inter" font-weight="900" font-size="64" fill="#aa0000" opacity="0.85" transform="rotate(-90 ${x + 120} ${FIELD_Y + 330})">END ZONE</text>`
const ball = (x: number, y: number, rot: number) => `<g transform="translate(${x} ${y}) rotate(${rot})"><ellipse rx="22" ry="13" fill="#7a3e1d" stroke="#3d1d0c" stroke-width="2"/><path d="M-10 0 H10" stroke="#fff" stroke-width="2"/><path d="M-6 -4 V4 M-2 -4 V4 M2 -4 V4 M6 -4 V4" stroke="#fff" stroke-width="1.5"/></g>`
function fireworks(t: number, seed: number, n = 3): string {
  let s = ""
  for (let k = 0; k < n; k++) {
    const t0 = 0.15 + k * 0.45, e = t - t0; if (e < 0 || e > 1.4) continue
    const cx = 90 + hash(seed + k) * 360, cy = 120 + hash(seed + k + 9) * 180
    const col = ["#ffd76a", "#aa0000", "#ffffff", "#ffc93c"][(seed + k) % 4]
    const r = 20 + 110 * smooth(e / 0.9), op = 1 - smooth((e - 0.6) / 0.8)
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; s += `<circle cx="${cx + Math.cos(a) * r}" cy="${cy + Math.sin(a) * r + e * e * 30}" r="${4 - e * 2}" fill="${col}" opacity="${op}"/>` }
  }
  return s
}
function confetti(t: number, seed: number): string {
  let s = ""
  for (let i = 0; i < 60; i++) { const x = hash(seed + i) * W, y = -20 + ((t * (180 + hash(i + 3) * 160) + hash(i + 7) * 900) % 980); s += `<rect x="${x + Math.sin(t * 4 + i) * 12}" y="${y}" width="8" height="14" fill="${["#aa0000", "#b3995d", "#ffffff"][i % 3]}" transform="rotate(${t * 200 + i * 40} ${x} ${y})"/>` }
  return s
}
const label = (text: string) => `<rect y="${H - 50}" width="${W}" height="50" fill="#b3995d"/><text x="${W / 2}" y="${H - 18}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="17" fill="#0f1720">${text}</text>`
const bigWord = (word: string, t: number, t0: number, col: string) => { const e = smooth((t - t0) / 0.25); return t < t0 ? "" : `<text x="${W / 2}" y="250" text-anchor="middle" font-family="Inter" font-weight="900" font-size="${70 * (0.6 + 0.4 * e)}" fill="${col}" stroke="#0f1720" stroke-width="3" opacity="${e}">${word}</text>` }
// ---- moments ----
export const M: Record<string, { label: string; frame: (t: number) => string }> = {
  "td-run": { label: "RIGHT · TOUCHDOWN RUN AND SPIKE", frame: (t) => {
    const run = smooth(t / 1.7), x = lerp(-120, 300, run), bob = Math.abs(Math.sin(t * 14)) * 18 * (t < 1.7 ? 1 : 0)
    const ez = lerp(700, 330, smooth(t / 1.7))
    let s = field(run * 400) + endZone(ez)
    const spike = t > 1.8, by = spike ? FIELD_Y + 250 - Math.abs(Math.sin((t - 1.8) * 6)) * 120 * Math.exp(-(t - 1.8) * 1.5) : 0
    s += `<g transform="translate(${x} ${FIELD_Y + 40 - bob}) rotate(${t < 1.7 ? 8 : 0})">${mochi(t < 1.7 ? "happy" : "ceremonious", t * 1000, 240, { animation: t >= 1.7, atMs: 1700 })}</g>`
    s += spike ? ball(x + 260 + (t - 1.8) * 40, by, (t - 1.8) * 400) : ball(x + 200, FIELD_Y + 160 - bob, 20)
    s += t > 1.8 ? confetti(t - 1.8, 3) : ""
    return s + bigWord("TOUCHDOWN!", t, 1.75, "#ffd76a")
  } },
  "backflip": { label: "RIGHT · BACKFLIP AND FIREWORKS", frame: (t) => {
    let s = field(0) + fireworks(t, 11, 4)
    const j = Math.min(1, Math.max(0, (t - 0.5) / 0.9)), y = FIELD_Y - 20 - Math.sin(j * Math.PI) * 260, rot = -360 * smooth(j)
    s += `<g transform="translate(270 ${y + 130}) rotate(${rot}) translate(-140 -140)">${mochi(j >= 1 ? "ceremonious" : "happy", t * 1000, 280, { animation: j >= 1, atMs: 1400 })}</g>`
    return s + bigWord("NAILED IT!", t, 1.45, "#ffd76a")
  } },
  "goalpost": { label: "RIGHT · GOALPOST DANCE", frame: (t) => {
    let s = field(0) + endZone(0)
    s += `<g stroke="#ffd200" stroke-width="10" fill="none"><path d="M270 ${FIELD_Y + 20} V300 M170 300 H370 M170 300 V120 M370 300 V120"/></g>`
    s += confetti(t, 5)
    const sway = Math.sin(t * 7) * 14
    s += `<g transform="translate(${130 + sway} ${FIELD_Y + 20 - Math.abs(Math.sin(t * 7)) * 30})">${mochi("ceremonious", t * 1000, 280, { animation: true })}</g>`
    return s + bigWord("IT'S GOOD!", t, 0.2, "#ffd76a")
  } },
  "fumble": { label: "WRONG · FUMBLE", frame: (t) => {
    const run = Math.min(t, 1.0), x = lerp(-60, 170, smooth(run / 1.0)), bob = t < 1.0 ? Math.abs(Math.sin(t * 14)) * 16 : 0
    let s = field(t < 1 ? run * 300 : 300)
    const fall = smooth((t - 1.0) / 0.5), rot = t < 1.0 ? 8 : lerp(8, -70, fall) * (t < 1.9 ? 1 : 1 - smooth((t - 1.9) / 0.4))
    const emo: Emo = t < 1.0 ? "happy" : t < 1.9 ? "anxious" : "angry"
    s += `<g transform="translate(${x + 120} ${FIELD_Y + 160 - bob}) rotate(${rot}) translate(-120 -120)">${mochi(emo, t * 1000, 240, { atMs: t < 1.9 ? 0 : 1900 })}</g>`
    if (t < 1.0) s += ball(x + 210, FIELD_Y + 150 - bob, 20)
    else { const e = t - 1.0; s += ball(x + 210 + e * 260, FIELD_Y + 150 - 320 * e + 300 * e * e, e * 900) }
    return s + bigWord("FUMBLE!", t, 1.05, "#ffd200")
  } },
  "laptop": { label: "WRONG · LAPTOP SLAM", frame: (t) => {
    let s = field(0)
    const lift = smooth(t / 0.8), slam = smooth((t - 1.0) / 0.18), mx = 150
    s += `<g transform="translate(${mx} ${FIELD_Y - 60})">${mochi(t < 0.4 ? "frustrated" : "angry", t * 1000, 260)}</g>`
    const ly = t < 1.0 ? lerp(FIELD_Y + 60, FIELD_Y - 120, lift) : lerp(FIELD_Y - 120, FIELD_Y + 230, slam)
    const lr = t < 1.0 ? -15 * lift : lerp(-15, 25, slam)
    if (t < 1.18) s += `<g transform="translate(${mx + 250} ${ly}) rotate(${lr})"><rect x="-70" y="-50" width="140" height="90" rx="6" fill="#c9ced6" stroke="#5b6470" stroke-width="3"/><rect x="-60" y="-42" width="120" height="70" fill="#1e2a3a"/><text x="0" y="-2" text-anchor="middle" font-family="Inter" font-weight="800" font-size="14" fill="#ffd200">PICK SHEET</text><rect x="-80" y="40" width="160" height="12" rx="3" fill="#9aa1ab"/></g>`
    else { const e = t - 1.18; for (let i = 0; i < 14; i++) { const a = -Math.PI * hash(i + 2), v = 120 + hash(i + 5) * 220; s += `<rect x="${mx + 250 + Math.cos(a) * v * e}" y="${FIELD_Y + 230 + Math.sin(a) * v * e + 300 * e * e}" width="${10 + hash(i) * 16}" height="${6 + hash(i + 1) * 10}" fill="${i % 3 ? "#c9ced6" : "#1e2a3a"}" transform="rotate(${e * 500 + i * 30})"/>` } }
    return s + bigWord("CRUNCH!", t, 1.18, "#ffd200")
  } },
  "flag-stomp": { label: "WRONG · FLAG STOMP", frame: (t) => {
    let s = field(0)
    // the official: Tin Bird in the coach's cap and whistle, throwing from the sideline
    const throwE = smooth(t / 0.35)
    s += `<g transform="translate(330 ${FIELD_Y - 150})">${tin("taciturn", t * 1000, 210, t < 0.5 ? { x: 0.1, y: 0.9 } : undefined)}</g>`
    const fe = smooth((t - 0.25) / 0.6), fx = lerp(380, 300, fe), fy = t < 0.25 ? FIELD_Y - 90 : lerp(FIELD_Y - 90, FIELD_Y + 210, fe) - Math.sin(fe * Math.PI) * 160
    s += `<g transform="translate(${fx} ${fy}) rotate(${t < 0.85 ? t * 500 : 425})"><path d="M-36 -26 Q0 -40 36 -26 L36 22 Q0 9 -36 22 Z" fill="#ffd200" stroke="#8a6d00" stroke-width="3"/></g>`
    void throwE
    const st = t > 0.95 ? Math.abs(Math.sin((t - 0.95) * 9)) : 0
    s += `<g transform="translate(40 ${FIELD_Y - 20 - st * 40})">${mochi("angry", t * 1000, 270)}</g>`
    if (t > 0.95 && st < 0.15) s += `<ellipse cx="175" cy="${FIELD_Y + 265}" rx="${90}" ry="14" fill="#1d5a29" opacity="0.6"/>`
    return s + bigWord("FLAG!", t, 0.85, "#ffd200")
  } },
}

M["offset"] = { label: "SPLIT · OFFSETTING PENALTIES", frame: (t) => {
  let s = field(0)
  // the official in the middle; a flag from each sideline, crossing
  s += `<g transform="translate(165 ${FIELD_Y - 200})">${tin("taciturn", t * 1000, 210)}</g>`
  for (const side of [-1, 1]) {
    const fe = smooth((t - 0.15) / 0.7), fx = lerp(side < 0 ? 30 : 510, side < 0 ? 200 : 340, fe)
    const fy = t < 0.15 ? FIELD_Y - 60 : lerp(FIELD_Y - 60, FIELD_Y + 200, fe) - Math.sin(fe * Math.PI) * 220
    s += `<g transform="translate(${fx} ${fy}) rotate(${t < 0.85 ? side * t * 520 : side * 440})"><path d="M-34 -24 Q0 -38 34 -24 L34 20 Q0 8 -34 20 Z" fill="#ffd200" stroke="#8a6d00" stroke-width="3"/></g>`
  }
  // Mochi, perplexed, shrugs between them
  const shrug = t > 1.0 ? Math.abs(Math.sin((t - 1.0) * 5)) * 22 * Math.exp(-(t - 1.0) * 0.6) : 0
  s += `<g transform="translate(140 ${FIELD_Y + 30 - shrug})">${mochi("perplexed", t * 1000, 260)}</g>`
  return s + bigWord("OFFSETTING!", t, 0.9, "#ffd76a")
} }
