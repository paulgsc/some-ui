import { allEnded } from "@video-render/testing"
import { describe, expect, it } from "vitest"

describe("allEnded", () => {
  const after = (ms: number, end: () => string): Promise<string> =>
    new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          resolve(end())
        } catch (error) {
          reject(error)
        }
      }, ms)
    })
  const refuse = (why: string) => (): string => {
    throw new Error(why)
  }

  it("gives what each run gave, in order", async () => {
    expect(await allEnded([after(5, () => "a"), after(0, () => "b")])).toEqual([
      "a",
      "b",
    ])
  })

  it("fails only once every run has ended, naming each that failed", async () => {
    const ended: Array<string> = []
    const slow = after(20, () => {
      ended.push("slow")
      return "slow"
    })
    await expect(
      allEnded([after(0, refuse("one")), slow, after(5, refuse("two"))])
    ).rejects.toThrow("Error: one\nError: two")
    expect(ended).toEqual(["slow"])
  })
})
