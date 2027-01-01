/**
 * Settings' bar of pages (MY-DATA MD1, `src/components/mobile-shell`), as the
 * shell gives it on the phone, for `../settings-bar-fit.spec.ts`: along the
 * bottom when the phone is upright, a rail on its side. It is mounted under a
 * router of its own (a root and nothing else), since its tabs are route
 * links; a tab's page is not this sweep's, so only the page it opens on is
 * routed, which Speak reads (#4724).
 */

import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { createRootRoute, createRoute } from "@tanstack/react-router"

import { MobileNav } from "@/components/mobile-shell"

/** The page the bar is opened on: My data, the tab MD1 adds. */
const AT = "/settings/data"

const Bar = (): JSX.Element => <MobileNav pathname={AT} />

export const SettingsBar = (): JSX.Element => (
  <MemoryRouted
    initialTree={() => {
      const root = createRootRoute({ component: Bar })
      return root.addChildren([
        createRoute({ getParentRoute: () => root, path: AT }),
      ])
    }}
    initialPath={AT}
  />
)
