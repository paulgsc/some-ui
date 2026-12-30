/**
 * A figure's one look (EDGES, C2779; `lib/figure`'s `Figure`): its number,
 * what it counts, and, where it is one part of several, its share as a bar.
 * One that opens something is a `CardLink`, the look of every card you can
 * tap; one that opens nothing is a plain card, with why. A tile stacks its
 * number over its label, and a row sets the number beside it.
 */
import type { JSX, ReactNode } from "react"

import type { Figure } from "../../../lib/figure"
import { cn } from "../../../lib/utils"
import { CardLink, CardLinkBody } from "../card-link"
import type { PageLink } from "../collection"

export type FigureCardProps<P extends string> = {
  figure: Figure<P>
  /** The host's link to what it opens; absent in a build without the page. */
  Link: PageLink<P> | undefined
  look?: "tile" | "row"
  /** From 0 to 1, of the largest beside it: the length of its bar. */
  share?: number
  /** A dot before its label, in the colour a chart beside it draws it in. */
  dotClass?: string
  /** On a row that leads a list of its own: what it is, before its label, its number then said large. */
  icon?: ReactNode
  /** What to notice in it, before its number. */
  mark?: ReactNode
}

const Said = ({
  figure: { value, label, line, opens },
  look,
  share,
  dotClass,
  icon,
  mark,
}: Omit<FigureCardProps<string>, "Link">): JSX.Element => {
  const why = opens.kind === "none" ? opens.why : null
  const lines = [line, why].flatMap((said) =>
    said === undefined || said === null
      ? []
      : [
          <span key={said} className="text-muted-foreground block text-xs">
            {said}
          </span>,
        ]
  )
  if (look === "tile") {
    return (
      <>
        <span className="block text-lg font-semibold break-words">{value}</span>
        <span className="text-muted-foreground block text-xs">{label}</span>
        {lines}
      </>
    )
  }
  return (
    <>
      <span className="flex w-full items-center gap-3">
        {dotClass === undefined ? null : (
          <span
            className={cn("size-2.5 shrink-0 rounded-sm", dotClass)}
            aria-hidden
          />
        )}
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium break-words">{label}</span>
          {lines}
        </span>
        {mark}
        <span
          className={cn(
            "tabular-nums",
            icon === undefined
              ? "text-muted-foreground text-xs"
              : "text-lg font-semibold"
          )}
        >
          {value}
        </span>
      </span>
      {share === undefined ? null : (
        <span
          className="block h-2 min-w-0.5 rounded-r-[4px] bg-blue-600 dark:bg-blue-400"
          style={{ width: `${String(share * 100)}%` }}
          aria-hidden
        />
      )}
    </>
  )
}

export const FigureCard = <P extends string>({
  figure,
  Link,
  look = "row",
  share,
  dotClass,
  icon,
  mark,
}: FigureCardProps<P>): JSX.Element => {
  const said = (
    <Said
      figure={figure}
      look={look}
      share={share}
      dotClass={dotClass}
      icon={icon}
      mark={mark}
    />
  )
  const room = look === "tile" ? "h-full min-w-0" : "min-h-12 px-4 py-2"
  return figure.opens.kind === "open" && Link !== undefined ? (
    <CardLink asChild className={room}>
      <Link page={figure.opens.page}>
        <CardLinkBody
          className={look === "tile" ? "gap-0" : "justify-center gap-1.5"}
        >
          {said}
        </CardLinkBody>
      </Link>
    </CardLink>
  ) : (
    <div
      className={cn(
        "bg-muted flex flex-col items-start justify-center gap-1 rounded-2xl p-3",
        room
      )}
    >
      {said}
    </div>
  )
}
