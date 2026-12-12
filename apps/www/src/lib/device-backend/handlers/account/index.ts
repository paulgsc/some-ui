/**
 * The routes around the person rather than their content (auth), as the
 * device answers them.
 *
 * **Auth.** One person, no passkey store: `GET /auth/session` always answers
 * signed in, and the ceremony routes answer `503 feature_not_configured`, as
 * `file_host` does with passkeys unconfigured. The lock screen is the phone's.
 *
 * Signals, push and presence were retired with the web nudge (#3691, #3690):
 * the phone schedules its own reminders and never sent any of them.
 */
import type { DeviceRoute } from "@/lib/device-backend/router"
import { errorResponse, json } from "@/lib/device-backend/router"

/** How far ahead the device's always-live session says it runs. */
const SESSION_HORIZON_MS = 30 * 24 * 60 * 60 * 1000

const notConfigured = (): Promise<Response> =>
  Promise.resolve(errorResponse(503, "feature_not_configured"))

const CEREMONIES = [
  "/auth/register/start",
  "/auth/register/finish",
  "/auth/sign-in/start",
  "/auth/sign-in/finish",
  "/auth/passkeys/start",
  "/auth/passkeys/finish",
]

export const accountRoutes: ReadonlyArray<DeviceRoute> = [
  {
    method: "GET",
    path: "/auth/session",
    handler: (_request, { now }): Promise<Response> =>
      Promise.resolve(json(200, { expiresAt: now() + SESSION_HORIZON_MS })),
  },
  // Signing out of the device's one account has nothing to end; `{}` is
  // `file_host`'s answer, and the next `/auth/session` signs back in.
  {
    method: "POST",
    path: "/auth/sign-out",
    handler: (): Promise<Response> => Promise.resolve(json(200, {})),
  },
  {
    method: "POST",
    path: "/auth/sign-out-everywhere",
    handler: (): Promise<Response> => Promise.resolve(json(200, {})),
  },
  ...CEREMONIES.map((path): DeviceRoute => ({
    method: "POST",
    path,
    handler: notConfigured,
  })),
]
