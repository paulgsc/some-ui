import type { Intent } from "@some-ui/intent-kit"
import { matchIntent } from "@some-ui/intent-kit"

/** Whether `state` is under way: its `working` arm, and no other. */
export function isIntentWorking<T>(state: Intent<T>): boolean {
  return matchIntent(state, {
    idle: () => false,
    working: () => true,
    succeeded: () => false,
    failed: () => false,
  })
}
