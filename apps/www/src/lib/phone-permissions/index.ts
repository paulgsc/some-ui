/**
 * Settings › Permissions on the Android app (#3908): the table of every
 * permission the app can hold (`./table`), what the page knows of them
 * (`./model`), the runtime over the native port (`./runtime`) and the page's
 * words (`./words`). The native plugin is imported only when first called,
 * and only in the device build.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { AskAnswer, Reading } from "./model"
import { readKeyOf, SWITCHABLE } from "./model"
import type * as NativeModule from "./native"
import type { PermissionsPort, PermissionsRuntime, PortResult } from "./runtime"
import { createPermissionsRuntime } from "./runtime"
import type { PhoneAsk, PhoneSpecial } from "./table"

const UNAVAILABLE = { kind: "unavailable" } as const
const FAILED = { kind: "failed" } as const

/** The native port; null in a build without it; "unloaded" when its chunk didn't load, which a later call tries again. */
type Native = typeof NativeModule | null | "unloaded"

let loading: Promise<Native> | null = null

/**
 * The native port, reported and said as a failure when its chunk won't load,
 * never a rejection a caller's state would wait on (CBT1). The guard is read
 * inline, so a build without the device backend drops the native chunk
 * (build.paths.ts: native-only code) and the page says it can't check here.
 */
function native(): Promise<Native> {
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
            return "unloaded"
          }
        )
      : Promise.resolve(null)
  return loading
}

/** Runs `call` on the native port, or says why it can't. */
async function onNative<T>(
  call: (port: typeof NativeModule.nativePermissions) => Promise<PortResult<T>>
): Promise<PortResult<T>> {
  const module = await native()
  if (module === null) return UNAVAILABLE
  if (module === "unloaded") return FAILED
  return call(module.nativePermissions)
}

const lazyNative: PermissionsPort = {
  read: (keys) => onNative((port) => port.read(keys)),
  ask: (ask, signal) => onNative((port) => port.ask(ask, signal)),
  open: (screen, signal) => onNative((port) => port.open(screen, signal)),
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

const isRead = (reading: Reading | undefined): boolean =>
  reading === "on" || reading === "off"

/** The permissions the person can turn on that are off now, by what turns each on; null when they can't be read. */
export async function permissionsOff(): Promise<ReadonlyArray<
  PhoneAsk | PhoneSpecial
> | null> {
  const keys = SWITCHABLE.map(readKeyOf)
  const read = await lazyNative.read(keys)
  if (read.kind !== "ok") return null
  const { readings } = read.value
  // One the phone gave no reading of is as unknown as all of them.
  if (keys.some((_, index) => !isRead(readings[index]))) return null
  return keys.flatMap((key, index) =>
    readings[index] === "off" ? [key.by === "ask" ? key.ask : key.special] : []
  )
}

let shared: PermissionsRuntime | null = null

/** The one runtime the page reads, made on first use. */
export function phonePermissions(): PermissionsRuntime {
  shared ??= createPermissionsRuntime(lazyNative)
  return shared
}
