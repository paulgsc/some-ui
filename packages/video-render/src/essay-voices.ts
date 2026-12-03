/**
 * Who speaks in a Rust Rounds essay (`essay.ts`), and in whose voice: the
 * speakers and whose voice says the owner's answers (`Voicing`), each
 * speaker's Kokoro voice and role in the voice lanes (C840), each scene's
 * voice in order, and what the locked intro says of the voices. The
 * interview essay's speakers and voices are the same.
 */

import type { EssayScene } from "./essay-scenes"
import type { Shape } from "./format"
import type { InterviewEssayScene } from "./interview-essay"
import { chapterVoices, voicePolicyOf } from "./voices"
import type { KokoroVoice, VoiceRole } from "./voices"

/** Who is speaking, and so whose bubble is lit: the opening's questions are the asker's. */
export type Speaker = "tutor" | "you" | "asker"

/**
 * Whose voice says the owner's answers: their own takes, in an essay home
 * renders; or, in the template's sample (its storyboard, its preview, the
 * stage with no essay named), a second synthetic voice, since no owner said
 * the sample's answers (C76). The locked intro says which.
 */
export type Voicing = "owner" | "sample"

/**
 * Each speaker's Kokoro voice in a version before the voice lanes, the
 * essay's `fixed` case of the voice policy (C840): one for the whole essay,
 * as the call's `CALL_VOICES`; `you` only in the sample (`Voicing`). The
 * asker's is neither the tutor's nor the sample's, so a listener hears the
 * opening's questions come from someone else (owner, 2026-11-19).
 */
export const ESSAY_VOICES: Readonly<Record<Speaker, KokoroVoice>> = {
  tutor: "am_michael",
  you: "bm_george",
  asker: "af_heart",
}

/**
 * The role each speaker plays in the voice lanes (C840): the tutor teaches,
 * the opening's asker asks, and `you`, said by Kokoro only in the sample,
 * answers. The interview essay's speakers are the same.
 */
export const ESSAY_VOICE_ROLES: Readonly<Record<Speaker, VoiceRole>> = {
  tutor: "tutor",
  you: "answerer",
  asker: "asker",
}

/**
 * Each scene's Kokoro voice, in order, for an essay drawn in `shape`, the
 * Rust essay's or the interview essay's: its speaker's under the shape's
 * voice policy, a chapter slide opening each new chapter. The owner's own
 * takes play in place of `you`'s voice outside the sample.
 */
export const essaySceneVoices = (
  shape: Shape | undefined,
  scenes: ReadonlyArray<
    Pick<EssayScene | InterviewEssayScene, "section" | "speaker">
  >
): Array<KokoroVoice> =>
  chapterVoices(
    voicePolicyOf(shape?.voices, ESSAY_VOICES, ESSAY_VOICE_ROLES),
    scenes.map((scene) => ({
      speaker: scene.speaker,
      opens: scene.section === "chapter",
    }))
  )

/**
 * The intro's "Voices" row in a version with the voice lanes (C840), the
 * Rust essay's or the interview essay's: the tutor's voice changes with each
 * chapter, so a listener is told every voice but the answers' is Kokoro's.
 */
export function lanedVoicesRow(sample: boolean, opened: boolean): string {
  const asker = opened
    ? ", and so is the one asking the opening's questions, in voices of its own"
    : ""
  return `The tutor is Kokoro, a synthetic speaker, in a voice that changes with each chapter${asker}. ${
    sample
      ? "In a sample, one more synthetic voice reads the made-up answers, the same throughout"
      : "The answers are the owner's own voice, from their takes"
  }`
}

/** What the locked intro says of the voices in a version with the voice lanes (C840). */
export function lanedVoicesSaid(sample: boolean, opened: boolean): string {
  const asker = opened ? ", the one asking the opening's questions too" : ""
  return sample
    ? `This is a sample: every voice is synthetic${asker}. The tutor's changes with each chapter, and one voice reads made-up answers throughout.`
    : `Every voice but the answers is synthetic${asker}, and the tutor's changes with each chapter; the answers are the owner's own.`
}

/**
 * The intro's "Voices" row before the voice lanes: who says what, for the
 * sample (every voice synthetic) or an essay home renders, with the
 * opening's asker when it opens on the conversation (#3269).
 */
export function essayVoices(sample: boolean, opened: boolean): string {
  if (!opened)
    return sample
      ? "Both are Kokoro, a synthetic speaker. In a sample, a second synthetic voice reads the answers"
      : "The tutor is Kokoro, a synthetic speaker. The other voice is the owner's own, from their takes"
  return `The tutor is Kokoro, a synthetic speaker, and so is the one asking the opening's questions, in a voice of its own. ${
    sample
      ? "In a sample, a third synthetic voice reads the answers"
      : "The answers are the owner's own voice, from their takes"
  }`
}
