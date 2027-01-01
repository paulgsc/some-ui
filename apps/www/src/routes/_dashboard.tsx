import type { ComponentType, JSX } from "react"
import { cn } from "@some-ui/core-utils"
import { useIsMobile } from "@some-ui/react-hooks"
import {
  NoticeLayer,
  SheetFoot,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@some-ui/shared"
import {
  createFileRoute,
  Link,
  Outlet,
  useRouterState,
} from "@tanstack/react-router"
import {
  BookOpenText,
  ChevronLeft,
  FileText,
  Home,
  ListVideo,
  Settings,
  SlidersHorizontal,
  SquareTerminal,
  User,
} from "lucide-react"

import { authority } from "@/lib/authority"
import { MOBILE_APP } from "@/lib/build-profile"
import { useIsTerminal } from "@/lib/orchestrator"
import { useDeclaredFit } from "@/lib/route-bounds"
import { navOf, owns, webSettingsOf, wingOf } from "@/lib/wings"
import { AudioIndicator } from "@/components/audio/audio-indicator"
import { AccountUnavailableBanner } from "@/components/auth/account-unavailable-banner"
import { ClockSensing } from "@/components/clock/sensing"
import { DeviceHomeGlyph, HomeLanes } from "@/components/device-home-glyph"
import { SignInMark, SignInWatch } from "@/components/device-sign-in-mark"
import { LocIndicator } from "@/components/loc/loc-indicator"
import {
  barOf,
  MobileNav,
  MobileSettingsLink,
  MobileWayOut,
  WING_BAR_ROOM,
} from "@/components/mobile-shell"
import { NotKeptNotice } from "@/components/not-kept-notice"
import { PageBody } from "@/components/page-body"
import { ProvenanceStrip } from "@/components/provenance-strip"
import {
  RefusedNotice,
  RefusedRecordsNotice,
} from "@/components/refused-notice"
import { RoomPages } from "@/components/room-pages"
import { DeviceStoragePrompt } from "@/components/settings/device-storage"
import { SiteLauncher } from "@/components/site-launcher"
import { SpeakNotices } from "@/components/speak"
import { NotesHere } from "@/components/speak/notes-here"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { WingGlyph } from "@/components/wing-glyph"

/**
 * A page that fills has all of the first screen, whatever is said at its end:
 * once a note is, the screen less the header (3.5rem), the page's own space
 * (2rem) and the bar with the gap under it (5.25rem) stays the page's, and
 * the note's line is below it.
 */
const FIRST_SCREEN =
  "flex flex-1 shrink-0 flex-col upright:has-[+[data-notes-here]]:min-h-[calc(100svh-10.75rem)]"

/**
 * Matches only the session player route (/sessions/$sessionId), whose
 * content owns a fixed viewport V (docs/session-viewport): the shell must not
 * let the page scroll here, or V is never bounded.
 */
const SESSION_PLAYER_PATH = /^\/sessions\/(?!new$)[^/]+$/

/**
 * The composer (/sessions/new), the shell's second bounded surface: fixed
 * chrome (step rail, Back/Continue) around one variable body, which must stay
 * reachable. Bounding it makes the body `flex-1 min-h-0`, so every step fits
 * by construction at every viewport (docs/ui-fit).
 */
const COMPOSER_PATH = /^\/sessions\/new$/

function isViewportPath(pathname: string): boolean {
  return SESSION_PLAYER_PATH.test(pathname)
}

function isComposerPath(pathname: string): boolean {
  return COMPOSER_PATH.test(pathname)
}

/**
 * Each sidebar room's icon, by room id. Typed wide so the lucide glyphs and
 * the shared ones sit together; the sidebar's `[&>svg]:size-4` sizes both.
 */
const NAV_ICONS: Partial<
  Record<string, ComponentType<{ className?: string }>>
> = {
  dashboard: Home,
  sessions: ListVideo,
  profile: User,
  lessons: BookOpenText,
  "resume-build": FileText,
  resume: FileText,
  "rust-rounds-sample": SquareTerminal,
}

/**
 * The web app's sidebar, by wing (lib/wings): the way back to the foyer, the
 * wing's name, its rooms and its settings, and the front desk at the foot.
 * Outside every wing (the front desk itself) only the way back and the front
 * desk remain. The Android app has its own bar (`MobileNav`).
 */
const DashboardSidebarContent = ({
  pathname,
}: {
  pathname: string
}): JSX.Element => {
  const { setOpenMobile, isMobile } = useSidebar()
  const wing = wingOf(pathname)
  const settings = wing && webSettingsOf(wing)
  const closeOnPhone = (): void => {
    if (isMobile) setOpenMobile(false)
  }
  const items = wing
    ? [
        ...navOf(wing).map((room) => ({
          to: room.roots[0],
          label: room.nav,
          icon: NAV_ICONS[room.id],
        })),
        ...(settings
          ? [
              {
                to: settings,
                label: `${wing.name} settings`,
                icon: SlidersHorizontal,
              },
            ]
          : []),
      ]
    : []

  return (
    <Sidebar>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Where to?">
              <Link to="/" className="text-muted-foreground">
                <ChevronLeft />
                <span>Where to?</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {wing && (
            <SidebarMenuItem>
              <div className="flex items-center gap-2 px-2 py-1.5">
                <span className="bg-brand/30 text-brand-foreground dark:text-brand flex size-8 shrink-0 items-center justify-center rounded-lg empty:hidden">
                  <WingGlyph wing={wing.id} className="size-4" />
                </span>
                <span className="text-gradient-accent text-base font-semibold">
                  {wing.name}
                </span>
              </div>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={owns(item.to, pathname)}>
                    <Link to={item.to} onClick={closeOnPhone}>
                      {item.icon && <item.icon />}
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={owns("/settings", pathname)}>
              <Link to="/settings" onClick={closeOnPhone}>
                <Settings />
                <span>Front desk</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

const DashboardLayout = (): JSX.Element => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const href = useRouterState({ select: (state) => state.location.href })
  const wing = wingOf(pathname)
  const isViewportRoute = isViewportPath(pathname)
  const isMobile = useIsMobile()
  const isTerminal = useIsTerminal()

  /**
   * `V` only exists while `LivePlayer` renders the live `SessionViewport`; a
   * terminal session shows `CompletionSummary`, an ordinary card that must
   * scroll. So every viewport-only affordance is gated on `!isTerminal` too.
   */
  const isLiveViewportRoute = isViewportRoute && !isTerminal

  /**
   * The surfaces the shell hands a definite height. `dvh`, not `svh`: arriving
   * from a route scrolled with the mobile chrome hidden, `dvh` is what is on
   * screen.
   */
  const declaredFit = useDeclaredFit()
  const isBoundedRoute =
    isLiveViewportRoute || isComposerPath(pathname) || declaredFit === "bounded"

  /**
   * The one place the shell gets out of the way: on the session player at
   * phone width, `V` is the screen. The header and inset would cost about a
   * fifth of a 390×780 viewport; what the header carried is folded into
   * `components/player/session-chrome.tsx`, on the overlay plane above `V`
   * (`docs/session-viewport/01-overflow-doctrine-and-audit.md` §2).
   */
  const bareViewport = isLiveViewportRoute && isMobile

  const layout = (
    <SidebarProvider className={cn(isBoundedRoute && "h-dvh overflow-hidden")}>
      {/* The drain: what this phone keeps goes to its paired home from any screen (LA15). */}
      {import.meta.env.VITE_DEVICE_BACKEND === "true" && <HomeLanes />}
      {import.meta.env.VITE_DEVICE_BACKEND === "true" && <ClockSensing />}
      {/* The phone navigates by the bar along the bottom instead. */}
      {!MOBILE_APP && <DashboardSidebarContent pathname={pathname} />}
      <SidebarInset
        className={cn(
          // A stopped session's dialog (`components/player/session-stop`) says
          // whether it was saved at its top, where a notice would cover it:
          // the notices wait under it until it closes.
          "has-data-[stop-screen]:**:data-[notice-plane]:z-40",
          MOBILE_APP && WING_BAR_ROOM,
          !isBoundedRoute && barOf(pathname) !== null && "rail:pl-[6rem]"
        )}
      >
        {/* Notices float here, under the header (HS1). */}
        <NoticeLayer className={bareViewport ? "top-3" : "top-16"}>
          {/* A refusal's key opens its page from any screen (KEY1). */}
          <RoomPages>
            {/* Whether home still knows this phone, asked and said on every
            screen, the session player's included (SIGNIN1). */}
            {import.meta.env.VITE_DEVICE_BACKEND === "true" && <SignInWatch />}
            {/* What this device wouldn't keep, from any screen (#2122). */}
            <NotKeptNotice />
            {import.meta.env.VITE_DEVICE_BACKEND === "true" && (
              <>
                <RefusedNotice />
                <RefusedRecordsNotice />
              </>
            )}
            {!bareViewport && (
              <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
                {!MOBILE_APP && <SidebarTrigger />}
                {/* The phone's way out: back to the wing's Home where the bar
                steps aside, so the composer can be left without finishing
                it; otherwise to the foyer, to choose another wing. */}
                {MOBILE_APP && (
                  <MobileWayOut pathname={pathname} bounded={isBoundedRoute} />
                )}
                {/* On the phone the theme is the front desk's (Settings). */}
                {!MOBILE_APP && <ThemeSwitcher />}
                {/* Layer 1 of audio disclosure: a standing indicator of what this
                app may play, and where first-use notices point back to. On
                the phone only Practice plays anything. */}
                {(!MOBILE_APP || wing?.id === "practice") && <AudioIndicator />}
                {/* Lines written lately (`lib/loc-report`); nothing in a build
                without a snapshot. On the phone it is Studio's: what gets
                made about the build. Before the phone's marks, which
                `ml-auto` pins right. */}
                {(!MOBILE_APP || wing?.id === "studio") && <LocIndicator />}
                <SiteLauncher />
                {/* The phone's marks, pinned right together whether or not
                the gear shows (the front desk has none). By the page, so a
                sheet of one never stays open over the next. */}
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  {MOBILE_APP && <MobileSettingsLink pathname={pathname} />}
                  {/* The wing's sharing mark: where its record is kept, and what waits (LA15). */}
                  {import.meta.env.VITE_DEVICE_BACKEND === "true" && wing && (
                    <DeviceHomeGlyph key={pathname} wing={wing.id} />
                  )}
                  {/* Whether this phone is signed in to home, on every screen (SIGNIN1). */}
                  {import.meta.env.VITE_DEVICE_BACKEND === "true" && (
                    <SignInMark key={pathname} />
                  )}
                </div>
              </header>
            )}
            {!bareViewport && <AccountUnavailableBanner />}
            {!MOBILE_APP && wing?.exposure && (
              <ProvenanceStrip exposure={wing.exposure} />
            )}
            {import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
              <DeviceStoragePrompt />
            ) : null}
            <PageBody
              bounded={isBoundedRoute}
              fills={declaredFit === "fills"}
              bare={bareViewport}
            >
              <div
                className={declaredFit === "fills" ? FIRST_SCREEN : "contents"}
              >
                <Outlet />
              </div>
              {/* What was said on this page, at its end (#4724). */}
              {import.meta.env.VITE_PHONE_BUILD === "true" &&
                !isBoundedRoute && <NotesHere />}
            </PageBody>
            {/* A persistent bar may not paint over a bounded surface
            (docs/session-viewport/05-the-mobile-shell.md §4). */}
            {import.meta.env.VITE_PHONE_BUILD === "true" && (
              <SpeakNotices away={isBoundedRoute} />
            )}
            {/* By the env flag, so a web build carries none of Speak
            (`build.paths.ts`). */}
            {import.meta.env.VITE_PHONE_BUILD === "true" && !isBoundedRoute && (
              <MobileNav pathname={pathname} href={href} />
            )}
          </RoomPages>
        </NoticeLayer>
      </SidebarInset>
    </SidebarProvider>
  )
  return (
    <SheetFoot
      value={
        import.meta.env.VITE_PHONE_BUILD === "true" && !isBoundedRoute ? (
          <MobileNav pathname={pathname} foot />
        ) : null
      }
    >
      {layout}
    </SheetFoot>
  )
}

export const Route = createFileRoute("/_dashboard")({
  // No page renders against the wrong store: a returning account user waits
  // (once, bounded by the probe's deadline); a device learner does not wait.
  beforeLoad: () => authority.settled(),
  component: DashboardLayout,
})
