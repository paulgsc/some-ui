import { letGoReflections } from "@/lib/reflection-voice"
import { reflections } from "@/lib/session-reflection"

/**
 * Lets these reflections go for good: on the phone with their voice notes'
 * audio, elsewhere (no voice notes) just the list. False if the device would
 * not store it.
 */
export function letGo(ids: ReadonlyArray<string>): boolean {
  return import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? letGoReflections(ids)
    : reflections.letGo(ids)
}
