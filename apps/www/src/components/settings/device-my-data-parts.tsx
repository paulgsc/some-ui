/**
 * What My data's pages share (C2779): a page's heading and its way back, a
 * section's, what a page says of how its reading went, a figure over the
 * recordings it counts, and the runtime's snapshot for the page shown, read
 * again on a drag down (`lib/pull-refresh`'s refreshers, PULL1).
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import type { Figure } from "@some-ui/shared"
import { Notice, pageOfView } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"
import { hasAudience } from "@/lib/build-profile"
import type { MyDataState, Page } from "@/lib/my-data"
import { phoneMyData } from "@/lib/my-data"
import type { RecordingsView, widerView } from "@/lib/my-data/collection"
import { viewName } from "@/lib/my-data/collection"
import { readWhole } from "@/lib/my-data/model"
import { MY_DATA } from "@/lib/my-data/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { RecordingsRoute } from "./device-recordings-link"

/**
 * What the page says of how its reading went (home asked, home silent, a
 * store not opened yet).
 */
export const Status = ({ line }: { line: string | null }): JSX.Element | null =>
  line === null ? null : (
    <Notice key={line} dismissible>
      {line}
    </Notice>
  )

/** A figure of the recordings `view` counts, opening them. */
export const figureOf = (
  view: RecordingsView,
  said: Omit<Figure<string>, "opens">,
  /** It counts none, so there is nothing to open. */
  none = false
): Figure<string> => ({
  ...said,
  opens: none
    ? { kind: "none", why: null }
    : { kind: "open", page: pageOfView(view) },
})

export const Section = ({
  title,
  children,
}: {
  title: string
  children: JSX.Element | ReadonlyArray<JSX.Element | null>
}): JSX.Element => (
  <section className="space-y-2">
    <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
      {title}
    </h2>
    {children}
  </section>
)

/** The runtime's snapshot for `page`, the same one each render, read again on mount and on a drag down. */
export function useMyData(page: Page, note?: string): MyDataState {
  const data = phoneMyData()
  const state = useSyncExternalStore(data.subscribe, data.getSnapshot)
  useEffect(() => {
    data.open(page, note ?? null)
    const drop = screenRefreshers.register({
      what: MY_DATA.pullWhat,
      checkAgain: data.checkAgain,
      stands: () => {
        const { home, list } = data.getSnapshot()
        return readWhole(home) && list === "idle"
      },
    })
    return (): void => {
      drop()
      data.leave()
    }
  }, [data, page, note])
  return state
}

/** A My data page's heading: its title, and the way back, to My data itself unless the page names a nearer one. */
export const MyDataHeading = ({
  title,
  up = null,
}: {
  title: string
  up?: ReturnType<typeof widerView>
}): JSX.Element => {
  const back = (
    <>
      <ChevronLeft className="size-4" aria-hidden />
      {up === null ? MY_DATA.kind.back : viewName(up.view)}
    </>
  )
  const look =
    "text-muted-foreground hover:text-foreground -ml-1 inline-flex min-h-11 items-center gap-1 text-sm"
  return (
    <div className="space-y-1">
      {!hasAudience("apk") ? null : up === null ? (
        <Link to="/settings/data" className={look}>
          {back}
        </Link>
      ) : (
        <RecordingsRoute view={up.view} by={up.by} className={look}>
          {back}
        </RecordingsRoute>
      )}
      <h1 className="text-2xl font-semibold tracking-tight break-words">
        {title}
      </h1>
    </div>
  )
}
