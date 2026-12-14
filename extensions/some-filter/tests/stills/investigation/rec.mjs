import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
// usage: node rec.mjs <scenario> <on|off|legacy> <outdir>
import { chromium } from "@playwright/test"
const DIST = resolve(import.meta.dirname, "../../../dist")
const [scn, mode, out] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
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
      ...(on
        ? [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`]
        : []),
    ],
  }
)
const page = ctx.pages()[0] ?? (await ctx.newPage())
const cdp = await ctx.newCDPSession(page)
const frames = []
cdp.on("Page.screencastFrame", async (f) => {
  const i = frames.length
  writeFileSync(
    `${out}/f${String(i).padStart(4, "0")}.jpg`,
    Buffer.from(f.data, "base64")
  )
  frames.push({ i, ts: f.metadata.timestamp })
  cdp
    .send("Page.screencastFrameAck", { sessionId: f.sessionId })
    .catch(() => {})
})
const marks = []
const mark = (label) => marks.push({ label, ts: Date.now() / 1000 })
const start = () =>
  cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 80,
    everyNthFrame: 1,
  })
const scenarios = {
  async hovercard() {
    await page.goto("https://github.com/paulgsc/some-ui/issues/1486", {
      waitUntil: "load",
    })
    await page.waitForTimeout(4000)
    await start()
    await page.waitForTimeout(500)
    mark("insert hover card")
    // INJECTED: GitHub's own Popover classes and its own stylesheets, inserted late as its hovercard script would. Labelled as injected.
    await page.evaluate(() => {
      const a = document.querySelector('a.author, [data-hovercard-type="user"]')
      const r = a.getBoundingClientRect()
      const pop = document.createElement("div")
      pop.className = "Popover js-hovercard-content position-absolute"
      pop.style.cssText = `display:block;left:${r.left}px;top:${r.bottom + window.scrollY + 8}px;z-index:100`
      pop.innerHTML = `<div class="Popover-message Popover-message--large Popover-message--top-left Box color-shadow-large" style="width:360px"><div class="p-3"><div class="d-flex"><img class="avatar avatar-user" width="60" height="60" src="https://avatars.githubusercontent.com/u/9919?s=120"><div class="ml-3"><b class="f4">github</b><div class="color-fg-muted">Injected hover card for this test</div></div></div><div class="mt-3 color-fg-muted">Owns 300+ repositories · Joined 2008</div></div></div>`
      document.body.appendChild(pop)
    })
    await page.waitForTimeout(3000)
  },
  async issuenav() {
    await page.goto("https://github.com/paulgsc/some-ui/issues/1486", {
      waitUntil: "load",
    })
    await page.waitForTimeout(4000)
    await start()
    await page.waitForTimeout(500)
    mark("click #1479 link")
    await page.locator('.markdown-body a[href$="/issues/1479"]').first().click()
    await page.waitForTimeout(5000)
  },
}
await scenarios[scn]()
await cdp.send("Page.stopScreencast")
await page.waitForTimeout(300)
const ds = await page.evaluate(() => ({
  body: { ...document.body.dataset },
  html: { ...document.documentElement.dataset },
}))
writeFileSync(
  `${out}/meta.json`,
  JSON.stringify(
    {
      scn,
      mode,
      frames,
      marks,
      ds,
      url: page.url(),
      browser: ctx.browser()?.version(),
    },
    null,
    1
  )
)
await page.screenshot({ path: `${out}/settled.png` })
await ctx.close()
