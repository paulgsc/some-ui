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

/** Whether this phone's alarm plans the wake, and when a send with the app closed last reached home (epoch ms, 0 before one). */
export type NativeAlarmSignal = { on: boolean; sentClosedAt: number }

/** The records the phone made and holds for the page, as it made them. */
export type NativeHeld = { records: Array<unknown> }

type DeviceSignalsPlugin = {
  alarmSignal: () => Promise<NativeAlarmSignal>
  turnAlarm: (options: { on: boolean }) => Promise<NativeHeld>
  lookAlarm: () => Promise<NativeHeld>
  held: () => Promise<NativeHeld>
  drained: (options: { ids: Array<string> }) => Promise<void>
  addListener: (
    event: "alarm",
    listener: () => void
  ) => Promise<PluginListenerHandle>
}

const DeviceSignals = registerPlugin<DeviceSignalsPlugin>("DeviceSignals")

export function alarmSignal(): Promise<NativeAlarmSignal> {
  return DeviceSignals.alarmSignal()
}

export function turnAlarm(on: boolean): Promise<NativeHeld> {
  return DeviceSignals.turnAlarm({ on })
}

export function lookAlarm(): Promise<NativeHeld> {
  return DeviceSignals.lookAlarm()
}

export function held(): Promise<NativeHeld> {
  return DeviceSignals.held()
}

export function drained(ids: Array<string>): Promise<void> {
  return DeviceSignals.drained({ ids })
}

/** The next alarm changed while the app runs and the alarm is on. */
export function onAlarm(listener: () => void): Promise<PluginListenerHandle> {
  return DeviceSignals.addListener("alarm", listener)
}
