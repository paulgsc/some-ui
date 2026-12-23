/** @vitest-environment node */
import { sceneLineOf, sceneOfLine } from "@video-render/scene-line"
import { describe, expect, it } from "vitest"

describe("a scene's take line (#3402)", () => {
  it("names the video and the scene, and reads back", () => {
    const line = sceneLineOf("week-8-20261030T090000", "path", "t-1")
    expect(line).toBe("week-8-20261030T090000:path:t-1")
    expect(sceneOfLine(line)).toEqual({
      video: "week-8-20261030T090000",
      scene: "path",
    })
  })

  it.each([
    "idea:idea-1:story",
    "ask:some-ui-3402",
    "spoken:scabc12.2",
    "take:abc",
    "library",
    "",
    ":path:t1",
    "ep04::t1",
    "ep04:path:",
    "ep04:path:t1:x",
  ])("reads no scene from %j", (line) => {
    expect(sceneOfLine(line)).toBeNull()
  })
})
