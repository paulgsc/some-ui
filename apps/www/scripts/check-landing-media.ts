// A publish must not trade the existing site for a lead made of placeholders.
// Local and PR builds can still exercise the public fallback without media.
import { statSync } from "node:fs"
import { resolve } from "node:path"

import { slotKeys } from "../src/landing/variants.ts"
import { LANDING_WORDS } from "../src/landing/words.ts"

const root = process.argv[2] ?? resolve(import.meta.dirname, "../dist")
const required = LANDING_WORDS.features.flatMap((feature) => [
  feature.picture.still,
  ...feature.actions.flatMap((action) =>
    action.kind === "demo" ? [action.clip] : []
  ),
])
const missing = required.filter(
  (key) =>
    !slotKeys(key).some((variant) => {
      const stat = statSync(resolve(root, "media", variant), {
        throwIfNoEntry: false,
      })
      return stat?.isFile() === true && stat.size > 0
    })
)
if (missing.length > 0) {
  throw new Error(
    `Pages would replace lead evidence with placeholders: ${missing.join(", ")}`
  )
}
