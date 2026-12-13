/**
 * Settings › Permissions on the Android app (#3908): the table of every
 * permission the app can hold (`./table`), what the page knows of them
 * (`./model`), the runtime over the native port (`./runtime`) and the page's
 * words (`./words`). The native plugin is imported only when first called,
 * and only in the device build.
 */
import type { PermissionsPort, PermissionsRuntime } from "./runtime"
import { createPermissionsRuntime } from "./runtime"

const UNAVAILABLE = { kind: "unavailable" } as const

// The guard is read inline at each call, so a build without the device
// backend drops the native chunk (build.paths.ts: native-only code) and the
// page says it can't check here.
const lazyNative: PermissionsPort = {
  read: async (keys) =>
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? (await import("./native")).nativePermissions.read(keys)
      : UNAVAILABLE,
  ask: async (ask) =>
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? (await import("./native")).nativePermissions.ask(ask)
      : UNAVAILABLE,
  open: async (screen) =>
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? (await import("./native")).nativePermissions.open(screen)
      : UNAVAILABLE,
}

let shared: PermissionsRuntime | null = null

/** The one runtime the page reads, made on first use. */
export function phonePermissions(): PermissionsRuntime {
  shared ??= createPermissionsRuntime(lazyNative)
  return shared
}
