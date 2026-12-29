/**
 * What the phone's routes hand to the home link of Studio (STUDIO ST9, ST12).
 * `@some-ui/soundbites` is the phone's alone, so only its `_apk` routes
 * import it (packages/some-vite-config/AUDIENCES.md): its store, log and rules
 * are handed in here (`keepStudio`, with soundbites' `phoneStudioKeeping`) as
 * the app starts, whatever screen it starts on (`_apk/-phone-stores.ts`), or by
 * a page of theirs, and the voice and send lanes (`lib/home-link`) read
 * them, naming soundbites' types alone. This module calls nothing of the
 * link and sends nothing: it only holds what was handed in, the first
 * hand-in standing. Until then the lanes carry nothing of Studio's, and its
 * record waits on the phone for the next send after.
 */
import type { StudioKeeping } from "@some-ui/soundbites"

import { handedIn } from "@/lib/handed-in"

const studio = handedIn<StudioKeeping>()

/** Hands Studio's pieces in; the lanes then carry its record. */
export const keepStudio = studio.keep

/** Studio's pieces, once handed in; null until then. */
export const studioKeeping = studio.kept

/** Calls `listener` once Studio's pieces are handed in. */
export const onStudioKept = studio.onKept
