import { THEMES } from "@burn-ins/lib/captions/theme"
import { f, pick, rng, star } from "@burn-ins/lib/themes/draw"
import type { Roots, VideoTheme } from "@burn-ins/lib/themes/types"
const r: Roots = {
  night: "#1d1840",
  dusk: "#6b4a86",
  glass: "#2b2447",
  glassLit: "#40366b",
  ink: "#e6def7",
  paper: "#f8effb",
  paperInk: "#3b2c5a",
  love: "#f79ab8",
  glow: "#f7d38c",
  calm: "#b9a8f2",
  corner: 38,
  tempo: 1.15,
}
const hill = (
  y: number,
  a: number,
  w: number,
  ph: number,
  c: string
): string => {
  let d = `M-300 1300`
  for (let x = -300; x <= 2300; x += 50)
    d += `L${x} ${f(y - a * Math.sin(x / w + ph) - a * 0.45 * Math.sin(x / (w * 0.43) + ph * 2.1))}`
  return `<path d="${d}L2300 1300z" fill="${c}"/>`
}
const cloud = (x: number, y: number, s: number, c: string, o: number): string =>
  `<g transform="translate(${f(x)} ${f(y)}) scale(${s})" fill="${c}" opacity="${o}"><rect x="-150" y="-24" width="300" height="48" rx="24"/><circle cx="-66" cy="-34" r="44"/><circle cx="8" cy="-54" r="60"/><circle cx="78" cy="-30" r="40"/></g>`
const petal = (
  x: number,
  y: number,
  a: number,
  s: number,
  c: string,
  o: number
): string =>
  `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${s.toFixed(2)})" d="M0 -9C8 -7 8 5 0 10C-8 5 -8 -7 0 -9z" fill="${c}" opacity="${o.toFixed(2)}"/>`
const blossom = (x: number, y: number, s: number, c: string): string =>
  `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">${[0, 72, 144, 216, 288].map((a) => `<path transform="rotate(${a})" d="M0 -2C9 -8 8 -19 0 -21C-8 -19 -9 -8 0 -2z" fill="${c}"/>`).join("")}<circle r="4" fill="#fbe3a6"/></g>`
