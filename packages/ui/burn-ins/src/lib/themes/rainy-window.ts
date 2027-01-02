import { THEMES } from "@burn-ins/lib/captions/theme"
import { f, heart, pick, rng } from "@burn-ins/lib/themes/draw"
import type { Roots, VideoTheme } from "@burn-ins/lib/themes/types"
const r: Roots = {
  night: "#1c1420",
  dusk: "#46303a",
  glass: "#30222c",
  glassLit: "#4a3541",
  ink: "#f0dcc8",
  paper: "#fff2e0",
  paperInk: "#4a2f38",
  love: "#f0a3bd",
  glow: "#f2be6c",
  calm: "#c4b3f3",
  corner: 16,
  tempo: 1,
}
const WIN = { x: 560, y: -60, w: 1300, h: 800 }
/** The books on the shelf, left to right: colour, width, height. */
const BOOKS = [
  ["#e6a0b4", 34, 118],
  ["#b9a6ee", 28, 134],
  ["#f0c78c", 40, 104],
  ["#9cc7b2", 26, 126],
  ["#d58a9c", 36, 142],
  ["#f4ddc6", 24, 112],
] as const
const books = (): string => {
  let x = 44
  let s = ""
  for (const [c, w, h] of BOOKS) {
    s += `<rect x="${x}" y="${560 - h}" width="${w}" height="${h}" rx="5" fill="${c}" opacity=".78"/><rect x="${x + 5}" y="${576 - h}" width="${w - 10}" height="5" rx="2" fill="#fff3e4" opacity=".55"/>`
    x += w + 3
  }
  return s
}
/** What never moves: walls, sky, city, frame, desk. */
function still(): string {
  const r = rng(7)
  let far = ""
  let near = ""
  let lit = ""
  let bok = ""
  for (let i = 0, x = WIN.x - 10; x < WIN.x + WIN.w; i++) {
    const w = 46 + r() * 70
    const h = 120 + r() * 190
    far += `<rect x="${f(x)}" y="${f(700 - h)}" width="${f(w)}" height="${f(h + 60)}" rx="5" fill="#4a3557"/>`
    for (let yy = 700 - h + 14; yy < 690; yy += 20)
      for (let xx = x + 9; xx < x + w - 10; xx += 16)
        if (r() < 0.22)
          lit += `<rect x="${f(xx)}" y="${f(yy)}" width="6" height="8" rx="1.5" fill="${r() < 0.6 ? "#ffd59a" : "#f5b4c8"}" opacity="${f(0.2 + r() * 0.32)}"/>`
    x += w + 4
  }
  for (let x = WIN.x - 10; x < WIN.x + WIN.w;) {
    const w = 80 + r() * 100
    const h = 60 + r() * 110
    near += `<rect x="${f(x)}" y="${f(720 - h)}" width="${f(w)}" height="${f(h + 40)}" rx="7" fill="#33243f"/>`
    if (r() < 0.45)
      near += `<path d="M${f(x)} ${f(720 - h + 4)} l${f(w / 2)} -34 l${f(w / 2)} 34z" fill="#33243f" stroke="#33243f" stroke-width="8" stroke-linejoin="round"/>`
    for (let yy = 720 - h + 18; yy < 720; yy += 28)
      for (let xx = x + 14; xx < x + w - 20; xx += 26)
        if (r() < 0.4)
          lit += `<rect x="${f(xx)}" y="${f(yy)}" width="11" height="14" rx="3" fill="${r() < 0.7 ? "#ffcf8a" : "#ffb9cd"}" opacity="${f(0.32 + r() * 0.34)}"/>`
    x += w + 6
  }
  for (let i = 0; i < 20; i++)
    bok += `<circle cx="${f(WIN.x + r() * WIN.w)}" cy="${f(520 + r() * 230)}" r="${f(8 + r() * 22)}" fill="${pick(["#ffcf8a", "#f7a9c0", "#b9a6ee", "#ffe3b8"], i)}" opacity="${(0.05 + r() * 0.13).toFixed(2)}"/>`
  const pane = WIN.w / 3
  return `<defs>
 <linearGradient id="r-wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46303a"/><stop offset=".5" stop-color="#362530"/><stop offset="1" stop-color="#281c28"/></linearGradient>
 <linearGradient id="r-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#262147"/><stop offset=".45" stop-color="#463463"/><stop offset=".78" stop-color="#8a5378"/><stop offset="1" stop-color="#c37d86"/></linearGradient>
 <radialGradient id="r-warm"><stop offset="0" stop-color="#ffcf8a" stop-opacity=".5"/><stop offset=".4" stop-color="#ffb98a" stop-opacity=".15"/><stop offset="1" stop-color="#ffb98a" stop-opacity="0"/></radialGradient><radialGradient id="r-moon"><stop offset="0" stop-color="#fff0da"/><stop offset=".22" stop-color="#ffe7cf"/><stop offset=".25" stop-color="#ffd9d2" stop-opacity=".34"/><stop offset="1" stop-color="#ffb8cc" stop-opacity="0"/></radialGradient>
 <radialGradient id="r-lamp" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#ffd18b" stop-opacity=".78"/><stop offset=".45" stop-color="#f4a77c" stop-opacity=".3"/><stop offset="1" stop-color="#f4a77c" stop-opacity="0"/></radialGradient>
 <linearGradient id="r-desk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a4c"/><stop offset=".07" stop-color="#724a42"/><stop offset="1" stop-color="#432c30"/></linearGradient>
 <linearGradient id="r-curt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b9788d"/><stop offset=".25" stop-color="#8d586f"/><stop offset=".5" stop-color="#b57389"/><stop offset=".75" stop-color="#87536b"/><stop offset="1" stop-color="#a5687f"/></linearGradient>
 <filter id="r-soft" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="9"/></filter><clipPath id="r-wc"><rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="26"/></clipPath></defs>
 <rect x="-300" y="-200" width="2600" height="1500" fill="url(#r-wall)"/>
 <g clip-path="url(#r-wc)"><rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" fill="url(#r-sky)"/>
 <circle cx="1640" cy="205" r="340" fill="url(#r-moon)"/>
 <g fill="#6b4a75" opacity=".5"><ellipse cx="980" cy="260" rx="260" ry="34"/><ellipse cx="1130" cy="236" rx="180" ry="30"/><ellipse cx="1650" cy="330" rx="230" ry="28"/></g>
 ${far}${near}${lit}${bok}</g>
 <g fill="none" stroke="#5d3f4a" stroke-linecap="round"><rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="26" stroke-width="26"/><path id="r-mull" d="M${WIN.x + pane} ${WIN.y}v${WIN.h}M${WIN.x + 2 * pane} ${WIN.y}v${WIN.h}" stroke-width="16"/></g>
 <rect x="${WIN.x - 46}" y="${WIN.y + WIN.h - 6}" width="${WIN.w + 92}" height="34" rx="14" fill="#74505a"/>
 <g transform="translate(236 0)"><path d="M0 -80V150" stroke="#2a1c22" stroke-width="7"/><path d="M-96 214 C-96 150 -52 128 0 128 S96 150 96 214z" fill="#d99a63"/><path d="M-96 214 C-96 150 -52 128 0 128 C-30 140 -58 170 -58 214z" fill="#f1bd84" opacity=".8"/><ellipse cx="0" cy="214" rx="96" ry="12" fill="#fff0cc"/></g>
 <g transform="translate(-10 0)"><rect x="20" y="560" width="392" height="18" rx="8" fill="#7d5450"/><rect x="60" y="578" width="14" height="30" rx="4" fill="#5e3f40"/><rect x="356" y="578" width="14" height="30" rx="4" fill="#5e3f40"/>${books()}<path d="M300 560l-7 -46h72l-7 46z" fill="#f4ddc6"/><path d="M329 516q-34 -30 -30 -70q30 12 32 50q2 -44 34 -62q4 50 -30 82z" fill="#86b08a"/></g>
 <rect x="-300" y="884" width="2600" height="500" fill="url(#r-desk)"/><rect x="-300" y="884" width="2600" height="6" fill="#c08a72" opacity=".8"/>
 <g opacity=".22" stroke="#3b2429" stroke-width="3" fill="none"><path d="M-200 960 C300 950 700 975 1200 960 S1900 955 2300 964"/><path d="M-200 1030 C400 1020 900 1046 1500 1028 S2000 1034 2300 1030"/></g>`
}
/** the lamp's light, over everything but the cards */
const glow = `<ellipse cx="236" cy="214" rx="760" ry="900" fill="url(#r-lamp)"/>`
/** a jar of tulips and a warm cup, at the desk's right end */
function near(t: number): string {
  const sway = Math.sin(t * 0.7) * 1.6
  const steam = [0, 1, 2]
    .map((i) => {
      const p = (t * 0.28 + i / 3) % 1
      const x = Math.sin(t * 1.1 + i * 2) * 9
      return `<path d="M${f(1650 + i * 13 - 13 + x)} ${f(872 - p * 92)}q9 -14 0 -28t0 -28" stroke="#fff0e4" stroke-width="7" fill="none" stroke-linecap="round" opacity="${(Math.sin(p * Math.PI) * 0.34).toFixed(2)}"/>`
    })
    .join("")
  const tulip = (
    x: number,
    h: number,
    c: string,
    d: string,
    a: number
  ): string =>
    `<g transform="rotate(${f(a + sway)} ${x} 940)"><path d="M${x} 940V${940 - h}" stroke="#6f9b72" stroke-width="7"/><path d="M${x} ${960 - h * 0.6}q30 -20 34 -66q-32 16 -34 66z" fill="#7fae80"/><path d="M${x - 24} ${938 - h}q-6 -46 10 -56q8 8 14 16q6 -8 14 -16q16 10 10 56q-24 22 -48 0z" fill="${c}"/><path d="M${x} ${898 - h}q-16 26 -4 50q18 0 18 -26q0 -14 -14 -24z" fill="${d}" opacity=".55"/></g>`
  return `<g>${tulip(1788, 176, "#f3a0b8", "#d9718f", -7)}${tulip(1830, 214, "#ffd0a0", "#eba768", 5)}${tulip(1812, 140, "#e6b5f0", "#b98ad0", 13)}<path d="M1762 896h98l-9 92q-40 14 -80 0z" fill="#cfe0ea" opacity=".45"/><path d="M1766 920h90l-7 66q-38 12 -76 0z" fill="#a9c8dc" opacity=".4"/></g>
 ${`<g>${steam}<ellipse cx="1650" cy="984" rx="86" ry="13" fill="#2d1b20" opacity=".45"/><path d="M1600 890h100v50q-4 42 -50 42t-50 -42z" fill="#fbe5da"/><path d="M1700 906q36 0 30 28t-38 20" fill="none" stroke="#fbe5da" stroke-width="12"/><ellipse cx="1650" cy="890" rx="50" ry="11" fill="#6e3f33"/>${heart(1648, 936, 1.7, "#f0a3bd")}</g>`}`
}
/** rain on the glass and small lights along the top of the window */
const CURTAINS = `<path d="M470 -80 C520 200 500 480 440 760 L620 760 C660 520 640 250 700 -80z" fill="url(#r-curt)" opacity=".95"/><path d="M1990 -80 C1930 200 1960 480 2010 760 L1810 760 C1770 520 1800 250 1720 -80z" fill="url(#r-curt)" opacity=".95"/>`
const FRAME = `<rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="26" fill="none" stroke="#5d3f4a" stroke-width="26"/>`
function moving(t: number): string {
  const r = rng(31)
  let s = ""
  let l = ""
  let d = ""
  for (let i = 0; i < 90; i++) {
    const x = WIN.x + r() * WIN.w * 1.1
    const sp = 420 + r() * 260
    const len = 20 + r() * 34
    const y = ((r() * 900 + t * sp) % 900) - 80
    s += `<path d="M${f(x - y * 0.08)} ${f(y)}l${f(-len * 0.08)} ${f(len)}"/>`
  }
  for (let i = 0; i < 40; i++) {
    const x = WIN.x + 20 + r() * (WIN.w - 40)
    const slow = r() < 0.3
    const y = (slow ? (r() * 760 + t * (12 + r() * 16)) % 760 : r() * 740) - 30
    d += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2 + r() * 3.4)}"/>`
  }
  let path = "M600 20"
  const pts: Array<[number, number]> = []
  for (let k = 0; k < 4; k++) {
    const a = 600 + k * 310
    path += `Q${a + 155} 116 ${a + 310} 20`
    for (let j = 1; j < 7; j++) {
      const u = j / 7
      pts.push([
        a + 310 * u,
        20 * (1 - u) * (1 - u) + 2 * 116 * u * (1 - u) + 20 * u * u,
      ])
    }
  }
  pts.forEach(([x, y], i) => {
    const b = 0.82 + 0.16 * Math.sin(t * 0.7 + i * 2.1)
    const c = pick(["#ffd591", "#f8a8c2", "#ffe9c9"], i)
    l += `<circle cx="${f(x)}" cy="${f(y + 9)}" r="24" fill="${c}" opacity="${(0.17 * b).toFixed(3)}"/>${heart(x, y + 10, 0.95, c)}`
  })
  return `<g clip-path="url(#r-wc)"><g stroke="#dcd3f5" stroke-width="2" stroke-linecap="round" opacity=".28">${s}</g><g fill="#f3e6ff" opacity=".3">${d}</g></g>${CURTAINS}<path d="${path}" fill="none" stroke="#3d2933" stroke-width="4"/>${l}`
}

