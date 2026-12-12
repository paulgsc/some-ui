/**
 * `src/adapter/legibility-audit.ts` as a browser-runnable IIFE, for
 * real-Chromium specs that need the module independent of the full pipeline
 * (whose per-surface theming can repair a carrier before the audit runs).
 */

import { compileAdapterModuleForBrowser } from "./inline-module"

export const LEGIBILITY_AUDIT_GLOBAL = "LegibilityAuditModule" as const

let cached: Promise<string> | undefined

export function legibilityAuditScript(): Promise<string> {
  cached ??= compileAdapterModuleForBrowser(
    "legibility-audit.ts",
    LEGIBILITY_AUDIT_GLOBAL
  )
  return cached
}