const still = (): string => {
  const g = rng(11)
  let stars = ""
  let grass = ""
  let flowers = ""
  for (let i = 0; i < 90; i++)
    stars += `<circle cx="${f(g() * 2000 - 40)}" cy="${f(g() * 430 - 20)}" r="${f(0.9 + g() * 1.7)}" fill="#fff4e6" opacity="${(0.25 + g() * 0.5).toFixed(2)}"/>`
  for (let i = 0; i < 150; i++) {
    const x = g() * 2300 - 200
    const h = 12 + g() * 24
    grass += `<path d="M${f(x)} ${f(908 + g() * 10)}q${f(g() * 8 - 4)} ${f(-h * 0.6)} ${f(g() * 16 - 8)} ${f(-h)}" stroke="#4a3c78" stroke-width="4" fill="none" stroke-linecap="round"/>`
  }
  for (let i = 0; i < 26; i++) {
    const x = g() * 2100 - 90
    const y = 930 + g() * 120
    flowers += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(3 + g() * 3)}" fill="${pick(["#f79ab8", "#cbb8ff", "#fbe3a6"], i)}" opacity=".6"/>`
  }
  const b: Array<[number, number, number]> = [
    [60, 40, 1.5],
    [128, 92, 1.7],
    [205, 66, 1.3],
    [262, 128, 1.6],
    [330, 96, 1.2],
    [372, 150, 1.4],
    [440, 132, 1.1],
    [30, 126, 1.2],
    [176, 158, 1.1],
    [490, 168, 0.9],
    [96, -4, 1.3],
    [300, 30, 1],
  ]
  const flowering = b
    .map(([x, y, s], i) =>
      blossom(x, y, s, pick(["#f5a9c6", "#fbc6d8", "#e79bc2"], i))
    )
    .join("")
  const branch = `<path d="M-60 -20C80 60 220 70 360 120S500 150 540 176M150 70C180 110 190 130 184 172M290 98C310 60 310 40 300 10" stroke="#3a2b57" stroke-width="13" fill="none" stroke-linecap="round"/>${flowering}`
  return `<defs><linearGradient id="d-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f1a47"/><stop offset=".42" stop-color="#4b3a80"/><stop offset=".72" stop-color="#8f5e9e"/><stop offset="1" stop-color="#e59aa9"/></linearGradient>
  <radialGradient id="d-halo"><stop offset="0" stop-color="#ffeccb" stop-opacity=".62"/><stop offset=".35" stop-color="#ffcfc4" stop-opacity=".25"/><stop offset="1" stop-color="#ffb8cc" stop-opacity="0"/></radialGradient>
  <radialGradient id="d-warm"><stop offset="0" stop-color="#ffdf9d" stop-opacity=".5"/><stop offset=".4" stop-color="#ffcf95" stop-opacity=".16"/><stop offset="1" stop-color="#ffcf95" stop-opacity="0"/></radialGradient><linearGradient id="d-lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d490ac"/><stop offset=".5" stop-color="#8a62a4"/><stop offset="1" stop-color="#594688"/></linearGradient>
  <linearGradient id="d-field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b3d7d"/><stop offset="1" stop-color="#2a2150"/></linearGradient></defs>
  <rect x="-300" y="-200" width="2600" height="900" fill="url(#d-sky)"/>${stars}
  <circle cx="1560" cy="205" r="390" fill="url(#d-halo)"/><circle cx="1560" cy="205" r="92" fill="#fff1dc"/><g fill="#f6dcc6" opacity=".75"><circle cx="1530" cy="180" r="15"/><circle cx="1590" cy="228" r="21"/><circle cx="1577" cy="166" r="9"/></g>
  ${hill(604, 46, 330, 0.6, "#8a62a6")}${hill(640, 34, 240, 2.2, "#765397")}
  <rect x="-300" y="660" width="2600" height="150" fill="url(#d-lake)"/>
  ${hill(800, 20, 300, 1.1, "#594789")}<path d="M-300 1300V893C200 872 620 884 980 889S1700 880 2300 892V1300z" fill="url(#d-field)"/>${grass}${flowers}${branch}`
}
const moving = (t: number, far = false): string => {
  const g = rng(29)
  let s = ""
  for (const [x0, v, y, k, c, o] of [
    [300, 5, 250, 0.95, "#a878b4", 0.5],
    [1240, 3.4, 392, 1.2, "#c287ae", 0.42],
    [1980, 4.2, 128, 0.7, "#8f6bb0", 0.5],
  ] as const) {
    const x = ((x0 + t * v) % 2500) - 250
    if (!far || x < 760) s += cloud(x, y, k, c, o)
  }
  for (let i = 0; i < 12; i++) {
    const x = g() * 1900
    const y = g() * 380
    if (far && x > 1080) continue
    s += star(
      x,
      y,
      0.5 + 0.28 * Math.sin(t * 0.8 + i * 2.4),
      "#fff4e6",
      0.55 + 0.3 * Math.sin(t * 0.8 + i * 2.4)
    )
  }
  for (let i = 0; i < (far ? 0 : 9); i++) {
    const y = 672 + i * 8
    const w = (26 + i * 9) * (1 + 0.22 * Math.sin(t * 0.9 + i * 1.7))
    s += `<rect x="${f(1560 - w / 2 + 9 * Math.sin(t * 0.6 + i))}" y="${y}" width="${f(w)}" height="3.4" rx="1.7" fill="#ffe9cf" opacity="${(0.62 - i * 0.024).toFixed(2)}"/>`
  }
  return s
}
const near = (t: number): string => {
  const g = rng(53)
  let s = ""
  for (let i = 0; i < 20; i++) {
    const sp = 20 + g() * 22
    const x0 = g() * 2100
    const y0 = g() * 1200
    const q = g() * 6
    const sc = 0.75 + g() * 0.8
    const y = ((y0 + t * sp) % 1200) - 60
    const x =
      ((x0 + t * (13 + sp * 0.4)) % 2100) - 90 + 26 * Math.sin(t * 0.7 + q)
    s += petal(
      x,
      y,
      40 * Math.sin(t * 0.8 + q) + q * 57,
      sc,
      pick(["#f7a8c6", "#fbcbdc", "#e6a2d0"], i),
      0.62
    )
  }
  for (let i = 0; i < 9; i++) {
    const x = 120 + g() * 1700
    const y = 790 + g() * 130
    const q = g() * 6
    const o = 0.5 + 0.5 * Math.sin(t * 0.9 + q * 3)
    s += `<circle cx="${f(x + 24 * Math.sin(t * 0.4 + q))}" cy="${f(y + 15 * Math.sin(t * 0.53 + q))}" r="13" fill="#ffe08f" opacity="${(0.16 * o).toFixed(3)}"/><circle cx="${f(x + 24 * Math.sin(t * 0.4 + q))}" cy="${f(y + 15 * Math.sin(t * 0.53 + q))}" r="3.6" fill="#fff0bd" opacity="${(0.85 * o).toFixed(2)}"/>`
  }
  return `<g><path d="M1846 986V760q0 -34 -40 -34" stroke="#33285c" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M1806 726v18" stroke="#33285c" stroke-width="6"/><circle cx="1806" cy="782" r="210" fill="url(#d-warm)"/><rect x="1776" y="744" width="60" height="76" rx="20" fill="#ffdf9d"/><rect x="1776" y="744" width="60" height="76" rx="20" fill="none" stroke="#33285c" stroke-width="7"/><path d="M1784 744h44" stroke="#33285c" stroke-width="12" stroke-linecap="round"/></g>${s}`
}
export const moonlitDusk: VideoTheme = {
  id: "moonlit-dusk",
  name: "Moonlit dusk",
  roots: r,
  filmed: {
    vim: {
      bg_dim: "#2b2447",
      bg0: "#2b2447",
      bg1: "#372f59",
      bg2: "#372f59",
      bg3: "#4a4074",
      bg4: "#4a4074",
      bg5: "#5f5490",
      bg_statusline1: "#3a3160",
      bg_statusline2: "#443a6e",
      bg_statusline3: "#5a4f8c",
      bg_visual_red: "#54477f",
      bg_visual_yellow: "#54477f",
      bg_visual_green: "#54477f",
      bg_visual_blue: "#54477f",
      bg_visual_purple: "#54477f",
      bg_current_word: "#4a4074",
      fg0: "#e6def7",
      fg1: "#f1ebff",
      red: "#f79ab8",
      orange: "#f6b592",
      yellow: "#f7d38c",
      green: "#a8dcc0",
      aqua: "#8fd6d8",
      blue: "#9cc4f5",
      purple: "#cfaef5",
      bg_red: "#f79ab8",
      bg_green: "#a8dcc0",
      bg_yellow: "#f7d38c",
      grey0: "#7d72a8",
      grey1: "#9f94c9",
      grey2: "#b9afdd",
    },
    bar: "#3a3160",
    page: {
      link: "#a63a78",
      rule: "#a89bcb",
      wash: "#fbdce9",
      mark: "#c2517f",
    },
  },
  place: {
    still,
    moving,
    near,
    horizon: [1040, 470],
    soft: 5,
    light: (x, y, s, c, o) => star(x, y, s, c, o),
    far: (F) =>
      `<ellipse cx="${F.x + F.w / 2}" cy="${F.y + F.h / 2}" rx="560" ry="430" fill="url(#d-warm)"/><path d="M${F.x + F.w + 6} ${F.y - 96}v-80h50v120" fill="#3a2d66"/><rect x="${F.x - 46}" y="${F.y - 52}" width="${F.w + 92}" height="${F.h + 280}" rx="22" fill="#4a3a7c"/><path d="M${F.x - 92} ${F.y - 40}Q${F.x + F.w / 2} ${F.y - 270} ${F.x + F.w + 92} ${F.y - 40}z" fill="#33285c" stroke="#33285c" stroke-width="20" stroke-linejoin="round"/><rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="46" fill="#ffdf9d"/><rect x="${F.x + 14}" y="${F.y + 14}" width="${F.w - 28}" height="${F.h - 28}" rx="34" fill="#574690"/><rect x="${F.x + F.w / 2 - 44}" y="${F.y + F.h + 62}" width="88" height="150" rx="40" fill="#ffdf9d" opacity=".55"/><path d="M${F.x - 330} 912Q${F.x + F.w / 2} ${F.y + F.h + 70} ${F.x + F.w + 380} 912z" fill="#4b3d7d"/>`,
  },
  page: {
    css: `border-radius:${r.corner}px;box-shadow:0 0 0 9px #ffffff3d,0 0 0 11px #ffffff2e,0 34px 80px #140d3299,0 0 110px #f7b7d64d`,
    furniture: (title) =>
      `<b style="position:absolute;left:34px;top:-33px;padding:7px 28px 10px;border-radius:30px;background:${r.love};color:#4a1f43;font:800 33px/1.1 'Barlow Condensed';box-shadow:0 8px 22px #140d3280;white-space:nowrap">${title}</b><svg style="position:absolute;right:-26px;top:-30px" width="92" height="92" viewBox="0 0 92 92"><circle cx="46" cy="46" r="34" fill="${r.glow}"/><circle cx="46" cy="46" r="34" fill="none" stroke="#e9b765" stroke-width="4"/><path d="M52 26a21 21 0 1 0 12 34a18 18 0 0 1 -12 -34z" fill="#b97f3c" opacity=".75"/></svg>`,
    dim: ["#8f78bb", 0.16],
  },
  code: {
    css: `border-radius:0 0 ${r.corner}px ${r.corner}px;box-shadow:0 0 0 3px ${r.calm}99,0 40px 90px #0f0a28b3,0 0 120px #9c8bff40`,
    furniture: (title) =>
      `<div style="position:absolute;left:-3px;right:-3px;top:-58px;height:59px;border-radius:${r.corner}px ${r.corner}px 0 0;background:linear-gradient(#5d5099,#4a3f7f);border:3px solid ${r.calm}99;border-bottom:0;box-sizing:border-box"><svg style="position:absolute;left:14px;top:0" width="130" height="54"><g transform="translate(24 27)"><circle r="11" fill="${r.love}"/><circle cx="7" cy="-2" r="10" fill="#54478e"/></g><g transform="translate(60 27)"><circle r="11" fill="${r.calm}"/><circle cx="14" cy="-2" r="10" fill="#54478e"/></g><g transform="translate(96 27)"><circle r="11" fill="${r.glow}"/></g></svg><b style="display:block;text-align:center;font:800 32px/54px 'Barlow Condensed';color:${r.ink};white-space:nowrap">${title}</b></div>`,
    dim: ["#1e1838", 0.78],
  },
  lifted: {
    css: `border:0;border-radius:40px;outline:5px solid var(--c);box-shadow:0 22px 50px #0f0a2899,0 0 60px color-mix(in srgb,var(--c) 45%,transparent)`,
    tag: `right:30px;top:-30px;border-radius:22px;padding:4px 22px 7px;color:#3a2150`,
  },
  trail: (at, q, t, [a, b]) => {
    let s = ""
    const n = 26
    for (let i = 0; i <= n; i++) {
      const u = i / n
      if (u > q) break
      const [x = 0, y = 0] = at(u)
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="14" fill="${u < 0.5 ? a : b}" opacity=".16"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(4.6 + 0.8 * Math.sin(t * 1.6 - i * 0.5))}" fill="${u < 0.5 ? "#ffd3e2" : "#ffe9bd"}"/>`
    }
    const [hx = 0, hy = 0] = at(q)
    return s + star(hx, hy, 2, "#fff6df")
  },
  pointer: {
    drawn: `<path transform="scale(2.1)" d="M0 0L0 22.5L6 17.4L10 26.4L14.4 24.4L10.4 15.7L18 15.2z" fill="#fff8ff" stroke="#7a4f9b" stroke-width="2.4" stroke-linejoin="round"/>`,
    ring: r.love,
  },
  caption: {
    ...THEMES.chalk,
    font: { ...THEMES.chalk.font, sizePx: 70 },
    colours: { text: "#fff3fb", highlight: r.glow, stroke: "#2a1f55" },
    effects: { ...THEMES.chalk.effects, highlight: true },
  },
  keys: `min-width:88px;padding:14px 28px 20px;border-radius:60px;color:#fff3fb;background:linear-gradient(#8a78d6e6,#6957b4e6);box-shadow:inset 0 3px 0 #ffffff5c,0 0 0 4px #ffffff33,0 22px 60px #0f0a28b3`,
  ingredient: {
    laptop: (L) =>
      `<path d="M${L.x - 150} ${L.y + L.h + 74}q${L.w / 2 + 150} -40 ${L.w + 300} 0l70 76q-${L.w / 2 + 220} 40 -${L.w + 440} 0z" fill="#c98bb4"/><path d="M${L.x - 176} ${L.y + L.h + 106}q${L.w / 2 + 176} -36 ${L.w + 352} 0" stroke="#f3c6da" stroke-width="10" fill="none" stroke-dasharray="30 26"/><rect x="${L.x - 22}" y="${L.y - 22}" width="${L.w + 44}" height="${L.h + 44}" rx="42" fill="none" stroke="#d9ccf7" stroke-width="22"/><path d="M${L.x - 90} ${L.y + L.h + 22}h${L.w + 180}l-20 36q-8 18 -30 18h${-(L.w + 80)}q-22 0 -30 -18z" fill="#b9a8f2"/>`,
    chip: `border-radius:40px;color:#33204f;box-shadow:0 0 0 5px #ffffff38,0 14px 34px #0f0a2899`,
  },
  moves: {
    page: (p) => ({
      dx: 0,
      dy: (1 - p) * 80,
      turn: (1 - p) * -2.5,
      scale: 0.95 + 0.05 * p,
      solid: p,
    }),
    code: (p) => ({
      dx: 0,
      dy: (1 - p) * 90,
      turn: (1 - p) * 2,
      scale: 0.94 + 0.06 * p,
      solid: Math.min(1, p * 4),
    }),
    lift: (u) => {
      const x = Math.min(1, Math.max(0, u))
      return 1 - (1 - x) ** 3
    },
  },
  cast: {
    light: `brightness(.96) drop-shadow(0 0 1px #ffd9f0) drop-shadow(6px -4px 14px #ffd9c455)`,
    shadow: "#150e38",
  },
}
