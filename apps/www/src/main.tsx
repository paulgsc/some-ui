// First: in the viewer build, the page's storage becomes an in-memory copy
// before any module reads it (lib/demo/viewer-storage). The release build
// keeps it only because build.treeshake.ts lists it (VS1, #3121).
import "@/lib/demo/viewer-storage"

import { StrictMode } from "react"
import { AppProviders } from "@/providers"
import { queryClient } from "@/providers/tanstack-query"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import ReactDOM from "react-dom/client"

import { sweepDayTakes } from "@/lib/day-takes"
import { seedDemo } from "@/lib/demo"
import { bootDeviceBackend } from "@/lib/device-backend/boot"
import { driveFiling } from "@/lib/drive-filing"
import { sweepVideoNoteTakes } from "@/lib/episode-feedback/video-notes/takes"
import { sweepHunchTakes } from "@/lib/hunch-takes"
import { sweepIdeaTakes } from "@/lib/idea-takes"
import { sweepInterviewTakes } from "@/lib/interview-week"
import { listenForNoticeTaps } from "@/lib/jobs/notice-native"
import { sweepLeetypeTakes } from "@/lib/leetype-takes"
import { sweepLensTakes } from "@/lib/lens-takes"
import { sweepLibraryTakes } from "@/lib/library-takes"
import { PAGE_SCROLL } from "@/lib/page-scroll"
import { installPracticeEntry, markWingIcon } from "@/lib/practice-entry"
import { sweepQuickfireTakes } from "@/lib/quickfire"
import { reflectionsLeaving } from "@/lib/reflection-voice"
import { sweepRustRoundsNotes } from "@/lib/rust-rounds"
import { followReadings } from "@/lib/rust-rounds/readings"
import { sweepSceneVoice } from "@/lib/scene-voice"
import { installShareSidecar } from "@/lib/share-files"
import { sweepSpoken } from "@/lib/speak"
import { openTappedReminders } from "@/lib/study-nudge/taps"
import { listenForWingEntry } from "@/lib/wings/entry"
import { ErrorState, NotFound, RoutePending } from "@/components/housekeeping"

import { routeTree } from "./routeTree.gen"

import "./index.css"

import reportWebVitals from "./reportWebVitals.ts"

// Authored component CSS (plain keyframes/selectors) lives beside each
// package's components, and the Tailwind pass (index.css) does not carry it,
// so pull it from package source. Root `<pkg>/src/index.css` entries only
// `@import` the shared layer index.css has. The ui-fit panel page
// (tests/ui-fit/panel-page/main.tsx) repeats these globs: keep the two in step.
import.meta.glob(
  [
    "../../../packages/ui/**/src/**/*.css",
    "!../../../packages/ui/**/src/index.css",
  ],
  { eager: true }
)

// The device build answers `file_host` in-process; that has to be in place
// before the app renders and anything issues a request. A no-op elsewhere.
bootDeviceBackend()

// Voice reflections, scene notes, grammar-lens takes, the shop's spoken
// hunches, Quickfire's reasons, days said for Clock, notes said on a screen, LeetType takes, Rust
// Rounds' notes, the interview week's takes, Studio's idea takes and takes
// with no scene, the notes on a video file, and their audio, each without
// the other.
if (import.meta.env.VITE_DEVICE_BACKEND === "true") {
  void reflectionsLeaving.sweep()
  sweepLensTakes()
  sweepHunchTakes()
  sweepQuickfireTakes()
  sweepDayTakes()
  sweepSpoken()
  sweepLeetypeTakes()
  sweepRustRoundsNotes()
  sweepInterviewTakes()
  sweepIdeaTakes()
  sweepLibraryTakes()
  sweepVideoNoteTakes()
  sweepSceneVoice()
  installShareSidecar(driveFiling())
  followReadings()
}

// A viewer starts from sample drafts (lib/demo).
seedDemo()

const router = createRouter({
  routeTree,
  basepath: import.meta.env.BASE_URL,
  // Handed to every route's `loader` to prefetch into the components' cache
  // (`routes/__root.tsx`'s RouterContext).
  context: { queryClient },
  defaultPreload: "intent",
  ...PAGE_SCROLL,
  defaultStructuralSharing: true,
  // Zero: React Query owns caching. Loaders call `headStart`, which skips
  // a fresh query and dedupes one in flight.
  defaultPreloadStaleTime: 0,
  // 404, error boundary and loading skeleton for every route, overridable.
  defaultNotFoundComponent: NotFound,
  defaultErrorComponent: ErrorState,
  defaultPendingComponent: RoutePending,
})

// Each way into a practice, and how it was reached (lib/practice-entry,
// RD3b): the phone's alone, as the practices it reaches are.
if (import.meta.env.VITE_DEVICE_BACKEND === "true") {
  installPracticeEntry({
    pathname: () => router.state.location.pathname,
    onPlace: (listener) =>
      router.subscribe("onResolved", (event) => {
        listener(event.toLocation.pathname)
      }),
  })
}

// A wing's launcher icon tapped while the Android app is open (lib/wings/entry):
// a way in reached directly, should it lead into a practice.
listenForWingEntry((to) => {
  // Behind the device build's gate, which the other builds fold away, so
  // they carry none of Clock's policy the way-in runtime reads.
  if (import.meta.env.VITE_DEVICE_BACKEND === "true") markWingIcon(to)
  void router.navigate({ to })
})

// A tapped arrival notice opens Jobs. Guarded here, where the build folds the
// test away, so the lan and Pages builds ship none of the push plugin
// (check:bundle-paths); a check inside the function would not do that.
if (import.meta.env.VITE_DEVICE_BACKEND === "true") {
  listenForNoticeTaps((to) => void router.navigate({ to }))
  // A tapped study reminder opens what it named.
  openTappedReminders((href) => void router.navigate({ href }))
}

const rootElement = document.getElementById("app")
if (rootElement && !rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement)
  root.render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>
  )
}

reportWebVitals()
