import type { JSX, ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { onAccountChange } from "@/lib/auth"
import { isFileHostTimeout } from "@/lib/file-host-config/client"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { followWrites } from "@/lib/pull-refresh/written"

/**
 * Whether what this client reads and writes is on the device: the Android app.
 *
 * OFW1 (promise, #4486): offline, the phone still keeps and reads its own.
 * - Claim: in the Android app every write made through this client, and every
 *   read that doesn't say it needs a network, runs at once whether or not the
 *   phone has one. TanStack holds a call until the network is back unless told
 *   otherwise (`networkMode`), in memory alone: a session finished offline was
 *   lost if the app closed first. Writes are made once each, in the order
 *   asked, and none again as the network comes back.
 * - Family: which write (every mutation of `lib/tenant`, and a copy to study
 *   again of a session the phone has whole, its own or home's), and which read
 *   × the network lost while the app is open, or gone all along × the app
 *   closed before it is back × one write or several at once × the network
 *   coming back.
 * - Proof: `__tests__/offline.test.tsx`: each write over the phone's own
 *   store, several at once and the network back after, and a session finished
 *   in the player with the app closed after;
 *   `__tests__/tanstack-query.test.ts`: each file with a read named as the
 *   phone's own, or saying its `networkMode` itself, and each file with a
 *   write counted.
 * - Tolerance: a copy of an older session needs home, which alone has it whole
 *   (C2940): offline it fails, says so and makes nothing, nor once the network
 *   is back. Where this phone's own link is busy it is tried for up to ten
 *   seconds first (`lib/home-link/while-busy`), and made once if home answers
 *   in them. A read of home or of the web waits for the network, as it did,
 *   and is made then: offline it can only fail. An older session's page alone
 *   asks at once, says home didn't give it, and asks again as the network
 *   returns. The web builds are left as they were, since their writes are
 *   requests to a server, which would fail where they now wait.
 */
const ON_DEVICE = import.meta.env.VITE_DEVICE_BACKEND === "true"
const networkMode = ON_DEVICE ? "always" : "online"

const createQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: {
        networkMode,
        staleTime: 15 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        // A timeout gets no further attempts (retrying multiplies the
        // `file-host-config/client.ts` deadline); other failures get 3.
        retry: (failureCount, error) =>
          failureCount < 3 && !isFileHostTimeout(error),
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
      mutations: {
        networkMode,
        retry: false,
      },
    },
  })

/**
 * The singleton client, exported because the router carries it in context:
 * route loaders prefetch into this exact cache.
 */
export const queryClient = createQueryClient()

// Per-person reads share keys across accounts and stay fresh for 15 minutes,
// so a session ending clears the cache. Signing in is a full page load
// (`enterAccount`), so no in-flight mutation writes back after this clear.
onAccountChange(() => queryClient.clear())

// Behind the device build's flag, inline so the web builds fold it away
// (check:bundle-paths): only the phone writes to home beside its own reads.
if (import.meta.env.VITE_DEVICE_BACKEND === "true") {
  // Never undone: the cache is the app's one, for as long as the page lives.
  followWrites(queryClient.getQueryCache(), screenRefreshers)
}

export const QueryProvider = ({
  children,
}: {
  children: ReactNode
}): JSX.Element => {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
