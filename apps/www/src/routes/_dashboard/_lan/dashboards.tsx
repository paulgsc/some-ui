import type { JSX } from "react"
import { Card, CardLink, CardLinkBody } from "@some-ui/shared"
import { createFileRoute } from "@tanstack/react-router"

import {
  DASHBOARD_GROUPS,
  DASHBOARDS_WORDS,
  grafanaBeside,
} from "@/lib/home-dashboards"

/** Home's Grafana dashboards, each a card that opens it (DASH, #4562). */
const DashboardsRoute = (): JSX.Element => {
  const grafana = grafanaBeside(window.location.origin)
  return (
    <section className="flex max-w-3xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">{DASHBOARDS_WORDS.title}</h1>
        <p className="text-muted-foreground text-sm">
          {grafana === null ? DASHBOARDS_WORDS.unknown : DASHBOARDS_WORDS.intro}
        </p>
      </div>
      {DASHBOARD_GROUPS.map((group) => (
        <section key={group.title} className="space-y-2">
          <h2 className="text-sm font-semibold">{group.title}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {group.dashboards.map(({ uid, name, answers }) => {
              const words = (
                <CardLinkBody>
                  <span className="font-medium">{name}</span>
                  <span className="text-muted-foreground text-sm">
                    {answers}
                  </span>
                </CardLinkBody>
              )
              return (
                <li key={uid}>
                  {grafana === null ? (
                    <Card className="h-full p-3">{words}</Card>
                  ) : (
                    <CardLink
                      href={`${grafana}/d/${uid}`}
                      className="hover:bg-muted h-full"
                    >
                      {words}
                    </CardLink>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}

export const Route = createFileRoute("/_dashboard/_lan/dashboards")({
  component: DashboardsRoute,
})