const { speaker: _chip, ...SAID } = THEMES.sideline
/** Past its place and back again. */
const back = (x: number): number => {
  const c = 1.2
  const u = Math.min(1, Math.max(0, x))
  return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2
}
const washi = (title: string, c: string, ink: string, left: string): string =>
  `<b style="position:absolute;left:${left};top:-40px;transform:rotate(-2.2deg);padding:7px 34px 9px;font:800 34px/1.1 'Barlow Condensed';color:${ink};white-space:nowrap;border-radius:4px;box-shadow:0 6px 14px #14081259;background:repeating-linear-gradient(90deg,#fff3 0 10px,#fff0 10px 24px),${c}">${title}</b>`
const CORNERS = [
  ["left:-22px;top:-22px", 0],
  ["right:-22px;top:-22px", 90],
  ["right:-22px;bottom:-22px", 180],
  ["left:-22px;bottom:-22px", 270],
] as const
/** Brass, at a wooden frame's four corners. */
const corners = (): string =>
  CORNERS.map(
    ([at, a]) =>
      `<svg style="position:absolute;${at};transform:rotate(${a}deg)" width="54" height="54"><path d="M0 14Q0 0 14 0H54L38 16H20Q16 16 16 20V38L0 54z" fill="#e6b56e"/><circle cx="13" cy="13" r="3" fill="#8f5f34"/></svg>`
  ).join("")
