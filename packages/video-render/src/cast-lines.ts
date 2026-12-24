/**
 * How each of the cast is while one line of a conversation essay is said:
 * who speaks, what each feels, and what the owner's own take is said from
 * behind (#3659).
 *
 * Promise HCV1 (`__tests__/cast-lines.test.ts`): Mochi stands behind a cover
 * exactly while the owner's own take plays in a genre that has one
 * (`GENRE_COVERS`: only sports, C1675). A copy of the owner's voice is seen
 * saying its words.
 */

import type { Genre } from "@some-ui/styles/brand/genres"
import type { EmotionOf, HostCharacter } from "@some-ui/styles/brand/host"
import { coverOf, type Cover } from "@some-ui/styles/brand/host-role"

/**
 * Whose voice a line is in: the owner's own take, a copy of their voice, Tin
 * Bird's, or one neither of the cast says (the agent's sparrow).
 */
export const CAST_VOICES = ["owner", "copy", "agent", "other"] as const
export type CastVoice = (typeof CAST_VOICES)[number]

/** Who in the cast says a line in each voice, or null for neither. */
export const SAID_BY = {
  owner: "mochi",
  copy: "mochi",
  agent: "tin-owlet",
  other: null,
} as const satisfies Readonly<Record<CastVoice, HostCharacter | null>>

/** One of the cast while a line is said, but its framing and its words. */
type During<C extends HostCharacter> = {
  readonly character: C
  readonly speaking: boolean
  readonly emotion: EmotionOf<C>
  readonly cover?: Cover
}

/** The cast while a line in `voice` is said, in a video of `genre`. */
export function castDuring(
  voice: CastVoice,
  asking: boolean,
  genre: Genre
): readonly [During<"mochi">, During<"tin-owlet">] {
  const by = SAID_BY[voice]
  const cover = voice === "owner" ? coverOf(genre) : null
  return [
    {
      character: "mochi",
      speaking: by === "mochi",
      emotion: asking ? "question" : by === "mochi" ? "neutral" : "curious",
      ...(cover === null ? {} : { cover }),
    },
    {
      character: "tin-owlet",
      speaking: by === "tin-owlet",
      emotion:
        by === "mochi" || (by === "tin-owlet" && asking)
          ? "curious"
          : by === null
            ? "taciturn"
            : "neutral",
    },
  ]
}
