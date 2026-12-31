/**
 * The desk's ports to home (RR43): `POST /auth/desk/start`, `GET /auth/desk`
 * and `DELETE /auth/desk` (paulgsc/server#1866), each from this browser's
 * passkey session.
 */
import { z } from "zod"

import type { PairingCode } from "@/lib/auth/session"
import type { FileHostTransport } from "@/lib/file-host-config/client"
import {
  FileHostResponseError,
  requestJSON,
} from "@/lib/file-host-config/client"

import type { DeskPorts, DeskSeen } from "./runtime"

const DeskView = z.object({ expiresAt: z.number().nullable() })

const isMissing = (error: unknown): boolean =>
  error instanceof FileHostResponseError && error.status === 404

/** The ports over `transport`. */
export function homeDesk(transport: FileHostTransport): DeskPorts {
  return {
    read: async (): Promise<DeskSeen> => {
      try {
        const { expiresAt } = DeskView.parse(
          await requestJSON<unknown>(transport, "/auth/desk")
        )
        return expiresAt === null
          ? { kind: "unpaired" }
          : { kind: "paired", expiresAt }
      } catch (error) {
        return { kind: isMissing(error) ? "none-here" : "unread" }
      }
    },
    startPairing: () =>
      requestJSON<PairingCode>(transport, "/auth/desk/start", {
        method: "POST",
      }),
    unpair: async (): Promise<void> => {
      try {
        await requestJSON(transport, "/auth/desk", { method: "DELETE" })
      } catch (error) {
        if (!isMissing(error)) throw error
      }
    },
  }
}
