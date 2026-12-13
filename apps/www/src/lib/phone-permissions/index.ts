/**
 * Settings › Permissions on the Android app (#3908): the table of every
 * permission the app can hold (`./table`), what the page knows of them
 * (`./model`), the runtime over the native port (`./runtime`) and the page's
 * words (`./words`). The native plugin is imported only when first called,
 * so no other build loads it.
 */
import type { PermissionsPort, PermissionsRuntime } from "./runtime"
import { createPermissionsRuntime } from "./runtime"

const lazyNative: PermissionsPort = {
  read: async (keys) => (await import("./native")).nativePermissions.read(keys),
  ask: async (ask) => (await import("./native")).nativePermissions.ask(ask),
  open: async (screen) =>
    (await import("./native")).nativePermissions.open(screen),
}

let shared: PermissionsRuntime | null = null

/** The one runtime the page reads, made on first use. */
export function phonePermissions(): PermissionsRuntime {
  shared ??= createPermissionsRuntime(lazyNative)
  return shared
}
