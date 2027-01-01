import { SOUNDBITE_TAKE_MAX_BYTES } from "@some-ui/soundbites/contract"

import { REFLECTION_LIMIT } from "@/lib/session-reflection/policy"

/**
 * The most audio voice reflections may hold: k notes, each at most a minute
 * at the soundbites' bitrate, a cap of their own: one
 * counts toward k and nothing else.
 */
export const REFLECTION_AUDIO_MAX_BYTES =
  REFLECTION_LIMIT * SOUNDBITE_TAKE_MAX_BYTES
