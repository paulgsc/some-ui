/**
 * A conversation essay's cuts rendered from its podcast's turns: what both
 * conversation recorders do once they have their cut lists, home's job
 * (`./conversation`) and an agent's script (`./conversation-script`).
 *
 * Each cut renders in its own folder under `root` (`<cut>/`: its turns, its
 * pictures, its brand files and cache), and leaves `<cut>.mp4` and
 * `cut-list.<cut>.json` in `root`, and the portrait cut's thumbnail as
 * `thumbnail.png` when it drew one.
 */

import { existsSync } from "node:fs"
import { copyFile, mkdir, rename } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { CONVERSATION_SERIES, turnFile } from "@some-ui/video-render"
import type { Cut, CutList, Series } from "@some-ui/video-render"
import { readSeries } from "@some-ui/video-render/node"

import type { CallValues } from "./call-recording"
import { fail, launchChromium } from "./command"
import { clearThumbnail } from "./thumbnail"
import { cardsEssayFacts } from "./thumbnail-facts"
import { placeBed, policyOf, renderCut, siteOf } from "./voiced"

/** The series each cut pins, sampled in the renderer's workspace. */
const SERIES = resolve(
  import.meta.dirname,
  "../../../../packages/video-render/src/sample/series"
)

/** The series `cut` pins, read from the renderer's samples. */
export async function conversationSeries(cut: Cut): Promise<Series> {
  const { id, version } = CONVERSATION_SERIES[cut]
  const read = await readSeries(join(SERIES, id), version)
  if (!read.ok)
    fail([`${id} v${String(version)} can't be read:`, ...read.problems])
  return read.value
}

export type ConversationRender = {
  readonly root: string
  /** The folder the podcast stage left `turns/` in. */
  readonly said: string
  readonly turns: ReadonlyArray<string>
  readonly title: string
  /** The cuts to render, each with its cut list. */
  readonly cuts: ReadonlyArray<readonly [Cut, CutList]>
  /** Files a scene's picture names, by its path in the cut's folder. */
  readonly pictures?: ReadonlyMap<string, string>
  readonly values: Pick<
    CallValues,
    "dist" | "app" | "brand" | "max-video-minutes" | "max-video-mb" | "cache-mb"
  >
}

/** Renders each of `cuts` in its folder, as the module says. */
export async function renderConversationCuts(
  r: ConversationRender
): Promise<void> {
  const policy = policyOf(r.values)
  const site = await siteOf(r.values)
  const browser = await launchChromium()
  // A render that fails leaves no thumbnail of an earlier run beside it.
  await clearThumbnail(r.root)
  try {
    for (const [cut, list] of r.cuts) {
      const folder = join(r.root, cut)
      await mkdir(join(folder, "turns"), { recursive: true })
      for (const turn of r.turns)
        await copyFile(
          join(r.said, turnFile(turn)),
          join(folder, turnFile(turn))
        )
      for (const [to, from] of r.pictures ?? []) {
        await mkdir(dirname(join(folder, to)), { recursive: true })
        await copyFile(from, join(folder, to))
      }
      const { id, version } = CONVERSATION_SERIES[cut]
      await placeBed(join(SERIES, id), version, r.values.brand, folder)
      await renderCut(folder, join(SERIES, id), list, {
        preview: false,
        episode: `${cut}.mp4`,
        thumbnail: cardsEssayFacts({ title: r.title }),
        marks: () => [],
        policy,
        browser,
        origin: site.origin,
      })
      await rename(join(folder, `${cut}.mp4`), join(r.root, `${cut}.mp4`))
      await copyFile(
        join(folder, "cut-list.json"),
        join(r.root, `cut-list.${cut}.json`)
      )
    }
    // The episode's one thumbnail is its portrait cut's: none when its title
    // didn't fit, as a cards essay's (`writeThumbnail` said why).
    const thumbnail = join(r.root, "portrait", "thumbnail.png")
    if (r.cuts.some(([cut]) => cut === "portrait") && existsSync(thumbnail))
      await copyFile(thumbnail, join(r.root, "thumbnail.png"))
  } finally {
    await browser.close()
    await site.close()
  }
}
