import { describe, expect, it } from "vitest"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"
import { SWITCHABLE } from "@/lib/phone-permissions/model"
import {
  PHONE_PERMISSION_IDS,
  PHONE_PERMISSIONS,
} from "@/lib/phone-permissions/table"
import {
  noteWords,
  PERMISSIONS_WORDS,
  phoneWords,
  ROW_WORDS,
  waitWords,
} from "@/lib/phone-permissions/words"

/** Android's own vocabulary, which the page never shows. */
const ANDROID =
  /android\.permission|\b[A-Z]+_[A-Z_]+\b|runtime|\bprompt\b|signature|special access/

describe("Settings › Permissions' words", () => {
  const said = [
    ...strings(ROW_WORDS),
    ...strings(PERMISSIONS_WORDS),
    phoneWords("Galaxy S21"),
    ...SWITCHABLE.flatMap((id) =>
      (["opened-screen", "offer-screen", "declined", "failed"] as const).map(
        (kind) => noteWords({ kind, id })
      )
    ),
    ...SWITCHABLE.flatMap((id) =>
      (["ask", "open"] as const).map((on) => waitWords({ id, on }))
    ),
  ]

  it("are in the person's terms", () => {
    expect(said.filter((each) => MACHINERY.test(each))).toEqual([])
    expect(said.filter((each) => ANDROID.test(each))).toEqual([])
  })

  it("say what every row of the table is for", () => {
    expect(Object.keys(ROW_WORDS).sort()).toEqual(
      [...PHONE_PERMISSION_IDS].sort()
    )
    for (const id of PHONE_PERMISSION_IDS) {
      expect(PHONE_PERMISSIONS[id].kind).toBeTruthy()
      expect(ROW_WORDS[id].for.length).toBeGreaterThan(0)
    }
  })
})
