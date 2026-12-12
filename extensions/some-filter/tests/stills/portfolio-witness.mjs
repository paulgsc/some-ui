// A public guest session. This run never signs in and does not bypass a gate.
import { chromium } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile, mkdtemp, rm } from "node:fs/promises"
import { resolve, join } from "node:path"
import { tmpdir } from "node:os"

const out = process.argv.at(2)
if (!out) throw Error("Missing witness directory")
await mkdir(out, { recursive: true })
const profile = await mkdtemp(join(tmpdir(), "filter-witness-"))
const dist = resolve("dist")
const report = { mode: "legacy invert", target: "https://www.youtube.com/", status: "not reproduced" }
let browser
try {
  browser = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    headless: false, viewport: { width: 1366, height: 768 }, colorScheme: "light",
    args: ["--headless=new", "--no-sandbox", "--disable-extensions-except="+dist, "--load-extension="+dist],
  })
  const extension = browser.serviceWorkers().at(0) ?? await browser.waitForEvent("serviceworker", { timeout: 15_000 })
  const page = browser.pages().at(0) ?? await browser.newPage()
  await page.goto(report.target, { timeout: 30_000, waitUntil: "domcontentloaded" })
  await page.bringToFront()
  report.actualURL = page.url()
  report.title = await page.title()
  if (new URL(page.url()).hostname !== "www.youtube.com") throw Error("Guest page redirected; no login or consent bypass attempted")
  const settings = page.getByRole("button", { name: "Settings", exact: true }).first()
  await settings.waitFor({state:"visible", timeout:12_000})
  await extension.evaluate(async url => {
    const item = (await chrome.tabs.query({})).find(t=>t.url===url)
    if (typeof item?.id !== "number") throw Error("No matching test tab")
    const config = { invert:1, hueRotate:180, sepia:.12, brightness:.5, contrast:.92 }
    await chrome.storage.local.set({filterConfig:config,legacyStyle:"invert",filteredTabIds:[item.id],tabStates:{[item.id]:"legacy"}})
    await chrome.tabs.sendMessage(item.id,{type:"TOGGLE_FILTER",enabled:true,config})
  },page.url())
  await page.waitForFunction(()=>getComputedStyle(document.documentElement).filter.includes("invert(1)"), {timeout:5_000})
  report.documentFilter = await page.locator("html").evaluate(el=>getComputedStyle(el).filter)
  await settings.click()
  const panel=page.locator("ytd-multi-page-menu-renderer:visible, tp-yt-iron-dropdown:visible").last()
  await panel.waitFor({state:"visible",timeout:7_000})
  const box=await panel.boundingBox()
  if (!box||box.width<100||box.height<100) throw Error("No reliable settings menu bounds")
  const full=join(out,"guest-menu.png")
  await page.screenshot({path:full,animations:"disabled"})
  const p=(x,y)=>{
    const bytes=execFileSync("ffmpeg",["-hide_banner","-v","error","-i",full,"-vf",`crop=8:8:${Math.floor(x)}:${Math.floor(y)}`,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","pipe:1"])
    return bytes.length ? [...bytes].reduce((a,b)=>a+b,0)/bytes.length : null
  }
  report.samples={menu:p(box.x+18,box.y+14),page:p(450,21)}
  if (report.samples.menu>195 && report.samples.page<90) report.status="bright guest menu candidate; inspect the screenshot before using it"
}catch(error){
  report.unavailable=String(error)
}finally{
  await writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n")
  await browser?.close()
  await rm(profile,{recursive:true,force:true})
}
