/**
 * The app's own `CarLink` plugin (`apps/mobile`'s `CarLinkPlugin.java`).
 * Only ever imported dynamically, by `./index`, in the device build.
 *
 * Never resolve `CarLink` itself from a promise: a Capacitor plugin proxy
 * answers every property, `then` included. Call through these functions,
 * which hand back the plugin's own promises unawaited, so every wait is in
 * `./index`'s `callForeign`.
 */
import type { PluginListenerHandle } from "@capacitor/core"
import { registerPlugin } from "@capacitor/core"

/** A paired device: its Bluetooth address, and the name the phone shows. */
export type NativeDevice = { id: string; name: string }

/** A stretch the chosen device was connected, in epoch ms; `unknown` when its end went unheard (`until` then when the phone found it so). */
export type NativeStretch = { from: number; until: number; unknown: boolean }

type CarLinkPlugin = {
  /** Asks for Bluetooth's "nearby devices" permission first, when it isn't granted. */
  paired: () => Promise<{ devices: Array<NativeDevice> }>
  chosen: () => Promise<{ device: NativeDevice | null }>
  /** Chooses `device`, or with none, stops: the queue and what it knew go. */
  choose: (options: { device?: NativeDevice }) => Promise<void>
  /** The stretches ended since the last drain, and since when the one under way is open. */
  read: () => Promise<{
    ended: Array<NativeStretch>
    open: number | null
    /** When to read again: the phone couldn't vouch for what is open yet. */
    lookAgainMs?: number | null
  }>
  /** Drops the ended stretches ending at or before `through`. */
  drained: (options: { through: number }) => Promise<void>
  addListener: (
    event: "edge",
    listener: () => void
  ) => Promise<PluginListenerHandle>
}

const CarLink = registerPlugin<CarLinkPlugin>("CarLink")

export function paired(): Promise<{ devices: Array<NativeDevice> }> {
  return CarLink.paired()
}

export function chosen(): Promise<{ device: NativeDevice | null }> {
  return CarLink.chosen()
}

export function choose(device: NativeDevice | null): Promise<void> {
  return CarLink.choose(device === null ? {} : { device })
}

export function read(): Promise<{
  ended: Array<NativeStretch>
  open: number | null
  lookAgainMs?: number | null
}> {
  return CarLink.read()
}

export function drained(through: number): Promise<void> {
  return CarLink.drained({ through })
}

/** A stretch opened or ended while the app is running. */
export function onEdge(listener: () => void): Promise<PluginListenerHandle> {
  return CarLink.addListener("edge", listener)
}
