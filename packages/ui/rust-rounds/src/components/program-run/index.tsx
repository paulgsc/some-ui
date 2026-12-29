/**
 * What a program did: a Rust one's result as home's rust-runner recorded it
 * (RR3), a TypeScript one's as the routine proved it (RR41), on a card
 * (`../rust-rounds`) and on a week's ticket (`../rust-week`). Its words are the cards' (`lib/play/words`), and
 * `silent` says a program that compiled with nothing from its compiler, where a
 * screen says so.
 *
 * A compile error is laid out as the owner's call C650 says (RR23);
 * `lib/rustc-view` and `lib/tsc-view` decide what is shown.
 */
import type { JSX, ReactNode } from "react"
import { runHeading, toolsOf, WORDS } from "@rust-rounds/lib/play/words"
import type {
  ChildView,
  DiagnosticView,
  Mark,
  PrintedRun,
  PrintedTone,
} from "@rust-rounds/lib/rustc-view"
import {
  diagnosticView,
  isWhole,
  printedLines,
  RUSTC_GLYPHS,
  tickedRuns,
  toneOfLevel,
} from "@rust-rounds/lib/rustc-view"
import { tscDiagnosticView, tscPrintedLines } from "@rust-rounds/lib/tsc-view"
import { cn } from "@some-ui/core-utils"
import type { ProgramRun } from "@some-ui/program-proof"
import { LANGUAGE_FACTS } from "@some-ui/program-proof"
import { CodeCard, codeSurface } from "@some-ui/shared"
import type { Appearance } from "@some-ui/styles/theme"

/**
 * A part's name for an essay's capture, `<ticket>:<part>` (RR31; the
 * grammar is `@some-ui/video-render`'s `parseRegionRef`), or no attribute
 * when no ticket names the run.
 */
const regionName = (region: string | null, part: string): string | undefined =>
  region === null ? undefined : `${region}:${part}`

/** Printed text under its label. */
const Labelled = ({
  label,
  children,
}: {
  label: string
  children: ReactNode
}): JSX.Element => (
  <section className="flex min-w-0 flex-col gap-1">
    <h3 className="text-muted-foreground text-xs font-semibold">{label}</h3>
    {children}
  </section>
)

/** The program's output: kept whole, never wrapped, scrolled sideways. */
const Printed = ({
  label,
  text,
}: {
  label: string
  text: string
}): JSX.Element => (
  <Labelled label={label}>
    <pre
      data-scroll-intent="code-display"
      className="bg-muted/40 m-0 min-w-0 overflow-x-auto rounded-md p-3 font-mono text-xs leading-relaxed whitespace-pre"
    >
      {text}
    </pre>
  </Labelled>
)

/** A terminal's colours, in the semantic tokens (the `code` appearance's, on the cards). */
const PRINTED_TONE: Readonly<Record<PrintedTone, string | undefined>> = {
  error: "font-bold text-destructive",
  warning: "font-bold text-accent",
  note: "font-bold text-accent",
  help: "font-bold text-primary",
  heading: "font-bold",
  gutter: "text-muted-foreground",
  primary: "text-destructive",
  secondary: "text-primary",
  suggestion: "text-primary",
  dim: "text-muted-foreground",
  plain: undefined,
}

/** The colour of a level's word (`error`, `note:`), as rustc colours it. */
const levelClass = (level: string): string | undefined =>
  PRINTED_TONE[toneOfLevel(level)]

/** A compiler's printout exactly as printed, coloured as a terminal colours it. */
const Printout = ({
  lines,
  appearance,
}: {
  lines: ReadonlyArray<ReadonlyArray<PrintedRun>>
  appearance: Appearance
}): JSX.Element => (
  <figure className={cn(codeSurface(appearance), "overflow-hidden")}>
    <pre
      data-scroll-intent="code-display"
      className="m-0 overflow-x-auto p-3 text-xs leading-relaxed whitespace-pre"
    >
      {lines.map((runs, line) => (
        // The printout is fixed text: a line's place is its identity.
        // oxlint-disable-next-line react/no-array-index-key
        <span key={line}>
          {line > 0 && "\n"}
          {runs.map((run, at) => (
            // oxlint-disable-next-line react/no-array-index-key
            <span key={at} className={PRINTED_TONE[run.tone]}>
              {run.text}
            </span>
          ))}
        </span>
      ))}
    </pre>
  </figure>
)

/** A compiler's words, its backticked names in the code colour, ticks kept. */
const Said = ({ text }: { text: string }): JSX.Element => (
  <>
    {tickedRuns(text).map((run, at) =>
      run.ticked ? (
        // oxlint-disable-next-line react/no-array-index-key
        <span key={at} className="text-accent">
          {run.text}
        </span>
      ) : (
        run.text
      )
    )}
  </>
)

