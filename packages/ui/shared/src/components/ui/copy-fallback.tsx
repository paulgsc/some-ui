import type { JSX } from "react"

/**
 * A copy the clipboard refused, folded under `label` for the thumb to open
 * and select: the hand-off family's one fallback, for the tutor's copy, a
 * partner's (RR35) and a Quickfire card's (#4471). Folded, so opening it is the owner's own act and
 * nothing grows into the layout on its own (HS1).
 */
export const CopyFallback = ({
  label,
  text,
}: {
  label: string
  text: string
}): JSX.Element => (
  <details>
    <summary className="text-sm">{label}</summary>
    <pre
      data-scroll-intent="long-form"
      className={
        // scroll-intent: long-form — the whole copy, shown only when
        // the clipboard refused it, for the thumb to select.
        "bg-muted/40 m-0 max-h-64 min-w-0 overflow-auto rounded-md p-3 font-mono text-xs whitespace-pre select-all"
      }
    >
      {text}
    </pre>
  </details>
)
