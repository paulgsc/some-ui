/**
 * How the essay-fit family's specs read a fixture page of essay scenes
 * (`./essay-fit.spec.ts`, EF1; `./interview-essay-fit.spec.ts`, EF2): each
 * scene in the stage's frame beside its model's height (`data-model`), and
 * whether the model accepts the essay (`data-essay-fit`).
 */

import { expect, type Page } from "@playwright/test"

type Drawn = {
  readonly id: string
  readonly overflows: boolean
  /** A code block wider than its box, which the frame clips unseen. */
  readonly clipped: boolean
  /** The card's content as drawn, from its tag's top to its last part's foot, in px. */
  readonly height: number
  readonly model: number
}

async function draw(
  page: Page,
  url: string,
  name: string
): Promise<{ accepted: boolean; scenes: ReadonlyArray<Drawn> }> {
  await page.goto(url, { waitUntil: "load" })
  // By its name: moved from another essay, the page may still show that one.
  await page
    .locator(`[data-essay-fit][data-drawn="${name}"] [data-scene]`)
    .first()
    .waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((done) => requestAnimationFrame(() => done(null)))
  })
  const accepted =
    (await page.locator("[data-essay-fit]").getAttribute("data-essay-fit")) ===
    "accepted"
  const scenes = await page.$$eval("[data-essay-fit] [data-model]", (boxes) =>
    boxes.map((box) => {
      const frame = box.querySelector("[data-scene]")
      const card = frame?.children[1]?.firstElementChild?.children[1]
      const top = card?.firstElementChild?.getBoundingClientRect().top ?? 0
      const foot = card?.lastElementChild?.getBoundingClientRect().bottom ?? 0
      return {
        id: frame?.getAttribute("data-scene") ?? "",
        overflows: frame?.getAttribute("data-overflow") === "true",
        clipped: [...(card?.querySelectorAll("pre") ?? [])].some(
          (pre) => pre.scrollWidth > pre.clientWidth + 1
        ),
        height: foot - top,
        model: Number(box.getAttribute("data-model")),
      }
    })
  )
  return { accepted, scenes }
}

/**
 * Draws the essay `name` at `url` and fails where its model says a scene is
 * shorter than drawn, or an essay it accepts has a scene that overflows or
 * clips its code; answers whether the model accepts it.
 */
export async function expectHeld(
  page: Page,
  url: string,
  name: string
): Promise<boolean> {
  const { accepted, scenes } = await draw(page, url, name)
  expect(
    scenes.flatMap((scene) =>
      scene.height > scene.model + 0.5
        ? [
            `${scene.id}: drawn ${scene.height.toFixed(1)} px, model ${scene.model.toFixed(1)}`,
          ]
        : []
    ),
    `${name}: the model says these are shorter than drawn`
  ).toEqual([])
  if (accepted)
    expect(
      scenes
        .filter((scene) => scene.overflows || scene.clipped)
        .map((scene) => scene.id),
      `${name}: accepted, and these overflow or clip their code`
    ).toEqual([])
  return accepted
}
