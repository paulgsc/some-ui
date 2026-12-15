/** What fills this phone says itself without the machinery behind it. */
import { describe, expect, it } from "vitest"

import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import { LEAVES, PHONE_ROOM, UNCOUNTED } from "@/lib/phone-room/words"

/** Every line the table can say, a function's said at sample values. */
function lines(value: unknown): Array<string> {
  if (typeof value === "string") return [value]
  if (typeof value === "function") {
    const said: unknown = Reflect.apply(value, undefined, [3, "1 MB"])
    return lines(said)
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(lines)
  }
  return []
}

describe("PHONE_ROOM", () => {
  it("names no machinery, in any line it can say", () => {
    const said = lines([PHONE_ROOM, LEAVES, UNCOUNTED])
    expect(said.length).toBeGreaterThan(15)
    expect(said.filter((line) => MACHINERY.test(line))).toEqual([])
  })
})
