/**
 * Practice Home's menu on the phone (RR46, #4684): what isn't a card or a tab.
 * Its one entry opens home's Readings page in the browser. Nothing shows while
 * the phone can't know that page's address: not paired with home, or paired
 * another way than through its web app.
 */
import type { JSX } from "react"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@some-ui/shared"
import { EllipsisVertical, ExternalLink } from "lucide-react"

import { useHomeLink } from "@/lib/home-link"
import { homeWebPage } from "@/lib/home-link/address"
import { HOME_WEB } from "@/lib/home-link/words"

export const PracticeMenu = (): JSX.Element | null => {
  const { link } = useHomeLink()
  const readings =
    link.kind === "paired"
      ? homeWebPage(link.base, HOME_WEB.readings.path)
      : null
  if (readings === null) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="More in Practice"
          className="ml-auto shrink-0"
        >
          <EllipsisVertical className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild className="min-h-11 gap-3 text-base">
          <a href={readings} target="_blank" rel="noreferrer">
            {HOME_WEB.readings.link}
            <ExternalLink aria-hidden className="ml-auto size-4" />
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
