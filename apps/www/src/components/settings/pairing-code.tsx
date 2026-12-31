/**
 * A one-time code that pairs a phone (LA22) or the desk (RR43) with this
 * account: what it is for, the code, where to type it (`children`) and until
 * when it works.
 */
import type { JSX, ReactNode } from "react"

import type { PairingCode as Code } from "@/lib/auth"

export const PairingCode = ({
  code: { code, expiresAt },
  title,
  children,
}: {
  code: Code
  title: string
  children: ReactNode
}): JSX.Element => (
  <div className="space-y-1" role="status">
    <p className="text-sm">{title}</p>
    <p className="font-mono text-2xl tracking-widest select-all">
      {code.slice(0, 4)} {code.slice(4)}
    </p>
    <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
      {children}
    </p>
    <p className="text-muted-foreground text-xs">
      Works once, until{" "}
      {new Date(expiresAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })}
      . Asking for another, for a phone or your desk, ends this one.
    </p>
  </div>
)
