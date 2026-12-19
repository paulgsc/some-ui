/** The front desk's shapes (`lib/front-desk`): its cards, and a concern's page. */
import type { JSX, ReactNode } from "react"
import {
  Card,
  CardContent,
  CardHeader,
  CardLink,
  CardLinkBody,
  CardTitle,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"

import type { Concern, ConcernId } from "@/lib/front-desk"
import { concern, deskBar, FRONT_DESK_WORDS, pageOf } from "@/lib/front-desk"

export const PageHeading = ({
  title,
  lead,
}: {
  title: string
  lead: string
}): JSX.Element => (
  <div className="space-y-1">
    <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
    <p className="text-muted-foreground text-sm">{lead}</p>
  </div>
)

export const ConcernCard = ({ item }: { item: Concern }): JSX.Element => (
  <CardLink asChild className="px-4 py-3">
    <Link to={pageOf(item.id)}>
      <CardLinkBody>
        <span className="font-semibold">{item.title}</span>
        <span className="text-muted-foreground text-sm">{item.lead}</span>
      </CardLinkBody>
    </Link>
  </CardLink>
)

/** A concern's page, with a link back to the desk's cards where it has them (`deskBar`). */
export const SettingsPage = ({
  id,
  children,
}: {
  id: ConcernId
  children: ReactNode
}): JSX.Element => (
  <div className="max-w-xl space-y-4">
    {deskBar() === null ? (
      <Link
        to="/settings"
        className="text-muted-foreground hover:text-foreground -ml-1 inline-flex items-center gap-1 text-sm"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {FRONT_DESK_WORDS.title}
      </Link>
    ) : null}
    <PageHeading title={concern(id).title} lead={concern(id).lead} />
    {children}
  </div>
)

export const SettingsBlock = ({
  title,
  children,
}: {
  title?: string
  children: ReactNode
}): JSX.Element => (
  <Card>
    {title === undefined ? null : (
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
    )}
    <CardContent
      className={
        title === undefined
          ? "space-y-4 pt-[var(--card-p,1.5rem)]"
          : "space-y-4"
      }
    >
      {children}
    </CardContent>
  </Card>
)
