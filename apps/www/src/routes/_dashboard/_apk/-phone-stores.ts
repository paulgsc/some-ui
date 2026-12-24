/**
 * Hands Studio's store and the soundbites' to the home link as the app
 * starts, from `../_apk.tsx`, whatever screen it starts on: what home holds of
 * either then leaves this phone, their pages opened or not (LG1, #4276). A
 * page of theirs hands its own in too, the first hand-in standing
 * (`lib/handed-in`). Under `_apk/`, the only place that may load Studio's
 * package, as `./-studio-use-stores.ts` is.
 */
import { phoneSoundbiteKeeping, phoneStudioKeeping } from "@some-ui/soundbites"

import { keepSoundbites } from "@/lib/soundbite-keeping"
import { keepStudio } from "@/lib/studio-keeping"

export function keepPhoneStores(): void {
  keepStudio(phoneStudioKeeping())
  keepSoundbites(phoneSoundbiteKeeping())
}