/** A line that wraps under itself, indented past its first word. */
const Line = ({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}): JSX.Element => (
  <p
    className={cn(
      "m-0 pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]",
      className
    )}
  >
    {children}
  </p>
)

const Location = ({ location }: { location: string }): JSX.Element => (
  <Line className="text-muted-foreground">
    {RUSTC_GLYPHS.arrow} {location}
  </Line>
)

/** Each labelled span by its line: `9 | ^ label`, or `-` for a secondary one. */
const Marks = ({ marks }: { marks: ReadonlyArray<Mark> }): JSX.Element => (
  <>
    {marks.map((mark, at) => {
      const tone = PRINTED_TONE[mark.primary ? "primary" : "secondary"]
      return (
        // oxlint-disable-next-line react/no-array-index-key
        <div key={at} data-rustc-mark="" className="flex min-w-0 flex-col">
          {mark.at.kind === "elsewhere" && (
            <Location location={mark.at.location} />
          )}
          <div className="grid min-w-0 grid-cols-[auto_auto_1fr] items-baseline gap-x-[1ch]">
            <span className="text-muted-foreground text-right whitespace-nowrap">
              {mark.at.kind === "line"
                ? `${mark.at.line} ${RUSTC_GLYPHS.bar}`
                : RUSTC_GLYPHS.bar}
            </span>
            <span className={tone}>
              {mark.primary ? RUSTC_GLYPHS.primary : RUSTC_GLYPHS.secondary}
            </span>
            <span className={cn(tone, "min-w-0 [overflow-wrap:anywhere]")}>
              {mark.label !== null && <Said text={mark.label} />}
            </span>
          </div>
        </div>
      )
    })}
  </>
)

const Child = ({
  child,
  appearance,
}: {
  child: ChildView
  appearance: Appearance
}): JSX.Element => (
  <div data-rustc-child="" className="mt-2 flex min-w-0 flex-col gap-0.5">
    <Line>
      {child.spanless && (
        <span className="text-muted-foreground">{RUSTC_GLYPHS.spanless} </span>
      )}
      {child.level !== null && (
        <>
          <span className={levelClass(child.level)}>{child.level}:</span>{" "}
        </>
      )}
      <Said text={child.message} />
    </Line>
    {child.location !== null && <Location location={child.location} />}
    <Marks marks={child.marks} />
    {child.fixes.map((fix, at) => (
      <CodeCard
        // oxlint-disable-next-line react/no-array-index-key
        key={at}
        code={fix.code}
        firstLine={fix.firstLine}
        changedLines={fix.changedLines}
        inserted={fix.inserted}
        label={WORDS.rustcSuggested}
        appearance={appearance}
        className="mt-1"
      />
    ))}
    {child.loose.map((loose, at) => (
      // oxlint-disable-next-line react/no-array-index-key
      <div key={at} className="flex min-w-0 flex-col">
        <Location location={loose.location} />
        <Line className={PRINTED_TONE.suggestion}>
          {RUSTC_GLYPHS.inserted} {loose.replacement}
        </Line>
      </div>
    ))}
  </div>
)

const OneDiagnostic = ({
  view,
  appearance,
}: {
  view: DiagnosticView
  appearance: Appearance
}): JSX.Element => {
  if (view.kind === "bare") {
    return (
      <Line className="text-muted-foreground">
        <Said text={view.message} />
      </Line>
    )
  }
  return (
    <section data-rustc-diagnostic="" className="flex min-w-0 flex-col gap-0.5">
      <Line className="font-bold">
        <span className={levelClass(view.level)}>{view.head}</span>:{" "}
        {/* tsc's reasons narrow line by line, each a step further in. */}
        <span className="whitespace-pre-wrap">
          <Said text={view.message} />
        </span>
      </Line>
      {view.location !== null && <Location location={view.location} />}
      <Marks marks={view.marks} />
      {view.children.map((child, at) => (
        // oxlint-disable-next-line react/no-array-index-key
        <Child key={at} child={child} appearance={appearance} />
      ))}
    </section>
  )
}

/** Every diagnostic in its compiler's words and order, laid out to wrap. */
const Diagnostics = ({
  compiler,
  views,
  appearance,
  region,
}: {
  compiler: string
  views: ReadonlyArray<DiagnosticView>
  appearance: Appearance
  region: string | null
}): JSX.Element => (
  <figure
    aria-label={WORDS.compilerSaid(compiler)}
    className={cn(
      codeSurface(appearance),
      "flex flex-col gap-3 p-3 text-[0.8125rem] leading-normal"
    )}
  >
    {views.map((view, at) => (
      <div
        // oxlint-disable-next-line react/no-array-index-key
        key={at}
        data-region={regionName(region, `diagnostic:${String(at + 1)}`)}
        className="min-w-0"
      >
        <OneDiagnostic view={view} appearance={appearance} />
      </div>
    ))}
  </figure>
)

