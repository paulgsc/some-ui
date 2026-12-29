import { chromium } from "@playwright/test"

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--no-sandbox"],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  })
  const errors: Array<string> = []
  page.on("pageerror", (e) => {
    errors.push(e.message)
  })
  await page.goto(process.env.CARE_URL ?? "http://127.0.0.1:4381")
  const row = page.getByRole("button", { name: /Sample patient 1042/ })
  await row.waitFor()
  if (process.env.CARE_SCREENSHOT_DIR)
    await page.screenshot({
      path: `${process.env.CARE_SCREENSHOT_DIR}/care-desktop.png`,
    })
  await row.click()
  await page
    .getByPlaceholder("Record a simulated call outcome…")
    .fill("Synthetic QA note")
  await page.getByLabel("Complete linked task if reached").check()
  await page.getByRole("button", { name: "Save contact log" }).click()
  await page.getByText("Saved · receipt #1", { exact: true }).last().waitFor()
  await page.getByText("Synthetic QA note", { exact: true }).waitFor()
  await page
    .getByPlaceholder("Why does this case need clinician review?")
    .fill("Synthetic QA concern")
  await page.getByRole("button", { name: "Route escalation" }).click()
  await page.getByText("Saved · receipt #2", { exact: true }).last().waitFor()
  if (process.env.CARE_SCREENSHOT_DIR)
    await page.screenshot({
      path: `${process.env.CARE_SCREENSHOT_DIR}/care-drawer.png`,
    })
  await page.getByRole("button", { name: "Close case", exact: true }).click()
  await page.getByRole("button", { name: /Clinician queue/ }).click()
  await page.getByText("Synthetic QA concern", { exact: true }).waitFor()
  await page
    .getByRole("button", { name: "Acknowledge", exact: true })
    .first()
    .click()
  await page.getByText("Saved · receipt #3", { exact: true }).waitFor()
  await page.reload()
  await page.getByRole("button", { name: /Audit & SLAs/ }).click()
  await page.getByRole("button", { name: "Load audit" }).click()
  await page.getByText("contact.record", { exact: true }).waitFor()
  await page.getByText("escalation.acknowledge", { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page
    .getByRole("button", { name: /Worklist/ })
    .first()
    .click()
  if (process.env.CARE_SCREENSHOT_DIR)
    await page.screenshot({
      path: `${process.env.CARE_SCREENSHOT_DIR}/care-mobile.png`,
    })
  if (errors.length) throw new Error(errors.join("\n"))
} finally {
  await browser.close()
}
