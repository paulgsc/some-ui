import { writeFileSync } from "node:fs"
// Usage: node frames.mjs <essay.html> <out-dir> <t>...   — single frames as PNG, for checking
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const [html, out, ...ts] = process.argv.slice(2)
const b = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
const p = await b.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
})
const errs = []
p.on("pageerror", (e) => errs.push(e.message))
await p.goto(`file://${html}`)
await p.waitForFunction(() => window.__essay && window.__essay.ready(), null, {
  timeout: 60000,
})
// the same fonts render.mjs waits for, so a checked frame looks like the rendered one
await p.evaluate(() =>
  Promise.all(
    [
      "600 96px Fredoka",
      "500 30px Fredoka",
      "700 46px Nunito",
      "600 30px Nunito",
      "400 20px Nunito",
    ].map((f) => document.fonts.load(f))
  )
)
for (const t of ts) {
  const d = await p.evaluate((t) => window.__essay.frame(Number(t), 0.92), t)
  writeFileSync(`${out}/f${t}.jpg`, Buffer.from(d.split(",")[1], "base64"))
}
process.stdout.write(`errors: ${JSON.stringify(errs)}\n`)
await b.close()
