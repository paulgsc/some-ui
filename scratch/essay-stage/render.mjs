import { spawn } from "node:child_process"
// Renders essay frames [from, to) at FPS as JPEG into ffmpeg, one chunk per process.
// Usage: node render.mjs <essay.html> <from-frame> <to-frame> <out.mp4>
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const FPS = 25
const [html, a, z, out] = process.argv.slice(2)
const ff = spawn(
  "ffmpeg",
  [
    "-v",
    "error",
    "-y",
    "-f",
    "image2pipe",
    "-framerate",
    String(FPS),
    "-c:v",
    "mjpeg",
    "-i",
    "-",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    out,
  ],
  { stdio: ["pipe", "inherit", "inherit"] }
)
const b = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
const p = await b.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
})
await p.goto(`file://${html}`)
await p.waitForFunction(() => window.__essay && window.__essay.ready(), null, {
  timeout: 60000,
})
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
// warm the creature's own clock a second before the chunk starts, so chunks join smoothly
for (let k = 25; k > 0; k--)
  await p.evaluate(
    (t) => {
      window.__essay.drawAt(t)
    },
    Math.max(0, (Number(a) - k) / FPS)
  )
for (let i = Number(a); i < Number(z); i++) {
  const d = await p.evaluate((t) => window.__essay.frame(t, 0.9), i / FPS)
  const buf = Buffer.from(d.slice(d.indexOf(",") + 1), "base64")
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r))
}
ff.stdin.end()
await new Promise((r) => ff.on("close", r))
await b.close()
process.stdout.write(`done ${a} ${z}\n`)