export const rainyWindow: VideoTheme = {
  id: "rainy-window",
  name: "Rainy window",
  roots: r,
  filmed: {
    vim: {
      bg_dim: "#30222c",
      bg0: "#30222c",
      bg1: "#3d2c38",
      bg2: "#3d2c38",
      bg3: "#523d4a",
      bg4: "#523d4a",
      bg5: "#6b5160",
      bg_statusline1: "#432f3c",
      bg_statusline2: "#4e3846",
      bg_statusline3: "#694f5e",
      bg_visual_red: "#5d4553",
      bg_visual_yellow: "#5d4553",
      bg_visual_green: "#5d4553",
      bg_visual_blue: "#5d4553",
      bg_visual_purple: "#5d4553",
      bg_current_word: "#523d4a",
      fg0: "#f0dcc8",
      fg1: "#f8e8d6",
      red: "#f28b82",
      orange: "#f0a46c",
      yellow: "#f2be6c",
      green: "#b7c888",
      aqua: "#94c7a4",
      blue: "#9fb9e0",
      purple: "#e3a0c4",
      bg_red: "#f28b82",
      bg_green: "#b7c888",
      bg_yellow: "#f2be6c",
      grey0: "#8a7280",
      grey1: "#a68d9b",
      grey2: "#c2abb7",
    },
    bar: "#4a3340",
    page: {
      link: "#b04a2c",
      rule: "#b99b8c",
      wash: "#fde0d2",
      mark: "#c4523f",
    },
  },
  place: {
    still: () => still() + glow,
    moving,
    near,
    horizon: [1210, 330],
    soft: 5,
    light: (x, y, s, c, o) => heart(x, y, s * 0.95, c, o),
    far: (F) =>
      `<g clip-path="url(#r-wc)"><ellipse cx="${F.x + F.w / 2}" cy="${F.y + F.h / 2}" rx="560" ry="430" fill="url(#r-warm)"/><rect x="${F.x - 70}" y="${F.y - 70}" width="${F.w + 140}" height="600" rx="26" fill="#3b2947"/><path d="M${F.x - 86} ${F.y - 60}L${F.x + F.w / 2} ${F.y - 190}L${F.x + F.w + 86} ${F.y - 60}z" fill="#4b3357" stroke="#4b3357" stroke-width="22" stroke-linejoin="round"/><rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="22" fill="#ffd79c"/><rect x="${F.x + 14}" y="${F.y + 14}" width="${F.w - 28}" height="${F.h - 28}" rx="14" fill="#6a4a63"/><rect x="${F.x - 20}" y="${F.y + F.h - 6}" width="${F.w + 40}" height="22" rx="9" fill="#6d4a63"/>${[0, 1].map((i) => `<rect x="${F.x + 30 + i * 220}" y="${F.y + F.h + 52}" width="120" height="86" rx="12" fill="#ffcf8a" opacity=".28"/>`).join("")}</g><rect x="${WIN.x + 440}" y="${WIN.y + WIN.h - 19}" width="860" height="26" fill="#5d3f4a"/><rect x="${WIN.x + 300}" y="${WIN.y + WIN.h - 6}" width="1010" height="34" rx="14" fill="#74505a"/>${FRAME}`,
  },
  // an open book: its cover round it, the leaf before turned away on the left, the leaves to come under its edge, and a ribbon
  page: {
    css: `border-radius:6px ${r.corner}px ${r.corner}px 6px;box-shadow:inset 46px 0 40px -34px #7a4a3a73,3px 3px 0 #f3dcc3,6px 6px 0 #e2c4a8,9px 9px 0 #f3dcc3,12px 12px 0 #d9b89c,0 34px 80px #14081299`,
    furniture: (title) =>
      `<i style="position:absolute;z-index:-1;left:-46px;right:-20px;top:-16px;bottom:-24px;border-radius:14px 22px 22px 14px;background:linear-gradient(90deg,#7c3f50,#8f4c5e 8%,#7a3d4f);box-shadow:inset 0 0 0 3px #b9788d"></i><i style="position:absolute;z-index:-1;left:-35px;width:37px;top:0;bottom:-9px;border-radius:12px 0 0 10px;background:linear-gradient(90deg,#f7e4cd,#fff0dc 45%,#c99f83);box-shadow:-3px 4px 0 #e2c4a8"></i><i style="position:absolute;right:74px;bottom:-74px;width:30px;height:66px;background:${r.love};clip-path:polygon(0 0,100% 0,100% 100%,50% 78%,0 100%)"></i>${washi(title, "#f0a3bdf5", "#4a2535", "34%")}`,
    dim: ["#b08372", 0.16],
  },
  // a small framed screen in dark wood, with brass corners
  code: {
    css: `border-radius:${r.corner}px;box-shadow:0 0 0 5px #3b2529,0 0 0 21px #7b5046,0 0 0 25px #a9775f,0 44px 90px #10060fb3,0 0 130px #f2be6c33`,
    furniture: (title) =>
      `${corners()}${title.trim() ? washi(title, "#c4b3f3f5", "#33244f", "40%").replace("top:-40px", "top:-60px") : ""}`,
    dim: ["#1d1219", 0.78],
  },
  lifted: {
    css: `border:0;border-radius:14px;outline:5px solid var(--c);box-shadow:0 20px 50px #12090f9e,0 0 46px color-mix(in srgb,var(--c) 40%,transparent)`,
    tag: `right:16px;top:-34px;border-radius:4px;transform:rotate(-1.6deg);padding:3px 18px 6px;color:#4a2535`,
  },
  trail: (at, q, t, [a, b]) => {
    let d = ""
    let s = ""
    for (let i = 0; i <= 60; i++) {
      const [x = 0, y = 0] = at((q * i) / 60)
      d += `${i ? "L" : "M"}${f(x)} ${f(y)}`
    }
    const [x0 = 0, y0 = 0] = at(0)
    const [x1 = 0, y1 = 0] = at(1)
    const [hx = 0, hy = 0] = at(q)
    const id = `r-t${Math.round(x0)}${Math.round(y1)}`
    for (let i = 0; i < 5; i++) {
      const [x = 0, y = 0] = at(((t * 0.35 + i / 5) % 1) * q)
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="#fff3dc" opacity=".9"/>`
    }
    return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path d="${d}" fill="none" stroke="url(#${id})" stroke-width="22" opacity=".28" stroke-linecap="round" filter="url(#r-soft)"/><path d="${d}" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round"/>${s}${heart(hx, hy, 1.5, "#fff0cf")}`
  },
  pointer: {
    drawn: `<path transform="scale(2.1)" d="M0 0L0 22.5L6 17.4L10 26.4L14.4 24.4L10.4 15.7L18 15.2z" fill="#fff3e4" stroke="#a4566f" stroke-width="2.4" stroke-linejoin="round"/>`,
    ring: "#d9718f",
  },
  caption: {
    ...SAID,
    font: { ...SAID.font, sizePx: 54 },
    colours: {
      text: "#ffeef0",
      highlight: "#ffffff",
      ahead: "#a98796",
      stroke: "#000000",
    },
    plate: {
      colour: "#24161f",
      opacity: 0.9,
      radiusPx: 28,
      padXPx: 24,
      padYPx: 12,
    },
  },
  keys: `min-width:96px;padding:12px 26px 20px;border-radius:22px;color:#4a2535;background:linear-gradient(#fff6ea,#fbe3d6);border-bottom:12px solid #e2a9b8;box-shadow:0 26px 60px #12060fb0,0 0 60px #f0a3bd55`,
  ingredient: {
    laptop: (L) =>
      `<rect x="${L.x - 22}" y="${L.y - 22}" width="${L.w + 44}" height="${L.h + 44}" rx="34" fill="none" stroke="#e9c9cf" stroke-width="22"/><path d="M${L.x - 90} ${L.y + L.h + 22}h${L.w + 180}l-22 40q-6 14 -26 14h${-(L.w + 84)}q-20 0 -26 -14z" fill="#d9b1bb"/><rect x="${L.x + L.w / 2 - 60}" y="${L.y + L.h + 24}" width="120" height="10" rx="5" fill="#b98795"/>`,
    chip: `border-radius:6px;color:#4a2535;box-shadow:0 10px 26px #14081273`,
  },
  moves: {
    page: (p, leaving) => ({
      dx: 0,
      dy: -(1 - p) * 1000,
      turn: (1 - p) * (leaving ? 4 : -5),
      scale: 1,
      solid: p > 0.001 ? 1 : 0,
    }),
    code: (p, leaving) => ({
      dx: leaving ? 0 : (1 - p) * 90,
      dy: 0,
      turn: (1 - p) * 4,
      scale: 0.6 + 0.4 * back(p),
      solid: Math.min(1, p * 2.2),
    }),
    lift: back,
  },
  cast: {
    light: `sepia(.1) brightness(1.02) drop-shadow(-6px -4px 14px #ffcf8a4d)`,
    shadow: "#1a0c12",
  },
}
