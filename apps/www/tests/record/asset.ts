/**
 * Makes one of an episode's assets on its own (ASSETS-R, C1300), from what
 * its render kept in the episode's folder, with the video untouched: the
 * asset home's worker runs when the owner asks for one an episode lacks
 * (`POST /feeds/:feed/videos/:key/produce`). Only an asset made `alone`
 * (`@some-ui/video-render/assets`) can be asked for; one made by the render
 * (the video, its description) comes only by rendering again.
 *
 *   pnpm --filter www record:asset --asset thumbnail --feed call --root <episode folder> --out <work folder>
 *
 * `--feed` is the episode's feed (its genre); `--root` is its folder on home,
 * read only, where its recorder left `cut-list.json` and its facts' file
 * (`./thumbnail-facts`); `--out` is the folder home's worker hands it, the
 * only place it writes (`./asset-make`), and home puts the file beside the
 * video. A film made in a session (`--feed something-cool`, a genre home has
 * no feed of) is run by the session on its own folder, which holds
 * `film.json` and no cut list. A thumbnail is drawn as its recorder draws it (C1026), the same
 * bytes for the same folder. Exit 0 means `<out>/thumbnail.png` was written;
 * exit 1, with why on stderr, means none was. A refusal the same folder
 * will always give (a facts or cut-list file missing or unreadable, a title
 * no readable size fits) is one stderr line starting `asset refused: `
 * (`REFUSED_PREFIX`), which home's worker holds the ask on; any other exit 1
 * (a work folder in the episode's, a thumbnail already in `--out`, which it
 * never overwrites, a flag this build doesn't know, which is how home asked
 * and not the folder's answer, or a crash) carries no such line, and home
 * tries again.
 */

import { parseArgs } from "node:util"
import { assertNever } from "@some-ui/core-utils"
import { GENRES } from "@some-ui/styles/brand/genres"
import type { Genre } from "@some-ui/styles/brand/genres"
import { ALONE_ASSETS, isAloneAsset } from "@some-ui/video-render/assets"

import { makeAsset, refusedLine } from "./asset-make"
import { fail, here, launchChromium, runCommand } from "./command"

const { values } = parseArgs({
  options: {
    asset: { type: "string" },
    feed: { type: "string" },
    root: { type: "string" },
    out: { type: "string" },
  },
})

const isGenre = (value: string): value is Genre =>
  GENRES.some((genre) => genre === value)

await runCommand(async () => {
  const { asset, feed, root, out } = values
  if (asset === undefined || !isAloneAsset(asset))
    fail([`--asset is one of ${ALONE_ASSETS.join(", ")}`])
  if (feed === undefined || !isGenre(feed))
    fail([`--feed is one of ${GENRES.join(", ")}`])
  if (root === undefined) fail(["--root is the episode's folder"])
  if (out === undefined) fail(["--out is the folder to make it in"])
  const browser = await launchChromium()
  try {
    const made = await makeAsset(browser, asset, feed, here(root), here(out))
    switch (made.kind) {
      case "made": {
        console.log(`wrote ${made.path}`)
        return
      }
      case "refused": {
        return fail([refusedLine(made.problems)])
      }
      case "notMade": {
        return fail([`No ${asset} made:`, ...made.problems])
      }
      default: {
        return assertNever(made)
      }
    }
  } finally {
    await browser.close()
  }
})
