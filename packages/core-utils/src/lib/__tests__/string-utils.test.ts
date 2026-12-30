import {
  canonicalJson,
  encodeText,
  fingerprintOf,
  listed,
  mentionsWord,
  ordinal,
} from "@core-utils/lib/string-utils"
import { describe, expect, it } from "vitest"

describe("listed", () => {
  it.each([
    [[], ""],
    [["a"], "a"],
    [["a", "b"], "a and b"],
    [["a", "b", "c"], "a, b and c"],
  ])("lists %j as %j", (items, said) => {
    expect(listed(items)).toBe(said)
  })
})

describe("ordinal", () => {
  it("places a number as it is read", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(
      [
        "1st",
        "2nd",
        "3rd",
        "4th",
        "11th",
        "12th",
        "13th",
        "21st",
        "22nd",
        "23rd",
        "101st",
        "111th",
      ]
    )
  })
})

describe("mentionsWord", () => {
  it.each([
    ["the answer is three", "Three", true],
    ["13 nodes", "3", false],
    ["another option", "A", false],
    ["option A. holds", "A.", true],
    ["fsync before the OK", "fsync", true],
    ["a quorum-based read", "quorum", true],
    ["quorums", "quorum", false],
  ])("%j mentions %j: %s", (text, term, expected) => {
    expect(mentionsWord(text, term)).toBe(expected)
  })
})

describe("canonicalJson", () => {
  it("spells one value one way, whatever its key order", () => {
    expect(canonicalJson({ b: [1, { d: 2, c: "x" }], a: null })).toBe(
      canonicalJson({ a: null, b: [1, { c: "x", d: 2 }] })
    )
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}')
  })

  it("leaves undefined members out", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe(canonicalJson({ a: 1 }))
  })
})

describe("fingerprintOf", () => {
  it("is one for what says the same, and another for anything else", () => {
    const of = fingerprintOf({ a: 1, b: ["x"] })
    expect(fingerprintOf({ b: ["x"], a: 1 })).toBe(of)
    expect(fingerprintOf({ a: 1, b: ["y"] })).not.toBe(of)
    expect(of).toMatch(/^17:\d+$/)
  })
})

describe("encodeText (ML1)", () => {
  const [high, low] = ["\uD83D", "\uDE42"]
  const HALF = "%EF%BF%BD"

  it.each([
    ["whole", `a ${high}${low}`, "a%20%F0%9F%99%82"],
    ["cut at the end", `a${high}`, `a${HALF}`],
    ["cut at the start", `${low}a`, `${HALF}a`],
    ["cut in the middle", `a${high}b${low}c`, `a${HALF}b${HALF}c`],
    ["the wrong way round", `${low}${high}`, `${HALF}${HALF}`],
    ["half beside a whole one", `${high}${high}${low}`, `${HALF}%F0%9F%99%82`],
  ])("makes a link of a character %s", (_, text, link) => {
    expect(encodeText(text)).toBe(link)
  })
})
