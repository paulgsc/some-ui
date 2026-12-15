/** What fills this phone says itself without the machinery behind it. */
import { describe, expect, it } from "vitest"

import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import { PHONE_ROOM } from "@/lib/phone-room/words"

describe("PHONE_ROOM", () => {
  it("names no machinery", () => {
    const lines = [
      PHONE_ROOM.title,
      PHONE_ROOM.lead("25 MB"),
      PHONE_ROOM.using("23.5 MB", "25 MB"),
      PHONE_ROOM.adds,
      PHONE_ROOM.reading,
      PHONE_ROOM.unread,
      PHONE_ROOM.database.name,
      PHONE_ROOM.database.line,
      PHONE_ROOM.database.open,
      PHONE_ROOM.homeToo(3, "1 MB"),
      PHONE_ROOM.onlyHere(4, "2 MB"),
      PHONE_ROOM.open,
      PHONE_ROOM.letGo,
      PHONE_ROOM.lettingGo,
      PHONE_ROOM.keeps,
      PHONE_ROOM.other.name,
      PHONE_ROOM.other.line,
      PHONE_ROOM.row,
      PHONE_ROOM.rowLine,
    ]
    expect(lines.filter((line) => MACHINERY.test(line))).toEqual([])
  })
})
