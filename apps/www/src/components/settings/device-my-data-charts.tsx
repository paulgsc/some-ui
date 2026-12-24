/**
 * My data's growth chart (MY-DATA MD2, #2476), drawn to the dataviz method:
 * one 2px line with a 10% wash, an end dot with a surface ring and its value
 * beside it; hairline grid. One series, so no legend: the title names it.
 *
 * It opens what it draws (EDGES, #4159; C2780): the recordings home keeps, by
 * the week each reached home. The other figures are rows of
 * `@some-ui/shared`'s `FigureCard`; where a recording is wears a step of one
 * hue's ramp (`PLACE_FILL`), light (only on this phone) to dark (only on
 * home), with its own steps in dark mode. Both ramps pass the dataviz
 * validator (`--ordinal`): blue-400, 600, 800 and 950 on the light surface,
 * blue-700, 500, 300 and 100 on the dark one. Text wears text tokens, never a
 * series colour. Phone build only (`device-*`).
 */
import type { JSX, ReactNode } from "react"
import type { PlaceName, RecordPlace } from "@some-ui/core-utils"
import { CardLink } from "@some-ui/shared"

import type { Overview } from "@/lib/my-data"
import type { RecordingsView } from "@/lib/my-data/collection"
import { MB, MY_DATA, weekOf } from "@/lib/my-data/words"

import { RecordingsRoute } from "./device-recordings-link"

/** The one hue the line wears. */
const MARK = {
  stroke: "stroke-blue-600 dark:stroke-blue-400",
  fill: "fill-blue-600 dark:fill-blue-400",
} as const

/** Each part of "where", a step of the ramp: see the module's note. */
const PLACE_FILL: Readonly<Record<PlaceName, string>> = {
  checking: "bg-muted-foreground/40",
  gone: "bg-muted-foreground",
  phone: "bg-blue-400 dark:bg-blue-700",
  both: "bg-blue-600 dark:bg-blue-500",
  sent: "bg-blue-800 dark:bg-blue-300",
  home: "bg-blue-950 dark:bg-blue-100",
}

/** A place's dot: its step, or, of one home didn't take, the one that asks the person to look (#3975). */
export const placeFill = (place: RecordPlace): string =>
  place.at === "phone" && place.why.says === "refused"
    ? "bg-destructive"
    : PLACE_FILL[place.at]

/** The dot of a count of a place. */
export const placeNameFill = (place: PlaceName): string => PLACE_FILL[place]

const mb = (bytes: number): string => (bytes / MB).toFixed(1)

const TITLE = "text-sm font-semibold"

/** The chart's title and what it counts, over it. */
const Titled = ({ children }: { children: ReactNode }): JSX.Element => (
  <span className="block w-full space-y-3 p-1">
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className={TITLE}>{MY_DATA.growth.title}</span>
      <span className="text-muted-foreground text-xs">
        {MY_DATA.growth.sub}
      </span>
    </span>
    {children}
  </span>
)

/** What the chart opens: home's recordings, week by week. */
const BY_WEEK: RecordingsView = { filter: "onHome", picks: {} }

const W = 320
const H = 160
const PAD = { left: 30, right: 56, top: 10, bottom: 22 }

/** A clean top for the axis: 1, 2 or 5 times a power of ten. */
function niceTop(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 5, 10].find((n) => n * power >= value) ?? 10
  return step * power
}

/** The chart's card, opening home's recordings while it draws any. */
const Opens = ({
  to,
  children,
}: {
  to: boolean
  children: ReactNode
}): JSX.Element =>
  to ? (
    <CardLink asChild>
      <RecordingsRoute view={BY_WEEK} by="arrived">
        {children}
      </RecordingsRoute>
    </CardLink>
  ) : (
    <div className="bg-card rounded-2xl border p-3">{children}</div>
  )

export const GrowthLine = ({
  growth,
}: {
  growth: Overview["growth"]
}): JSX.Element => {
  const last = growth.at(-1)
  if (last === undefined)
    return (
      <div className="bg-card rounded-2xl border p-3">
        <Titled>
          <span className="text-muted-foreground block text-sm">
            {MY_DATA.growth.empty}
          </span>
        </Titled>
      </div>
    )
  // Its past weeks stay to be read, though home may keep nothing now.
  const kept = growth.some((week) => week.bytes > 0)
  const values = growth.map((week) => week.bytes / MB)
  const top = niceTop(Math.max(...values))
  const span = Math.max(growth.length - 1, 1)
  const x = (i: number): number =>
    PAD.left + (i / span) * (W - PAD.left - PAD.right)
  const y = (v: number): number =>
    PAD.top + (1 - v / top) * (H - PAD.top - PAD.bottom)
  const line = values
    .map(
      (v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    )
    .join("")
  const area = `${line}L${x(values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`
  const ticks = [0, top / 2, top]
  const labelled = [0, Math.floor((growth.length - 1) / 2), growth.length - 1]
  const lastValue = values.at(-1) ?? 0
  return (
    <Opens to={kept}>
      <Titled>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={`${MY_DATA.growth.title}: ${mb(last.bytes)} MB by the week of ${weekOf(last.week)}`}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 6}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-muted-foreground text-[10px] tabular-nums"
              >
                {Number.isInteger(t) ? t : t.toFixed(1)}
              </text>
            </g>
          ))}
          {[...new Set(labelled)].map((i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 6}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {weekOf(growth[i]?.week ?? last.week)}
            </text>
          ))}
          <path d={area} className={MARK.fill} fillOpacity={0.1} />
          <path
            d={line}
            fill="none"
            className={MARK.stroke}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={x(values.length - 1)}
            cy={y(lastValue)}
            r={4.5}
            className={`${MARK.fill} stroke-card`}
            strokeWidth={2}
          />
          <text
            x={x(values.length - 1) + 9}
            y={y(lastValue)}
            dominantBaseline="middle"
            className="fill-foreground text-[11px] tabular-nums"
          >
            {mb(last.bytes)}
          </text>
        </svg>
        <span className="text-muted-foreground block text-xs">
          {MY_DATA.growth.phone}
          {kept ? ` ${MY_DATA.growth.open}` : null}
        </span>
      </Titled>
    </Opens>
  )
}
