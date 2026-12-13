import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "@playwright/test"

const [work, out] = process.argv.slice(2)
if (!work || !out) throw new Error("usage: figures.mjs <work> <out>")
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 450 } })
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
const load = (file) =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined
const image = (name, mime) =>
  `data:image/${mime};base64,${readFileSync(name).toString("base64")}`
const commit = /^[a-f0-9]{40}$/u.test(process.env.GITHUB_SHA ?? "")
  ? process.env.GITHUB_SHA.slice(0, 10)
  : "local build"
const date = new Date().toISOString().slice(0, 10)
const css =
  "body{margin:24px;background:#fffdf8;color:#482e20;font:20px/1.4 system-ui}.row{display:flex;gap:15px}.row figure{flex:1;min-width:0;margin:0}img{width:100%;display:block}footer{margin-top:18px;border-top:1px solid #aaa;padding-top:10px;font-size:15px}"
async function draw(file, title, body, note, version) {
  await page.setContent(
    `<!doctype html><style>${css}</style><h1>${esc(title)}</h1>${body}<footer>${esc(note)} · ${commit} · Chromium ${esc(version ?? "")} · ${date}</footer>`
  )
  await page.screenshot({ path: join(out, file), fullPage: true })
}
const row = (entries) =>
  `<div class="row">${entries.map(([src, label]) => `<figure><img alt="" src="${src}"><figcaption>${esc(label)}</figcaption></figure>`).join("")}</div>`

async function measure(sources) {
  return page.evaluate(async (input) => {
    const canvas = document.createElement("canvas")
    canvas.width = 160
    canvas.height = 100
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) throw new Error("No canvas context")
    const fractions = []
    for (const src of input) {
      const img = new Image()
      img.src = src
      await img.decode()
      ctx.drawImage(img, 0, 0, 160, 100)
      const { data } = ctx.getImageData(0, 0, 160, 100)
      let count = 0
      for (let i = 0; i < data.length; i += 4) {
        if (
          data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722 >=
          217
        )
          count++
      }
      fractions.push(count / 16000)
    }
    return fractions
  }, sources)
}

async function visual(scenario, file, title) {
  const on = join(work, `${scenario}-on`)
  const off = join(work, `${scenario}-off`)
  const meta = load(join(on, "meta.json"))
  if (
    !meta?.frames.length ||
    !existsSync(join(off, "settled.png")) ||
    !existsSync(join(on, "settled.png"))
  )
    return
  if (scenario === "issuenav" && !String(meta.url).endsWith("/issues/1479"))
    return
  const mark = meta.marks[0]?.ts
  if (!Number.isFinite(mark)) return
  const frames = meta.frames.filter((f) => f.ts >= mark - 0.5)
  if (frames.length < 2) return
  const thumbs = frames.map((f) =>
    image(join(on, `f${String(f.i).padStart(4, "0")}.jpg`), "jpeg")
  )
  const ratios = await measure(thumbs)
  const floor = Math.max(ratios[0], ratios.at(-1))
  const gate = scenario === "issuenav" ? 0.045 : 0.007
  const first = ratios.findIndex(
    (ratio, i) => frames[i].ts >= mark && ratio > floor + gate
  )
  const last = ratios.findIndex(
    (ratio, i) => i > first && ratio <= floor + gate
  )
  const found = first >= 0 && last > first
  const note = `${scenario === "issuenav" ? "Public GitHub navigation, signed out" : "Public GitHub page; hover card inserted by test"} · auto mode · ${found ? "Candidate bright frame identified by screencast luminance" : "Not reproduced on this run."}`
  const before = image(join(off, "settled.png"), "png")
  const after = image(join(on, "settled.png"), "png")
  await draw(
    file,
    title,
    row([
      [before, "Off, settled"],
      ...(found ? [[thumbs[first], "On, candidate bright frame"]] : []),
      [after, "On, settled"],
    ]),
    note,
    meta.browser
  )
  if (scenario !== "issuenav") return
  const indices = [
    ...new Set(
      found ? [first - 1, first, last - 1, last] : [0, frames.length - 1]
    ),
  ].filter((i) => i >= 0)
  await draw(
    "pf-03-filmstrip.png",
    "Around the issue navigation",
    row(
      indices.map((i) => [
        thumbs[i],
        `${Math.round((frames[i].ts - mark) * 1000)} ms after click`,
      ])
    ),
    note,
    meta.browser
  )
  await draw(
    "pf-comic-settled.png",
    "Page Filter on: settled",
    row([[after, "After navigation"]]),
    note,
    meta.browser
  )
  if (found)
    await draw(
      "pf-comic-flash.png",
      "Candidate bright frame",
      row([[thumbs[first], "Before settling"]]),
      note,
      meta.browser
    )
}

async function logCharts() {
  const off = load(join(work, "log-off.json"))
  const on = load(join(work, "log-on.json"))
  if (
    !off?.streamFinished ||
    !on?.streamFinished ||
    !Number.isFinite(off.clickMs) ||
    !Number.isFinite(on.clickMs)
  )
    return
  const note =
    "Fixture, not GitHub: public CI job 150962067315. Same log off and on."
  const maxWindow = Math.max(1, off.windowMs, on.windowMs)
  const rects = (run, y, color) =>
    run.longTaskDetail
      .map(
        ({ start_ms: start, dur }) =>
          `<rect x="${100 + (start / maxWindow) * 1200}" y="${y}" width="${Math.max(1, (dur / maxWindow) * 1200)}" height="25" fill="${color}"/>`
      )
      .join("")
  const ms = (n) => `${(n / 1000).toFixed(1)} s`
  const chart = `<svg viewBox="0 0 1330 120" width="100%" aria-label="Long tasks over time"><text x="10" y="37">Off</text><text x="10" y="87">On</text>${rects(off, 20, "#2768ad")}${rects(on, 70, "#b64a18")}</svg>`
  await draw(
    "pf-04-actions-log-main-thread.png",
    "Main thread while the sample log grows",
    `<p>Each mark is a task of 50 ms or more.</p>${chart}<p>Log loaded in ${ms(off.wallToDoneMs)} off, ${ms(on.wallToDoneMs)} on.</p>`,
    note,
    on.browser
  )
  const max = Math.max(1, off.clickMs, on.clickMs)
  const bar = (name, value, color) =>
    `<p>${name}: ${ms(value)}</p><div style="height:25px;background:${color};width:${(value / max) * 100}%"></div>`
  await draw(
    "pf-comic-click.png",
    "One click on the sample build log",
    `${bar("Extension off", off.clickMs, "#2768ad")}${bar("Extension on", on.clickMs, "#b64a18")}`,
    note,
    on.browser
  )
}

try {
  for (const [scene, file, title] of [
    [
      "issuenav",
      "pf-01-navigation-flash.png",
      "Moving between public GitHub issues",
    ],
    ["hovercard", "pf-02-hovercard-flash.png", "An inserted hover card"],
  ]) {
    try {
      await visual(scene, file, title)
    } catch (error) {
      process.stderr.write(`${scene}: ${String(error)}\n`)
    }
  }
  await logCharts()
} finally {
  await browser.close()
}
