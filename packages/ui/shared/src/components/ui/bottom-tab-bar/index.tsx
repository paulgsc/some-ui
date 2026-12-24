import type { ComponentType, FocusEvent, JSX } from "react"
import { useState } from "react"

import { cn } from "../../../lib/utils"

export type BottomTab<Id extends string> = {
  id: Id
  label: string
  icon: ComponentType<{ className?: string }>
  /** A tab that cannot be opened yet (it needs something chosen first). */
  disabled?: boolean
  /** How much the tab holds, worn over its icon when above zero. */
  badge?: number
}

type BottomTabBarProps<Id extends string> = {
  tabs: ReadonlyArray<BottomTab<Id>>
  current: Id
  onChange: (id: Id) => void
  /** See `useShowOnScrollUp` (@some-ui/react-hooks): hidden, the bar takes no room. */
  shown: boolean
  /** Names the tablist for assistive tech ("Lesson panes"). */
  label: string
  /**
   * Prefix of the ids a tab and its panel share: a tab is `${idPrefix}-tab-${id}`
   * and controls `${idPrefix}-pane-${id}`, which is what the panel itself
   * must be given.
   */
  idPrefix: string
}

/**
 * A phone's bottom tab bar, one tab per concern: each tab is a whole pane,
 * and switching is the navigation.
 *
 * Hidden, it collapses rather than sliding over content: a persistent
 * affordance may not paint over what it cannot see
 * (`docs/session-viewport/05-the-mobile-shell.md` §4). It stays shown while
 * the keyboard's focus is on one of its tabs, whatever `shown` says, so that
 * focus is never on a hidden control; hidden tabs leave the tab order
 * (`tabIndex -1`). A tapped tab keeps focus too, and doesn't hold the bar
 * (TAB1, `apps/www/tests/composer/tab-bar.spec.ts`).
 */
export const BottomTabBar = <Id extends string>({
  tabs,
  current,
  onChange,
  shown,
  label,
  idPrefix,
}: BottomTabBarProps<Id>): JSX.Element => {
  const [holdsFocus, setHoldsFocus] = useState(false)
  const visible = shown || holdsFocus

  return (
    <div
      data-shown={visible}
      onFocus={(event: FocusEvent<HTMLDivElement>) =>
        setHoldsFocus(event.target.matches(":focus-visible"))
      }
      onBlur={(event: FocusEvent<HTMLDivElement>) => {
        const next = event.relatedTarget
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
          setHoldsFocus(false)
        }
      }}
      className={cn(
        "grid shrink-0 transition-[grid-template-rows] duration-200 motion-reduce:transition-none",
        visible ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          role="tablist"
          aria-label={label}
          className="border-border bg-background flex border-t"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon
            const badge = tab.badge ?? 0
            const active = tab.id === current
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`${idPrefix}-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`${idPrefix}-pane-${tab.id}`}
                aria-label={badge > 0 ? `${tab.label}, ${badge}` : undefined}
                disabled={tab.disabled}
                tabIndex={visible ? 0 : -1}
                onClick={() => onChange(tab.id)}
                // On a tapped tab, a key makes the focus the keyboard's.
                onKeyDown={() => setHoldsFocus(true)}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] disabled:opacity-40",
                  active ? "text-foreground" : "text-muted-foreground"
                )}
              >
                <span className="relative">
                  <Icon className={cn("size-5", active && "text-primary")} />
                  {badge > 0 && (
                    <span
                      aria-hidden
                      className="bg-primary text-primary-foreground absolute -right-2.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-medium leading-none"
                    >
                      {badge}
                    </span>
                  )}
                </span>
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
