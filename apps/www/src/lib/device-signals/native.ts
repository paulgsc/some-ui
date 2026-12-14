/**
 * The app's own `DeviceSignals` plugin (`apps/mobile`'s
 * `DeviceSignalsPlugin.java`). Only ever imported dynamically, by `./index`,
 * in the device build.
 *
 * Never resolve `DeviceSignals` itself from a promise: a Capacitor plugin
 * proxy answers every property, `then` included. Call through these
 * functions, which hand back the plugin's own promises unawaited, so every
 * wait is in `./index`'s `callForeign`.
 */
import type { PluginListenerHandle } from "@capacitor/core"
import { registerPlugin } from "@capacitor/core"

/** The next alarm clock, in epoch ms, and the app that set it; both null when none is set. */
export type NativeAlarm = { at: number | null; by: string | null }

type DeviceSignalsPlugin = {
  nextAlarm: () => Promise<NativeAlarm>
  addListener: (
    event: "alarm",
    listener: () => void
  ) => Promise<PluginListenerHandle>
}

const DeviceSignals = registerPlugin<DeviceSignalsPlugin>("DeviceSignals")

export function nextAlarm(): Promise<NativeAlarm> {
  return DeviceSignals.nextAlarm()
}

/** The next alarm changed while the app runs. */
export function onAlarm(listener: () => void): Promise<PluginListenerHandle> {
  return DeviceSignals.addListener("alarm", listener)
}
