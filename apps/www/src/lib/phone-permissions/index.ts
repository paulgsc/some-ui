/**
 * Settings › Permissions on the Android app (#3908): the table of every
 * permission the app can hold (`./table`), what the page knows of them
 * (`./model`), the runtime over the native port (`./runtime`) and the page's
 * words (`./words`). The native plugin is imported only when first called,
 * and only in the device build.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { AskAnswer } from "./model"
import type * as NativeModule from "./native"
import type { PermissionsPort, PermissionsRuntime, PortResult } from "./runtime"
import { createPermissionsRuntime } from "./runtime"
import type { PhoneAsk } from "./table"

const UNAVAILABLE = { kind: "unavailable" } as const

let loading: Promise<typeof NativeModule | null> | null = null

/**
 * The native port, or null when its chunk won't load: said as unavailable
 * and reported, never a rejection a caller's state would wait on (CBT1).
 * The guard is read inline, so a build without the device backend drops the
 * native chunk (build.paths.ts: native-only code) and the page says it can't
 * check here.
 */
function native(): Promise<typeof NativeModule | null> {
  loading ??=
    import.meta.env.VITE_DEVICE_BACKEND === "true"
      ? import("./native").then(
          (module) => module,
          (error: unknown) => {
            reportFailure({
              port: "phone permissions",
              error: {
                ...toIntentError(error),
                kind: "unreachable",
                retryable: true,
              },
            })
            loading = null
            return null
          }
        )
      : Promise.resolve(null)
  return loading
}

const lazyNative: PermissionsPort = {
  read: async (keys) =>
    (await native())?.nativePermissions.read(keys) ?? UNAVAILABLE,
  ask: async (ask, signal) =>
    (await native())?.nativePermissions.ask(ask, signal) ?? UNAVAILABLE,
  open: async (screen) =>
    (await native())?.nativePermissions.open(screen) ?? UNAVAILABLE,
}

/**
 * Asks for one permission where a feature needs it (the car's Bluetooth,
 * #3907), through the same native path the page uses: one table, one way to
 * ask.
 */
export const askPhone = (
  ask: PhoneAsk,
  signal?: AbortSignal
): Promise<PortResult<AskAnswer>> => lazyNative.ask(ask, signal)

/** Whether one permission is on now: a read, which never puts Android's question up. */
export async function isOnPhone(ask: PhoneAsk): Promise<boolean> {
  const read = await lazyNative.read([{ by: "ask", ask }])
  return read.kind === "ok" && read.value.readings[0] === "on"
}

let shared: PermissionsRuntime | null = null

/** The one runtime the page reads, made on first use. */
export function phonePermissions(): PermissionsRuntime {
  shared ??= createPermissionsRuntime(lazyNative)
  return shared
}
