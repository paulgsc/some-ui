/**
 * Settings › Permissions on the Android app (#3908): the table of every
 * permission the app can hold (`./table`), what the page knows of them
 * (`./model`), the runtime over the native port (`./runtime`) and the page's
 * words (`./words`). The native plugin is imported only when first called,
 * and only in the device build.
 */
import type { AskAnswer } from "./model"
import type { PermissionsPort, PermissionsRuntime, PortResult } from "./runtime"
import { createPermissionsRuntime } from "./runtime"
import type { PhoneAsk } from "./table"

const UNAVAILABLE = { kind: "unavailable" } as const

// The guard is read inline at each call, so a build without the device
// backend drops the native chunk (build.paths.ts: native-only code) and the
// page says it can't check here.
const lazyNative: PermissionsPort = {
  read: async (keys) =>
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? (await import("./native")).nativePermissions.read(keys)
      : UNAVAILABLE,
  ask: async (ask, signal) =>
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? (await import("./native")).nativePermissions.ask(ask, signal)
      : UNAVAILABLE,
  open: async (screen) =>
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? (await import("./native")).nativePermissions.open(screen)
      : UNAVAILABLE,
}

/**
 * Asks for one permission where a feature needs it (the car's Bluetooth,
 * #3907), through the same native path the page uses: one table, one way to
 * ask. Aborting `signal` lets go of the wait.
 */
export const askPhone = (
  ask: PhoneAsk,
  signal?: AbortSignal
): Promise<PortResult<AskAnswer>> => lazyNative.ask(ask, signal)

let shared: PermissionsRuntime | null = null

/** The one runtime the page reads, made on first use. */
export function phonePermissions(): PermissionsRuntime {
  shared ??= createPermissionsRuntime(lazyNative)
  return shared
}
