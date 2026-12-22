import type { JSX } from "react"
import { TanStackDevtools } from "@tanstack/react-devtools"
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools"

/** TanStack's devtools, which `routes/__root.tsx` loads on a dev server only. */
const Devtools = (): JSX.Element => (
  <TanStackDevtools
    config={{
      // Not a bottom corner: on a phone that is the tab bar, and the
      // trigger swallowed its first tab's taps. Pinned, since the
      // default floating trigger ignores `position`.
      position: "top-right",
      triggerMode: "fixed",
    }}
    plugins={[
      {
        name: "Tanstack Router",
        render: <TanStackRouterDevtoolsPanel />,
      },
    ]}
  />
)

export default Devtools
