import type { JSX } from "react"
import type { BoxTarget } from "@rust-rounds/lib/box-commands"
import { boxCommands } from "@rust-rounds/lib/box-commands"
import type { CommandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@some-ui/shared"
import { SquareTerminal } from "lucide-react"

const COMMANDS = WEEK_WORDS.flow.commands

/**
 * The commands bubble (RR37, #4059, C2611): a step's commands for the
 * owner's box, each with what it does, copied on a tap. The commands are
 * written from `target` (`lib/box-commands`); the runtime owns the
 * clipboard's wait, and what a copy did is said over the screen (HS1).
 * Each command stays on screen, so a refused copy is selected by hand.
 */
export const CommandsBubble = ({
  target,
  commands,
}: {
  target: BoxTarget
  commands: CommandsRuntime
}): JSX.Element => (
  <Popover>
    <PopoverTrigger asChild>
      <Button variant="outline" size="sm" className="self-start">
        <SquareTerminal className="size-4" aria-hidden="true" />
        {target.kind === "checkouts" ? COMMANDS.openClear : COMMANDS.open}
      </Button>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      className="flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
    >
      <p className="text-muted-foreground text-xs">
        {target.kind === "checkouts" ? COMMANDS.clearLine : COMMANDS.line}
      </p>
      {boxCommands(target).map((each) => (
        <section key={each.for} className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-semibold">{COMMANDS.does[each.for]}</p>
          <pre
            data-scroll-intent
            className={
              // scroll-intent: a starter's command holds its whole main.rs; kept whole on screen so a refused copy is selected by hand.
              "bg-muted max-h-24 overflow-auto rounded-md p-2 font-mono text-xs break-all whitespace-pre-wrap select-text"
            }
          >
            {each.command}
          </pre>
          <Button
            variant="outline"
            size="sm"
            className="self-end"
            aria-label={`${COMMANDS.copy}: ${COMMANDS.does[each.for]}`}
            onClick={() =>
              commands.dispatch({ type: "copy", command: each.command })
            }
          >
            {COMMANDS.copy}
          </Button>
        </section>
      ))}
    </PopoverContent>
  </Popover>
)
