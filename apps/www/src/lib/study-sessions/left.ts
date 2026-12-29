/**
 * This phone's record of its own study sessions that left it, on their own or
 * let go by hand (`device-backend/sessions-left`), as the app reads and writes it. Device
 * build only (`build.paths.ts`).
 */
import { queryClient } from "@/providers/tanstack-query"
import { localStorageOrNull } from "@some-ui/core-utils"

import { deviceBackend } from "@/lib/device-backend/boot"
import type { Leaving, LeftSession } from "@/lib/device-backend/sessions-left"
import {
  everyLeft,
  hasLeft,
  heardLeft,
  leaveUnchanged,
  letGoLeft,
} from "@/lib/device-backend/sessions-left"
import type { SqlDriver } from "@/lib/device-backend/sql"
import { scopeOfPairing } from "@/lib/home-link/sent"
import { sessionsKey } from "@/lib/tenant/queries"

const db = async (): Promise<SqlDriver> => (await deviceBackend()).context.db

const changed = (): void =>
  void queryClient.invalidateQueries({ queryKey: sessionsKey })

export const sessionsLeft = {
  every: async (): Promise<ReadonlyArray<LeftSession>> => everyLeft(await db()),
  has: async (id: string): Promise<boolean> => hasLeft(await db(), id),
  /** Removes each of `leaving` unchanged since that `may` still go, noted as left for the home of `under`; the ids that went. */
  leave: async (
    leaving: ReadonlyArray<Leaving>,
    under: string,
    may: (id: string) => boolean
  ): Promise<ReadonlyArray<string>> => {
    const home = {
      pairing: under,
      scope: scopeOfPairing(localStorageOrNull(), under),
    }
    try {
      const left = await leaveUnchanged(await db(), leaving, home, may)
      if (left.length > 0) changed()
      return left
    } catch (error) {
      // Undone: a list read part-way through lacks what was put back, and its
      // first read, still on its way, isn't asked again unless stopped.
      await queryClient.cancelQueries({ queryKey: sessionsKey })
      changed()
      throw error
    }
  },
  /** Hears what home lists `under` a pairing. Never throws: the next read tells it again. */
  heard: async (
    homeIdOf: (one: LeftSession) => string | null,
    under: string
  ): Promise<void> => {
    try {
      const scope = scopeOfPairing(localStorageOrNull(), under)
      if (await heardLeft(await db(), homeIdOf, { pairing: under, scope }))
        changed()
    } catch {
      // Ignored: the store can't be read just now, which its own reads say.
    }
  },
  /** Marks one as let go by hand; false where it hadn't left. */
  letGo: async (id: string): Promise<boolean> => {
    const isLeft = await letGoLeft(await db(), id)
    if (isLeft) changed()
    return isLeft
  },
}