const PrintoutSection = ({
  label,
  lines,
  appearance,
}: {
  label: string
  lines: ReadonlyArray<ReadonlyArray<PrintedRun>>
  appearance: Appearance
}): JSX.Element => (
  <Labelled label={label}>
    <Printout lines={lines} appearance={appearance} />
  </Labelled>
)

type Refused = Extract<ProgramRun, { outcome: "compile-error" }>

/** A compile error as the phone lays it out, whichever compiler gave it. */
type LaidOut = {
  readonly compiler: string
  /** Empty when home gave only the printout. */
  readonly views: ReadonlyArray<DiagnosticView>
  readonly lines: ReadonlyArray<ReadonlyArray<PrintedRun>>
  /** Whether the views say all that was printed, so the printout opens on a tap. */
  readonly whole: boolean
}

function laidOut(run: Refused, program: string | null): LaidOut {
  if ("language" in run)
    return {
      compiler: LANGUAGE_FACTS.typescript.compiler,
      views: tscDiagnosticView(run.diagnostics),
      lines: tscPrintedLines(run.stderr),
      whole: true,
    }
  const diagnostics = run.diagnostics ?? []
  return {
    compiler: LANGUAGE_FACTS.rust.compiler,
    views: diagnosticView(diagnostics, program),
    lines: printedLines(run.stderr),
    whole: isWhole(diagnostics, run.stderr),
  }
}

const CompileError = ({
  run,
  program,
  appearance,
  region,
}: {
  run: Refused
  program: string | null
  appearance: Appearance
  region: string | null
}): JSX.Element => {
  const { compiler, views, lines, whole } = laidOut(run, program)
  if (views.length === 0)
    return (
      <PrintoutSection
        label={WORDS.compilerPrinted(compiler)}
        lines={lines}
        appearance={appearance}
      />
    )
  return (
    <>
      <Diagnostics
        compiler={compiler}
        views={views}
        appearance={appearance}
        region={region}
      />
      {/* Open when the laid-out view isn't all its compiler printed. */}
      <details className="min-w-0" open={!whole}>
        <summary className="text-muted-foreground min-h-11 cursor-pointer py-3 text-xs font-semibold">
          {WORDS.compilerPrinted(compiler)}
        </summary>
        <Printout lines={lines} appearance={appearance} />
      </details>
    </>
  )
}

export const RunView = ({
  run,
  program = null,
  appearance = "inherit",
  none,
  silent,
  region = null,
}: {
  run: ProgramRun | null
  /** The source that was compiled, which a suggestion is shown applied to. */
  program?: string | null
  /**
   * Art direction for the compiler's own text, as `CodeCard` takes it: `inherit`
   * (default) or the host's `"code"`, so it matches the program's card.
   */
  appearance?: Appearance
  /** What the screen says when there is no run. */
  none: string
  /** Said when the program compiled and its compiler printed nothing while it did. */
  silent?: string
  /**
   * The ticket this run's parts are named for (`data-region`), so an essay's
   * capture can point at the whole result and each diagnostic (RR31, #3288).
   */
  region?: string | null
}): JSX.Element => {
  if (run === null) {
    return <p className="text-muted-foreground text-sm">{none}</p>
  }
  return (
    <div
      data-region={regionName(region, "run")}
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">{runHeading(run)}</span>
        <span className="text-muted-foreground font-mono text-xs">
          {toolsOf(run)}
        </span>
      </p>
      {run.outcome === "compile-error" ? (
        <CompileError
          run={run}
          program={program}
          appearance={appearance}
          region={region}
        />
      ) : (
        <>
          {!("compileStderr" in run) || run.compileStderr === "" ? (
            silent !== undefined && <p className="text-sm">{silent}</p>
          ) : (
            <PrintoutSection
              label={WORDS.compiling}
              lines={printedLines(run.compileStderr)}
              appearance={appearance}
            />
          )}
          {run.stdout === "" ? (
            <p className="text-muted-foreground text-sm">
              {WORDS.printedNothing}
            </p>
          ) : (
            <Printed label={WORDS.printed} text={run.stdout} />
          )}
          {run.outcome !== "prints" && run.stderr !== "" && (
            <Printed label={WORDS.errorOutput} text={run.stderr} />
          )}
        </>
      )}
    </div>
  )
}
