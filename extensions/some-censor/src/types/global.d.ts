import type { BoyoDebugSnapshotWire } from "@censor/types/debug"

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions
  interface Window {
    __BOYO_DEBUG__?: BoyoDebugSnapshotWire
  }
}

export {}
