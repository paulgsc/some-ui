import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { AssurancePage } from "@/lib/web-surface"

/**
 * The promises the toolkit makes, and the evidence for each. The page and
 * its ledger come through the web surface's door, so the Android app, which
 * links to neither, carries only this route.
 */
const Assurance = (): JSX.Element => <AssurancePage />

export const Route = createFileRoute("/assurance")({
  component: Assurance,
})
