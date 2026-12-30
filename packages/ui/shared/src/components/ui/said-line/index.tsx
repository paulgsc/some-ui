/**
 * A line that tells whoever keeps count that it has been said: `onSaid` hears
 * `of`, what the line is about, once the line is on the page, and again only
 * for another. Of a page that opens before it knows, nothing is heard.
 */
import type { JSX, ReactNode } from "react"
import { useEffect } from "react"

export const SaidLine = <T,>({
  of,
  onSaid,
  children,
}: {
  of: T
  onSaid: ((of: T) => void) | undefined
  children: ReactNode
}): JSX.Element => {
  useEffect(() => onSaid?.(of), [of, onSaid])
  return <p className="text-muted-foreground">{children}</p>
}
