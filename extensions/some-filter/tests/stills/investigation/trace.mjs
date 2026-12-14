import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
// usage: node trace.mjs <scenario> <on|off> <out.json>   (scenarios as in rec.mjs, plus 'log' fixture)
import { chromium } from "@playwright/test"
const DIST = resolve(import.meta.dirname, "../../../dist")
const [scn, mode, out] = process.argv.slice(2)
const on = mode !== "off"
const ctx = await chromium.launchPersistentContext(
  mkdtempSync(join(tmpdir(), "pf-investigation-")),
  {
    headless: false,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    viewport: { width: 1280, height: 800 },
    colorScheme: "light",
    args: [
      "--headless=new",
      "--allow-file-access-from-files",
      ...(on
        ? [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`]
        : []),
    ],
  }
)
const page = ctx.pages()[0] ?? (await ctx.newPage())
const cdp = await ctx.newCDPSession(page)
const events = []
cdp.on("Tracing.dataCollected", (e) => events.push(...e.value))
const done = new Promise((r) => cdp.on("Tracing.tracingComplete", r))
const startTrace = () =>
  cdp.send("Tracing.start", {
    traceConfig: {
      includedCategories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
        "v8.execute",
        "blink.user_timing",
        "toplevel",
      ],
    },
    transferMode: "ReportEvents",
  })
const res = {}
const S = {
  async log() {
    if (!process.env.LOG_URL?.startsWith("file:"))
      throw new Error("A local fixture is required")
    await page.goto(process.env.LOG_URL, { waitUntil: "load" })
    await page.waitForTimeout(200)
    await startTrace()
    const t = Date.now()
    const probes = []
    let finished = false
    const until = Date.now() + 180000
    while (Date.now() < until) {
      const a = Date.now()
      const st = await page.evaluate(() => ({
        done: window.__stream.done,
        lines: document.querySelectorAll(".line").length,
      }))
      probes.push({ at: a - t, rtt: Date.now() - a, lines: st.lines })
      if (st.done) {
        finished = true
        break
      }
      await page.waitForTimeout(250)
    }
    res.streamFinished = finished
    res.wallToDoneMs = Date.now() - t
    const b = Date.now()
    await page.mouse.wheel(0, 4000)
    await page.evaluate(() => 1)
    res.scrollRttMs = Date.now() - b
    const c = Date.now()
    await page.locator("details.step summary").nth(3).click()
    res.clickMs = Date.now() - c
    await page.waitForTimeout(3000)
    res.stream = await page.evaluate(() => {
      const f = window.__stream.frames.slice(2)
      f.sort((x, y) => y - x)
      return {
        ms: Math.round(window.__stream.ended - window.__stream.started),
        maxFrameGap: Math.round(f[0]),
        p95: Math.round(f[Math.floor(f.length * 0.05)]),
        gapsOver200: f.filter((x) => x > 200).length,
        lines: document.querySelectorAll(".line").length,
      }
    })
    res.rttMax = Math.max(...probes.map((p) => p.rtt))
    res.rttP50 = probes.map((p) => p.rtt).sort((x, y) => x - y)[
      Math.floor(probes.length / 2)
    ]
    res.probes = probes.length
  },
}
await S[scn]()
await cdp.send("Tracing.end")
await done
res.ds = await page
  .evaluate(() => ({ ...document.body.dataset }))
  .catch(() => null)
await ctx.close()
// analyse
const main = new Set(
  events
    .filter(
      (e) => e.name === "thread_name" && e.args?.name === "CrRendererMain"
    )
    .map((e) => `${e.pid}:${e.tid}`)
)
const onMain = events.filter(
  (e) => main.has(`${e.pid}:${e.tid}`) && e.ph === "X"
)
const tasks = onMain
  .filter((e) => e.name === "RunTask")
  .map((e) => ({ ts: e.ts, dur: e.dur / 1000 }))
const longs = tasks.filter((t) => t.dur >= 50)
const cls = (u) =>
  !u ? "unknown" : u.startsWith("chrome-extension://") ? "extension" : "page"
const attr = { extension: 0, page: 0, unknown: 0 }
const longAttr = longs.map((t) => {
  const a = { extension: 0, page: 0, unknown: 0, style: 0, layout: 0, paint: 0 }
  for (const e of onMain) {
    if (e.ts < t.ts || e.ts >= t.ts + t.dur * 1000) continue
    if (e.name === "FunctionCall" || e.name === "EvaluateScript")
      a[cls(e.args?.data?.url)] += e.dur / 1000
    if (e.name === "UpdateLayoutTree" || e.name === "RecalculateStyles")
      a.style += e.dur / 1000
    if (e.name === "Layout") a.layout += e.dur / 1000
    if (e.name === "Paint" || e.name === "PrePaint") a.paint += e.dur / 1000
  }
  return {
    start_ms: Math.round((t.ts - tasks[0].ts) / 1000),
    dur: Math.round(t.dur),
    ...Object.fromEntries(
      Object.entries(a).map(([k, v]) => [k, Math.round(v)])
    ),
  }
})
for (const e of onMain)
  if (e.name === "FunctionCall" || e.name === "EvaluateScript")
    attr[cls(e.args?.data?.url)] += e.dur / 1000
const count = (n) => onMain.filter((e) => e.name === n).length
const sum = (n) =>
  Math.round(
    onMain.filter((e) => e.name === n).reduce((s, e) => s + e.dur / 1000, 0)
  )
const extFns = {}
for (const e of onMain)
  if (e.name === "FunctionCall" && cls(e.args?.data?.url) === "extension") {
    const k = `${e.args.data.functionName || "(anon)"}@${e.args.data.url.split("/").pop()}:${e.args.data.lineNumber}`
    extFns[k] = (extFns[k] || 0) + e.dur / 1000
  }
const summary = {
  scn,
  mode,
  ...res,
  browser: ctx.browser()?.version(),
  windowMs: tasks.length
    ? Math.round((tasks.at(-1).ts - tasks[0].ts) / 1000)
    : 0,
  mainThreadBusyMs: Math.round(tasks.reduce((s, t) => s + t.dur, 0)),
  longTasks: longs.length,
  longTaskMs: Math.round(longs.reduce((s, t) => s + t.dur, 0)),
  maxTaskMs: Math.round(Math.max(0, ...tasks.map((t) => t.dur))),
  scriptMsByOrigin: Object.fromEntries(
    Object.entries(attr).map(([k, v]) => [k, Math.round(v)])
  ),
  counts: {
    Paint: count("Paint"),
    UpdateLayoutTree: count("UpdateLayoutTree"),
    Layout: count("Layout"),
    FireAnimationFrame: count("FireAnimationFrame"),
  },
  ms: {
    style: sum("UpdateLayoutTree"),
    layout: sum("Layout"),
    paint: sum("Paint"),
  },
  topExtensionFns: Object.entries(extFns)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k, v]) => [k, Math.round(v)]),
  longTaskDetail: longAttr,
}
writeFileSync(out, JSON.stringify(summary, null, 1))
