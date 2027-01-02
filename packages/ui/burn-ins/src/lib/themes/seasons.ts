import { f, pick, rng } from "@burn-ins/lib/themes/draw"
import type { Season } from "@burn-ins/lib/themes/types"
export const noSeason: Season = {
  id: "none",
  pointer: null,
  sky: null,
  edge: null,
}
export const newYear: Season = {
  id: "new-year",
  pointer: (r, lit) =>
    `<path d="M9 13L58 84" stroke="#fff6ea" stroke-width="11" stroke-linecap="round"/><path d="M9 13L58 84" stroke="${r.love}" stroke-width="11" stroke-linecap="round" stroke-dasharray="10 12"/><circle r="${f(24 + 14 * lit)}" fill="${r.glow}" opacity="${(0.16 + 0.3 * lit).toFixed(2)}"/><path transform="rotate(-12) scale(${(1.55 + 0.35 * lit).toFixed(2)})" d="M0 -11L3 -3.6L11 -3.2L4.8 1.8L6.9 9.4L0 5L-6.9 9.4L-4.8 1.8L-11 -3.2L-3 -3.6z" fill="#fff0c4" stroke="#d99a4e" stroke-width="1.5" stroke-linejoin="round"/>`,
  sky: (u, [x = 0, y = 0], r, seed) => {
    if (u <= 0 || u >= 1) return ""
    const g = rng(seed)
    const R = 92 * (1 - (1 - u) ** 3)
    const o = Math.sin(Math.PI * Math.min(1, u * 1.02)) * 0.62
    let s = ""
    for (let i = 0; i < 34; i++) {
      const h = i * 2.39996
      const q = Math.sqrt((i + 0.6) / 34) * (0.86 + 0.28 * g())
      s += `<circle cx="${f(x + Math.cos(h) * R * q)}" cy="${f(y + Math.sin(h) * R * q + 34 * u * u)}" r="${f(3.1 * (1 - u * 0.55))}" fill="${i % 3 ? r.glow : r.love}"/>`
    }
    return `<g opacity="${o.toFixed(3)}">${s}</g>`
  },
  edge: (b, r) => {
    let s = ""
    let d = `M${f(b.x + 40)} ${f(b.y + b.h + 5)}`
    const n = Math.max(3, Math.round(b.w / 190))
    const w = (b.w - 80) / n
    for (let k = 0; k < n; k++) {
      const x = b.x + 40 + k * w
      const y = b.y + b.h + 5
      d += `q${f(w / 2)} 34 ${f(w)} 0`
      for (const u of [0.2, 0.5, 0.8]) {
        const px = x + w * u
        const py = y + 2 * 34 * u * (1 - u)
        s += `<circle cx="${f(px)}" cy="${f(py + 8)}" r="15" fill="${r.roots.glow}" opacity=".14"/>${r.place.light(px, py + 9, 0.62, pick([r.roots.glow, r.roots.love, "#fff3d6"], k + Math.round(u * 5)), 0.9)}`
      }
    }
    return `<path d="${d}" stroke="#00000055" stroke-width="3" fill="none"/>${s}`
  },
}
