// Signed-out, read-only evidence for Paul’s public Page Filter investigation.
import { chromium } from "@playwright/test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"

const out = process.argv[2]
if (!out) throw Error("Missing witness directory")
await mkdir(out, { recursive: true })
const profile = await mkdtemp(join(tmpdir(), "filter-github-witness-"))
const dist = resolve("dist")
const target = "https://github.com/paulgsc"
const report = { target, status: "no verified failure", modes: {} }
let browser
try {
  browser = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    headless: false, viewport: { width: 1366, height: 768 }, colorScheme: "light",
    args: ["--headless=new", "--no-sandbox", "--disable-extensions-except="+dist, "--load-extension="+dist],
  })
  const extension = browser.serviceWorkers().at(0) ?? await browser.waitForEvent("serviceworker", { timeout: 15_000 })
  const page = browser.pages().at(0) ?? await browser.newPage()
  for (const mode of ["off", "legacy", "auto"]) {
    const entry = report.modes[mode] = {}
    try {
      const response = await page.goto(target, { timeout: 25_000, waitUntil: "domcontentloaded" })
      if (response?.status() !== 200 || page.url() !== target) throw Error("Public profile did not load directly")
      await page.bringToFront()
      await extension.evaluate(async ({ url, mode }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url === url)
        if (!Number.isInteger(tab?.id)) throw Error("No matching public test tab")
        const config = { invert:1, hueRotate:180, sepia:.12, brightness:.5, contrast:.92 }
        await chrome.storage.local.set({filterConfig:config,legacyStyle:"invert",filteredTabIds:mode==="legacy"?[tab.id]:[],tabStates:{[tab.id]:mode}})
        if (mode === "legacy") await chrome.tabs.sendMessage(tab.id,{type:"TOGGLE_FILTER",enabled:true,config})
      },{url:page.url(),mode})
      await page.reload({timeout:25_000,waitUntil:"domcontentloaded"})
      await page.waitForTimeout(700)
      entry.filter = await page.locator("html").evaluate(el=>getComputedStyle(el).filter)
      if ((mode==="legacy") !== entry.filter.includes("invert(1)")) throw Error("Extension mode could not be verified")
      const hover = page.locator('img[data-hovercard-type="achievement"][alt="Achievement: Pull Shark"]:visible').first()
      await hover.waitFor({ state:"visible", timeout:6000 })
      await hover.hover()
      const surface = page.locator('.Popover-message:visible, [data-target="hovercard.card"]:visible, [role="tooltip"]:visible').filter({hasText:/Pull Shark/i}).last()
      await surface.waitFor({ state:"visible", timeout:5000 })
      for (const i of [0, 1, 2]) {
        await page.screenshot({path:join(out,`github-${mode}-hover-${i}.png`), timeout:5000})
        if (i !== 2) await page.waitForTimeout(100)
      }
      entry.surface = await surface.evaluate(el=>({rect:{x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}, background:getComputedStyle(el).backgroundColor, color:getComputedStyle(el).color}))
      entry.observation = "Public hover card sampled after it became visible; not a first-paint trace"
    } catch (error) { entry.unavailable = String(error) }
  }
  if (Object.values(report.modes).some(entry=>entry.surface))
    report.status = "public profile captures available for visual review; no failure inferred automatically"
} catch (error) {
  report.unavailable = String(error)
} finally {
  await writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n")
  await browser?.close()
  await rm(profile,{recursive:true,force:true})
}
