/**
 * The line a take of a Studio video's scene answers, `<video>:<scene>:<take>`:
 * its `ref` on home. Studio writes it as the take goes home
 * (`@some-ui/soundbites`' `project/home`); Takes, www's `lib/take-about` and
 * Needs your attention read which scene it was for, from this one copy
 * (#3402), as a spoken card's (`./spoken-line`). Three parts on `:`, as an
 * idea's answer is too (`idea:<idea>:<question>`), which is no scene's. Pure.
 */

/** The line take `take` of scene `scene` of `video` answers. */
export const sceneLineOf = (
  video: string,
  scene: string,
  take: string
): string => `${video}:${scene}:${take}`

/** The video and scene a take's line names; null for any other line. */
export function sceneOfLine(
  line: string
): { readonly video: string; readonly scene: string } | null {
  const [video = "", scene = "", take = "", ...rest] = line.split(":")
  return video === "" ||
    video === "idea" ||
    scene === "" ||
    take === "" ||
    rest.length > 0
    ? null
    : { video, scene }
}
