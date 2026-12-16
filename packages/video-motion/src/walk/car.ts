/**
 * The car's Bluetooth, played to the page (C2427): a stand-in for the phone's
 * `CarLink` plugin (`apps/mobile`'s CarLinkPlugin.java), for an emulator that
 * has no Bluetooth and no paired car. It answers under the page's own
 * `lib/car-link/native.ts`, at Capacitor's bridge (`nativePromise` and
 * `nativeCallback`, read at each call by `registerPlugin`), and only for the
 * `CarLink` plugin: every other plugin's call goes on to the phone. So the
 * app's own `native.ts`, `lib/car-link` and Clock's car sensing run as they
 * do on the phone; only what the phone would say is made up.
 *
 * What it says is the walk's stretches, by the device's wall clock: in the
 * car from each `from` to its `until`, and nothing more. In the car, never
 * driving or parked: that is all the link can say. Each call it answers is
 * logged to page storage under `CAR_MOCKED_KEY`, so a step that reads it
 * shows the car was mocked (`evidence.json`).
 *
 * WALK15: it sends the plugin's "edge" to every listener whenever a stretch
 * opens or ends by that clock, as the phone's receiver does while the app
 * runs. Clock reads the car on that edge, at its start, and when the page
 * comes to the front; on the APK the last never comes (#4017), so without
 * the edge a walk's car was read once, at its start, and never sensed
 * (run 49739774143). It looks each `EDGE_LOOK_MS`, so a clock moved while
 * the app was away is heard as soon as the page's timers run again.
 */

/** A stretch the car's Bluetooth was connected, as ISO instants. */
export type CarStretch = { readonly from: string; readonly until: string }

/** Where the stand-in logs each call it answered, in the page's storage. */
export const CAR_MOCKED_KEY = "walk:car-mocked"

/** How many of its calls the log keeps, the newest last. */
const LOG_MAX = 40

/** How often it looks whether a stretch opened or ended, in ms. */
export const EDGE_LOOK_MS = 1000

/** The script that stands in for the car link, run before the page's own scripts. */
export function carScript(stretches: ReadonlyArray<CarStretch>): string {
  return `(() => {
  const stretches = ${JSON.stringify(stretches)}.map((s) => ({ from: Date.parse(s.from), until: Date.parse(s.until) }))
  const device = { id: "00:00:00:00:CA:12", name: "Car (walk stand-in)" }
  let drainedThrough = -Infinity
  const edges = new Map()
  let listened = 0
  const log = (method) => {
    try {
      const kept = JSON.parse(window.localStorage.getItem(${JSON.stringify(CAR_MOCKED_KEY)}) || "[]")
      kept.push({ at: new Date().toISOString(), method })
      window.localStorage.setItem(${JSON.stringify(CAR_MOCKED_KEY)}, JSON.stringify(kept.slice(-${String(LOG_MAX)})))
    } catch (e) {}
  }
  const answer = (method, options) => {
    const now = Date.now()
    if (method === "paired") return { devices: [device] }
    if (method === "chosen") return { device }
    if (method === "read") {
      const open = stretches.find((s) => s.from <= now && now < s.until)
      return {
        ended: stretches
          .filter((s) => s.until <= now && s.until > drainedThrough)
          .map((s) => ({ from: s.from, until: s.until, unknown: false })),
        open: open === undefined ? null : open.from,
        lookAgainMs: null,
      }
    }
    if (method === "drained") {
      drainedThrough = Math.max(drainedThrough, options.through)
      return undefined
    }
    return undefined
  }
  // Where each stretch stands by the wall clock: ahead, open or ended.
  const phase = () => {
    const now = Date.now()
    return stretches.map((s) => (now < s.from ? "a" : now < s.until ? "o" : "e")).join("")
  }
  let seen = phase()
  // Lifetime: the page's; the walk's page ends with its walk.
  setInterval(() => {
    const at = phase()
    if (at === seen) return
    seen = at
    if (edges.size === 0) return
    log("edge")
    edges.forEach((cb) => {
      try { cb({}) } catch (e) {}
    })
  }, ${String(EDGE_LOOK_MS)})
  const hook = (cap) => {
    if (!cap || cap.__walkCar) return cap
    Object.defineProperty(cap, "__walkCar", { value: true })
    let promise = cap.nativePromise
    let callback = cap.nativeCallback
    Object.defineProperty(cap, "nativePromise", {
      configurable: true,
      enumerable: true,
      get: () => (plugin, method, options) => {
        if (plugin !== "CarLink") return promise(plugin, method, options)
        log(method)
        return Promise.resolve().then(() => answer(method, options || {}))
      },
      set: (fn) => { promise = fn },
    })
    Object.defineProperty(cap, "nativeCallback", {
      configurable: true,
      enumerable: true,
      get: () => (plugin, method, options, cb) => {
        if (plugin !== "CarLink") return callback(plugin, method, options, cb)
        log(method)
        if (method === "addListener" && options && options.eventName === "edge") {
          listened += 1
          const id = "walk-car-edge-" + String(listened)
          edges.set(id, cb)
          return id
        }
        // Capacitor sends removeListener this way too (RETURN_NONE on Android).
        if (method === "removeListener" && options) edges.delete(options.callbackId)
        return "walk-car-" + method
      },
      set: (fn) => { callback = fn },
    })
    return cap
  }
  if (window.Capacitor) hook(window.Capacitor)
  else {
    let held
    Object.defineProperty(window, "Capacitor", {
      configurable: true,
      enumerable: true,
      get: () => held,
      set: (cap) => { held = hook(cap) },
    })
  }
})()`
}
