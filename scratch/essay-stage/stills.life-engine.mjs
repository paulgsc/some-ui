// The take essay's cutaway stills, drawn by code (C1028): the black stage of stills3, each with
// its badge, SAMPLE (made-up numbers in Clock's shape) or IMAGINED (an idea, not shipped).
// 1260x760 at 2x. Usage: node stills4.mjs <out-dir>
import { mkdirSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const out = process.argv[2]
mkdirSync(out, { recursive: true })
const C = {
  ground: "#05070a",
  cell: "#0d1117",
  line: "#2a323d",
  text: "#f2f4f7",
  dim: "#8a94a3",
  faint: "#3a424e",
  red: "#ef5b5b",
  green: "#3ecf8e",
  amber: "#f2b84b",
  blue: "#5b8def",
  violet: "#b392f0",
}
const badge = (kind) =>
  `<div style="position:absolute;right:46px;top:34px;padding:8px 16px;border:2px solid ${kind === "SAMPLE" ? C.blue : C.violet};color:${kind === "SAMPLE" ? C.blue : C.violet};border-radius:10px;font-size:19px;letter-spacing:.16em;font-weight:700">${kind === "SAMPLE" ? "SAMPLE DATA" : "IMAGINED · NOT BUILT"}</div>`
const page = (
  kind,
  body
) => `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
html,body{width:1260px;height:760px;background:${C.ground};color:${C.text};font-family:"DejaVu Sans",sans-serif;overflow:hidden;position:relative}
.k{position:absolute;left:52px;top:38px;font-size:19px;letter-spacing:.2em;color:${C.dim};text-transform:uppercase}
.h{position:absolute;left:52px;top:72px;font-size:38px;font-weight:700}
.foot{position:absolute;left:52px;right:52px;bottom:36px;font-size:23px;color:${C.dim};line-height:1.45}
.foot b{color:${C.text}}
.box{background:${C.cell};border:3px solid ${C.line};border-radius:18px;padding:20px 22px}
svg text{font-family:"DejaVu Sans",sans-serif}
</style></head><body>${badge(kind)}${body}</body></html>`
// a fixed pseudo-random stream, so the same inputs give the same stills
let seed = 11
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const COL = {
  sleep: "#3a4a7a",
  work: "#5b8def",
  drive: "#f2b84b",
  eat: "#3ecf8e",
  study: "#b392f0",
  leisure: "#ef7b5b",
}

function weekStrip({
  x0 = 150,
  y0 = 170,
  w = 1040,
  rowH = 54,
  rows,
  hours = [0, 24],
}) {
  const sx = (h) => x0 + ((h - hours[0]) / (hours[1] - hours[0])) * w
  let s = ""
  rows.forEach((r, i) => {
    const y = y0 + i * (rowH + 10)
    s += `<text x="${x0 - 18}" y="${y + rowH * 0.66}" text-anchor="end" font-size="20" fill="${C.dim}">${r.day}</text><rect x="${x0}" y="${y}" width="${w}" height="${rowH}" rx="8" fill="${C.cell}"/>`
    for (const [a, b, k, extra] of r.blocks)
      s += `<rect x="${sx(a)}" y="${y + 4}" width="${Math.max(3, sx(b) - sx(a))}" height="${rowH - 8}" rx="6" fill="${COL[k] || k}" ${extra || ""}/>`
  })
  for (let h = hours[0]; h <= hours[1]; h += 6)
    s += `<text x="${sx(h)}" y="${y0 + rows.length * (rowH + 10) + 22}" text-anchor="middle" font-size="17" fill="${C.faint}">${String(h).padStart(2, "0")}:00</text>`
  return s
}
const legend = (keys, x, y) =>
  keys
    .map(
      (k, i) =>
        `<rect x="${x + i * 170}" y="${y}" width="22" height="22" rx="5" fill="${COL[k]}"/><text x="${x + i * 170 + 32}" y="${y + 18}" font-size="19" fill="${C.dim}">${k}</text>`
    )
    .join("")

const pocketRows = DAYS.map((d, i) => {
  const j = () => (rnd() - 0.5) * 1.6
  const we = i >= 5
  const b = [
    [0, 6.5 + j() * 0.5, "sleep"],
    [23 + j() * 0.4, 24, "sleep"],
    [7 + j() * 0.3, 7.6 + rnd() * 0.4, "eat"],
    [12.3 + j() * 0.4, 13 + rnd() * 0.3, "eat"],
    [18.6 + j(), 19.3 + j() * 0.5, "eat"],
  ]
  if (!we)
    b.push(
      [7.8 + j() * 0.3, 8.4 + rnd() * 0.5, "drive"],
      [8.6, 16.8 + j() * 0.4, "work"],
      [17 + j() * 0.3, 17.5 + rnd() * 0.9, "drive"],
      [20 + j(), 21 + rnd(), "study"]
    )
  else
    b.push(
      [10 + j(), 12 + j(), "leisure"],
      [14 + j(), 15 + rnd(), "study"],
      [16 + j(), 17 + j(), "drive"]
    )
  return { day: d, blocks: b }
})
seed = 7
const durs = Array.from(
  { length: 60 },
  () => 18 + Math.round(-Math.log(1 - rnd() * 0.97) * 9)
)
durs.push(64, 71)
const hist = (() => {
  const bins = new Array(14).fill(0)
  for (const d of durs) bins[Math.min(13, Math.floor((d - 15) / 5))]++
  return bins
})()
const K = 300 / Math.max(...hist)
const sorted = [...durs].sort((a, b) => a - b)
const median = sorted[Math.floor(sorted.length / 2)]

const STILLS = {
  pockets: page(
    "SAMPLE",
    `<div class="k">Everything is a task</div><div class="h">A week collapses into repeating pockets</div>
<svg width="1260" height="760" style="position:absolute;inset:0">${weekStrip({ rows: pocketRows, y0: 160, rowH: 50 })}${legend(["sleep", "eat", "drive", "work", "study", "leisure"], 150, 640)}</svg>
<div class="foot" style="bottom:28px">The same pockets every week, at a <b>different hour</b> and for a <b>different length</b> each time.</div>`
  ),

  spread: page(
    "SAMPLE",
    `<div class="k">One task, every time it happened</div><div class="h">How long the drive home takes</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
${hist.map((n, i) => `<rect x="${130 + i * 72}" y="${560 - n * K}" width="60" height="${n * K}" rx="6" fill="${i >= 9 ? C.red : C.blue}"/>`).join("")}
<line x1="120" y1="560" x2="1150" y2="560" stroke="${C.line}" stroke-width="3"/>
${[15, 25, 35, 45, 55, 65, 75, 85].map((m) => `<text x="${130 + ((m - 15) / 5) * 72}" y="590" font-size="18" fill="${C.faint}" text-anchor="middle">${m} min</text>`).join("")}
<line x1="${130 + ((median - 15) / 5) * 72}" y1="190" x2="${130 + ((median - 15) / 5) * 72}" y2="560" stroke="${C.green}" stroke-width="4" stroke-dasharray="10 8"/>
<text x="${140 + ((median - 15) / 5) * 72}" y="210" font-size="24" fill="${C.green}">median ${median} min</text>
<text x="${130 + 9.5 * 72}" y="${560 - 3 * K - 60}" font-size="24" fill="${C.red}">the tail: spikes</text>
</svg><div class="foot">Median, tail, spikes: the shape the engine reads. Today Clock keeps only a task's usual length, its 28-day median.</div>`
  ),

  pitstop: page(
    "IMAGINED",
    `<div class="k">The pit stop · the same errand at two times</div><div class="h">Rush hour costs more than the fill</div>
<div style="position:absolute;left:52px;right:52px;top:170px;display:grid;grid-template-columns:1fr 1fr;gap:30px;font-size:24px;line-height:1.5">
<div class="box" style="border-color:${C.red}"><div style="color:${C.red};font-weight:700;font-size:28px">Weekday, 5:40 PM</div>
<svg width="520" height="120"><rect x="0" y="30" width="80" height="44" rx="8" fill="${COL.drive}"/><rect x="84" y="30" width="300" height="44" rx="8" fill="${C.red}"/><rect x="388" y="30" width="80" height="44" rx="8" fill="${COL.drive}"/>
<text x="234" y="104" text-anchor="middle" font-size="20" fill="${C.dim}">queue, a full station, the next one</text></svg>
<div style="font-size:40px;font-weight:700;color:${C.red}">+20 min</div></div>
<div class="box" style="border-color:${C.green}"><div style="color:${C.green};font-weight:700;font-size:28px">A free Saturday, 10 AM</div>
<svg width="520" height="120"><rect x="0" y="30" width="80" height="44" rx="8" fill="${COL.drive}"/><rect x="84" y="30" width="60" height="44" rx="8" fill="${C.green}"/><rect x="148" y="30" width="80" height="44" rx="8" fill="${COL.drive}"/>
<text x="114" y="104" text-anchor="middle" font-size="20" fill="${C.dim}">straight in</text></svg>
<div style="font-size:40px;font-weight:700;color:${C.green}">+5 min</div></div></div>
<div class="foot">The numbers are the owner's estimate, not a measurement: Clock doesn't record stops like this yet.</div>`
  ),

  layers: page(
    "SAMPLE",
    `<div class="k">How Clock records · three layers</div><div class="h">Place → activity → task, one tap per layer</div>
<div style="position:absolute;left:52px;right:52px;top:170px;display:grid;grid-template-columns:1fr 50px 1fr 50px 1fr;align-items:stretch;font-size:23px;line-height:1.5">
<div class="box" style="border-color:${C.green}"><div style="font-size:28px;font-weight:700;color:${C.green}">Place</div><div style="color:${C.dim};margin:6px 0 10px">mostly fills itself in</div>Home · home network<br>In the car · car's Bluetooth<br>Work · the timesheet</div>
<div style="display:flex;align-items:center;justify-content:center;font-size:40px;color:${C.dim}">→</div>
<div class="box"><div style="font-size:28px;font-weight:700">Activity</div><div style="color:${C.dim};margin:6px 0 10px">one tap</div>Going to sleep<br>Working on projects<br>Errands</div>
<div style="display:flex;align-items:center;justify-content:center;font-size:40px;color:${C.dim}">→</div>
<div class="box"><div style="font-size:28px;font-weight:700">Task</div><div style="color:${C.dim};margin:6px 0 10px">one tap, nested under the activity</div>Make the bed<br>Brush teeth<br>Lay out clothes</div></div>
<div class="foot">Each layer is a guess you can accept with one tap, or change.</div>`
  ),

  bedtime: page(
    "SAMPLE",
    `<div class="k">A routine nested under an activity</div><div class="h">Home › Going to sleep</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
<rect x="90" y="170" width="1080" height="80" rx="16" fill="${C.cell}" stroke="${C.green}" stroke-width="3"/><text x="120" y="222" font-size="28" fill="${C.text}">Home</text><text x="1140" y="222" font-size="20" fill="${C.green}" text-anchor="end">sensed: home network</text>
<rect x="160" y="270" width="1010" height="80" rx="16" fill="${C.cell}" stroke="${C.line}" stroke-width="3"/><text x="190" y="322" font-size="28" fill="${C.text}">Going to sleep</text><text x="1140" y="322" font-size="20" fill="${C.dim}" text-anchor="end">22:40 · one tap</text>
${["Make the bed", "Bathe", "Brush teeth", "Lay out tomorrow's clothes"].map((t, i) => `<rect x="230" y="${370 + i * 66}" width="940" height="54" rx="12" fill="${C.cell}" stroke="${C.line}" stroke-width="2"/><circle cx="262" cy="${397 + i * 66}" r="11" fill="none" stroke="${i < 2 ? C.green : C.dim}" stroke-width="3"/>${i < 2 ? `<path d="M255 ${397 + i * 66} l5 6 l10 -12" stroke="${C.green}" stroke-width="3" fill="none"/>` : ""}<text x="290" y="${405 + i * 66}" font-size="23" fill="${C.text}">${t}</text>`).join("")}
</svg><div class="foot">A habit to build, held as tasks under the activity.</div>`
  ),

  drawer: page(
    "SAMPLE",
    `<div class="k">When you forget to record</div><div class="h">The guessed window</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
<rect x="80" y="170" width="1100" height="60" rx="10" fill="${C.cell}"/>
<rect x="84" y="174" width="300" height="52" rx="8" fill="${COL.work}"/><rect x="384" y="174" width="250" height="52" rx="8" fill="none" stroke="${C.amber}" stroke-width="4" stroke-dasharray="10 8"/><rect x="638" y="174" width="190" height="52" rx="8" fill="${COL.drive}"/>
<text x="509" y="208" font-size="22" fill="${C.amber}" text-anchor="middle">not said</text>
<path d="M509 236 L509 300" stroke="${C.amber}" stroke-width="3"/>
<rect x="260" y="300" width="740" height="320" rx="24" fill="${C.cell}" stroke="${C.amber}" stroke-width="3"/>
<text x="300" y="352" font-size="22" fill="${C.dim}">2:10 PM – 3:40 PM</text>
<text x="300" y="402" font-size="32" fill="${C.text}" font-weight="700">Still working?</text>
<text x="300" y="440" font-size="22" fill="${C.dim}">Clock's guess, from the hours around it</text>
<rect x="300" y="480" width="300" height="70" rx="14" fill="${C.green}"/><text x="450" y="524" font-size="26" fill="#05070a" text-anchor="middle" font-weight="700">Yes, keep it</text>
<rect x="630" y="480" width="330" height="70" rx="14" fill="none" stroke="${C.line}" stroke-width="3"/><text x="795" y="524" font-size="26" fill="${C.text}" text-anchor="middle">Something else</text>
</svg><div class="foot">One tap agrees with the guess. Knowing <b>which record you're editing</b> is the confusing part today.</div>`
  ),

  floor: page(
    "SAMPLE",
    `<div class="k">The gap deck's floor</div><div class="h">A short stop slips through</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
<line x1="70" y1="360" x2="1190" y2="360" stroke="${C.line}" stroke-width="3"/>
<rect x="90" y="310" width="460" height="100" rx="16" fill="${C.cell}" stroke="${C.green}" stroke-width="4"/><text x="320" y="354" text-anchor="middle" font-size="28" fill="${C.text}">In the car</text><text x="320" y="388" text-anchor="middle" font-size="20" fill="${C.dim}">car's Bluetooth</text>
<rect x="560" y="310" width="130" height="100" rx="16" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="10 8"/><text x="625" y="354" text-anchor="middle" font-size="26" fill="${C.red}">10 min</text><text x="625" y="386" text-anchor="middle" font-size="20" fill="${C.red}">not asked</text>
<rect x="700" y="310" width="470" height="100" rx="16" fill="${C.cell}" stroke="${C.green}" stroke-width="4"/><text x="935" y="354" text-anchor="middle" font-size="28" fill="${C.text}">In the car</text><text x="935" y="388" text-anchor="middle" font-size="20" fill="${C.dim}">car's Bluetooth</text>
<rect x="400" y="470" width="460" height="90" rx="16" fill="${C.cell}" stroke="${C.amber}" stroke-width="3"/><text x="630" y="510" text-anchor="middle" font-size="24" fill="${C.amber}">asks only about gaps ≥ 15 min</text><text x="630" y="542" text-anchor="middle" font-size="20" fill="${C.dim}">from today and yesterday</text>
</svg><div class="foot">From Clock's code: the gap deck reads <b>two days</b> back and skips any gap <b>under 15 minutes</b>. A shorter one stays "not said" unless filled by hand.</div>`
  ),

  gasguess: page(
    "IMAGINED",
    `<div class="k">An idea from the conversation</div><div class="h">"Gas stop?" as a one-tap guess</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
${[
  ["Bluetooth drops", C.amber, 170],
  ["parked away from home and work", C.amber, 520],
  ["Bluetooth reconnects", C.green, 900],
]
  .map(
    ([t, c, x]) =>
      `<circle cx="${x}" cy="230" r="16" fill="${c}"/><text x="${x}" y="280" text-anchor="middle" font-size="22" fill="${C.text}">${t}</text>`
  )
  .join("")}
<line x1="186" y1="230" x2="504" y2="230" stroke="${C.line}" stroke-width="3" stroke-dasharray="8 8"/><line x1="536" y1="230" x2="884" y2="230" stroke="${C.line}" stroke-width="3" stroke-dasharray="8 8"/>
<rect x="330" y="340" width="600" height="250" rx="26" fill="${C.cell}" stroke="${C.violet}" stroke-width="3"/>
<text x="630" y="400" text-anchor="middle" font-size="22" fill="${C.dim}">a 9-minute stop on the drive home</text>
<text x="630" y="455" text-anchor="middle" font-size="40" fill="${C.text}" font-weight="700">Gas stop?</text>
<rect x="380" y="495" width="240" height="64" rx="14" fill="${C.violet}"/><text x="500" y="537" text-anchor="middle" font-size="25" fill="#05070a" font-weight="700">Yes</text>
<rect x="640" y="495" width="240" height="64" rx="14" fill="none" stroke="${C.line}" stroke-width="3"/><text x="760" y="537" text-anchor="middle" font-size="25" fill="${C.text}">Something else</text>
</svg><div class="foot">Not built: nothing in Clock reads a stop from the Bluetooth yet. Instead of a blank gap, a guess you can agree to.</div>`
  ),

  cadence: page(
    "SAMPLE",
    `<div class="k">A chore with no fixed hour</div><div class="h">Laundry as a cadence</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
<text x="90" y="200" font-size="24" fill="${C.dim}">Six weeks, each mark a load of laundry</text>
<line x1="90" y1="300" x2="1170" y2="300" stroke="${C.line}" stroke-width="3"/>
${[0, 5, 13, 17, 26, 31, 37].map((d) => `<circle cx="${90 + d * 25.7}" cy="300" r="15" fill="${C.amber}"/><text x="${90 + d * 25.7}" y="345" text-anchor="middle" font-size="18" fill="${C.faint}">day ${d}</text>`).join("")}
<text x="1170" y="260" text-anchor="end" font-size="22" fill="${C.amber}">every 5 to 9 days, at random hours</text>
<line x1="90" y1="430" x2="1170" y2="430" stroke="${C.line}" stroke-width="3"/>
${[0, 6, 12, 18, 24, 30, 36].map((d) => `<circle cx="${90 + d * 25.7}" cy="430" r="15" fill="${C.green}"/>`).join("")}
<text x="1170" y="400" text-anchor="end" font-size="22" fill="${C.green}">a cadence: every 6 days, at its best hour</text>
<rect x="90" y="500" width="520" height="110" rx="16" fill="${C.cell}" stroke="${C.red}" stroke-width="3"/><text x="120" y="545" font-size="25" fill="${C.red}" font-weight="700">Forcing function</text><text x="120" y="583" font-size="21" fill="${C.dim}">laundry: run out of clothes, it happens</text>
<rect x="650" y="500" width="520" height="110" rx="16" fill="${C.cell}" stroke="${C.blue}" stroke-width="3"/><text x="680" y="545" font-size="25" fill="${C.blue}" font-weight="700">Can be put off</text><text x="680" y="583" font-size="21" fill="${C.dim}">practice: it can slip forever</text>
</svg>`
  ),

  lopsided: page(
    "IMAGINED",
    `<div class="k">The engine's persuasion is visual</div><div class="h">A lopsided week, evened out</div>
<svg width="1260" height="760" style="position:absolute;inset:0">
${(() => {
  const a = [3.5, 0.5, 0, 4, 0.5, 0, 0]
  const b = [1.2, 1, 1.3, 1, 1.2, 1.1, 1]
  let s = ""
  DAYS.forEach((d, i) => {
    s += `<rect x="${110 + i * 70}" y="${560 - a[i] * 80}" width="52" height="${a[i] * 80}" rx="6" fill="${C.red}"/><text x="${136 + i * 70}" y="590" text-anchor="middle" font-size="18" fill="${C.faint}">${d}</text>`
    s += `<rect x="${700 + i * 70}" y="${560 - b[i] * 80}" width="52" height="${b[i] * 80}" rx="6" fill="${C.green}"/><text x="${726 + i * 70}" y="590" text-anchor="middle" font-size="18" fill="${C.faint}">${d}</text>`
  })
  return s
})()}
<line x1="100" y1="560" x2="600" y2="560" stroke="${C.line}" stroke-width="3"/><line x1="690" y1="560" x2="1190" y2="560" stroke="${C.line}" stroke-width="3"/>
<text x="350" y="200" text-anchor="middle" font-size="26" fill="${C.red}">errands bunched into two days</text><text x="945" y="200" text-anchor="middle" font-size="26" fill="${C.green}">the same hours, spread</text>
<text x="645" y="400" text-anchor="middle" font-size="44" fill="${C.dim}">→</text>
</svg><div class="foot">The bet: seeing the spike and the asymmetry makes the guidance easier to follow.</div>`
  ),

  next: page(
    "IMAGINED",
    `<div class="k">What's next</div><div class="h">More of the day, sensed</div>
<div style="position:absolute;left:52px;right:52px;top:170px;display:grid;grid-template-columns:1fr 1fr;gap:30px;font-size:24px;line-height:1.55">
<div class="box" style="border-color:${C.green}"><div style="color:${C.green};font-weight:700;font-size:28px;margin-bottom:10px">Sensed today</div>the car's Bluetooth<br>the home network</div>
<div class="box" style="border-color:${C.violet}"><div style="color:${C.violet};font-weight:700;font-size:28px;margin-bottom:10px">Next, not built</div>a desktop daemon: when the computer is in use<br>a browser extension: what's being browsed</div></div>
<div class="foot">First, learn from the current version; then work through the user stories.</div>`
  ),

  origin: page(
    "SAMPLE",
    `<div class="k">The origin</div><div class="h">A week with no practice, and the open windows in it</div>
<svg width="1260" height="760" style="position:absolute;inset:0">${weekStrip({ rows: pocketRows.map((r, i) => ({ day: r.day, blocks: r.blocks.filter((b) => b[2] !== "study").concat(i < 5 ? [[19.6 + (i % 3) * 0.3, 21 + (i % 2) * 0.5, "none", `fill="none" stroke="${C.amber}" stroke-width="4" stroke-dasharray="8 6"`]] : [[13.5, 15.5, "none", `fill="none" stroke="${C.amber}" stroke-width="4" stroke-dasharray="8 6"`]]) })), y0: 160, rowH: 50 })}
<rect x="150" y="640" width="28" height="22" rx="5" fill="none" stroke="${C.amber}" stroke-width="3" stroke-dasharray="6 5"/><text x="190" y="658" font-size="19" fill="${C.dim}">an open window: free, and no practice in it</text></svg>`
  ),
}
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
const pg = await browser.newPage({
  viewport: { width: 1260, height: 760 },
  deviceScaleFactor: 2,
})
for (const [name, html] of Object.entries(STILLS)) {
  await pg.setContent(html)
  await pg.screenshot({ path: join(out, `${name}.png`) })
}
await browser.close()
process.stdout.write(`${Object.keys(STILLS).length} stills\n`)
