/** This phone's own `RemovalNotes`: over the page's storage and its database. */
import { localStorageOrNull } from "@some-ui/core-utils"

import { deviceBackend } from "@/lib/device-backend/boot"

import { removalNotes } from "./shelf-removals"

export const phoneRemovals = removalNotes(
  localStorageOrNull,
  async () => (await deviceBackend()).context.db
)
