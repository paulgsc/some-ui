/** An ask's stamp (C2561): the routine it is for, then the moment, compact and to the millisecond. */
import { askStamp } from "@core-utils/lib/ask-stamp"
import { describe, expect, it } from "vitest"

describe("an ask's stamp", () => {
  it("names the routine and the moment, in UTC, to the millisecond", () => {
    const at = new Date("2026-10-31T07:15:03.120Z")
    expect(askStamp("drama", at)).toBe("drama-20261031T071503120Z")
    expect(askStamp("rust", at)).toBe("rust-20261031T071503120Z")
  })
})
