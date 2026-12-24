/**
 * How each of the cast is while one line of a conversation essay is said:
 * who speaks, what each feels, and how Mochi is drawn while the owner's own
 * take plays, never for a copy of their voice (C2958): in the water with the
 * tank, or behind its genre's cover where there is one (#3659).
 *
 * Promise HCV1 (`__tests__/cast-lines.test.ts`): Mochi stands behind a cover
 * exactly while the owner's own take plays in a genre that has one
 * (`GENRE_COVERS`: only sports, C1675). A copy of the owner's voice is seen
 * saying its words.
 */

import type { Genre } from "@some-ui/styles/brand/genres"
import type { EmotionOf, HostCharacter } from "@some-ui/styles/brand/host"
import {
  coverOf,
  type Cover,
  type RoleOf,
} from "@some-ui/styles/brand/host-role"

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

/**
 * Whether the words of a line in each voice are drawn (C2965): Tin Bird's are
 * not, since it is clear without them; its key phrase is a card instead.
 */
export const CAPTIONED = {
  owner: true,
  copy: true,
  agent: false,
  other: true,
} as const satisfies Readonly<Record<CastVoice, boolean>>

/** One of the cast while a line is said, but its framing and its words. */
type During<C extends HostCharacter> = {
  readonly character: C
  readonly speaking: boolean
  readonly emotion: EmotionOf<C>
  readonly cover?: Cover
  readonly role?: RoleOf<C>
}

/** The cast while a line in `voice` is said, in a video of `genre`. */
export function castDuring(
  voice: CastVoice,
  asking: boolean,
  genre: Genre
): readonly [During<"mochi">, During<"tin-owlet">] {
  const by = SAID_BY[voice]
  const cover = coverOf(genre)
  const own = cover === null ? { role: "diver" as const } : { cover }
  return [
    {
      character: "mochi",
      speaking: by === "mochi",
      emotion: asking ? "question" : by === "mochi" ? "neutral" : "curious",
      ...(voice === "owner" ? own : {}),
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
