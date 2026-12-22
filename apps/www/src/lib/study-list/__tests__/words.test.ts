/**
 * @vitest-environment node
 *
 * Everything the study list says is in the person's terms (CLAUDE.md, "State
 * in the person's terms"): none of it names the machinery behind it.
 */
import { describe, expect, it } from "vitest"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"
import { STATUS_LABEL, STUDY_LIST } from "@/lib/study-list/words"

describe("the study list's words", () => {
  it("name no machinery", () => {
    const all = [
      ...strings(STUDY_LIST),
      ...strings(STATUS_LABEL),
      STUDY_LIST.moreFor("Evening reading"),
      STUDY_LIST.duplicating("Evening reading"),
      STUDY_LIST.plain.question("Evening reading"),
    ]
    for (const words of all) expect(words).not.toMatch(MACHINERY)
  })
})
