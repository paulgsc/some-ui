/**
 * The emulator's permission test (CBT1's host dimension, #3970) waits for
 * the screens' own words: apps/mobile's PermissionAskTest.java keeps a copy
 * of each. This holds every copy to the words tables, so rewording a screen
 * fails here, before a merge, rather than on the next APK's emulator run.
 */
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { CAR_LINK_WORDS as W } from "@/lib/car-link/words"
import {
  noteWords,
  PERMISSIONS_WORDS,
  ROW_WORDS,
  waitWords,
} from "@/lib/phone-permissions/words"

const JAVA = fileURLToPath(
  new URL(
    "../../../../../mobile/android/app/src/androidTest/java/dev/paulgsc/someui/PermissionAskTest.java",
    import.meta.url
  )
)

const source = readFileSync(JAVA, "utf8")

/** The string constant `name` in the Java test. */
function constant(name: string): string {
  const found = new RegExp(`static final String ${name} = "([^"]*)";`).exec(
    source
  )
  if (found?.[1] === undefined) throw new Error(`no ${name} in ${JAVA}`)
  return found[1]
}

/** The strings of the Java array `name`. */
function strings(name: string): Array<string> {
  const found = new RegExp(
    `static final String\\[\\] ${name} = \\{([^}]*)\\}`
  ).exec(source)
  if (found?.[1] === undefined) throw new Error(`no ${name} in ${JAVA}`)
  return [...found[1].matchAll(/"([^"]*)"/g)].map((m) => String(m[1]))
}

describe("the emulator's permission test", () => {
  it("waits for the words the screens say", () => {
    expect(constant("ASKING")).toBe(waitWords({ id: "nearby", on: "ask" }))
    expect(constant("DECLINED")).toBe(
      noteWords({ kind: "declined", id: "nearby" })
    )
    expect(constant("TURN_ON")).toBe(PERMISSIONS_WORDS.turnOn)
    expect(constant("CHOOSE")).toBe(W.choose)
    expect(constant("CAR_TITLE")).toBe(W.title)
    expect(ROW_WORDS.nearby.name).toBe("Nearby devices")
  })

  it("ends the car's choice on what the phone's Bluetooth holds", () => {
    const ends = strings("CAR_ENDS")
    expect(ends).toHaveLength(3)
    expect(W.noPaired.startsWith(ends[0] ?? "-")).toBe(true)
    expect(ends.slice(1)).toEqual([W.bluetoothOff, W.noBluetooth])
  })
})
