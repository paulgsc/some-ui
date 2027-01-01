import type {
  ComponentPropsWithoutRef,
  ComponentRef,
  HTMLAttributes,
  ReactNode,
} from "react"
import { createContext, forwardRef, useContext } from "react"
import * as SheetPrimitive from "@radix-ui/react-dialog"
import { cva, type VariantProps } from "class-variance-authority"
import { X } from "lucide-react"

import { cn } from "../../lib/utils"
import { NoticeLayer } from "./notice"

const Sheet = SheetPrimitive.Root

const SheetTrigger = SheetPrimitive.Trigger

const SheetClose = SheetPrimitive.Close

const SheetPortal = SheetPrimitive.Portal

const SheetOverlay = forwardRef<
  ComponentRef<typeof SheetPrimitive.Overlay>,
  ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    className={cn(
      "fixed inset-0 z-50 bg-black/80  data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
    ref={ref}
  />
))
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName

const sheetVariants = cva(
  "fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=open]:animate-in data-[state=closed]:animate-out",
  {
    variants: {
      side: {
        top: "inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
        bottom:
          "inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
        left: "inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm",
        right:
          "inset-y-0 right-0 h-full w-3/4  border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm",
      },
    },
    defaultVariants: {
      side: "right",
    },
  }
)

/** The same sheet from the bottom, inside the dialog that holds it and its foot. */
const PANEL =
  "relative w-full bg-background p-6 shadow-lg border-t gap-4 pointer-events-auto transition ease-in-out group-data-[state=closed]/sheet:duration-300 group-data-[state=open]/sheet:duration-500 group-data-[state=open]/sheet:animate-in group-data-[state=closed]/sheet:animate-out group-data-[state=closed]/sheet:slide-out-to-bottom group-data-[state=open]/sheet:slide-in-from-bottom"

/** The room a sheet keeps for its foot under what it holds; less while that is away. */
const FOOT_ROOM =
  "pb-24 rail:pb-6 rail:pl-28 group-has-[[data-wing-bar=away]]/sheet:pb-6 rail:group-has-[[data-wing-bar=away]]/sheet:pl-6"

/**
 * What every sheet from the bottom carries at its foot: the phone's menu,
 * which the shell hands in, so it stays in reach under an open sheet
 * (paulgsc/some-ui#4724). It stands where the page's own does and never
 * moves: the dialog is the whole screen, holding the sheet that slides and
 * the foot that doesn't, and a tap beside them goes through to close it.
 * It gives its room back while the keyboard is up (`data-wing-bar="away"`).
 * None unless the shell says, and the sheet is then the dialog itself.
 */
const SheetFootContext = createContext<ReactNode>(null)
const SheetFoot = SheetFootContext.Provider

type SheetContentProps = {
  /**
   * Portal target. Defaults to `document.body`; pass an element scoped to a
   * themed subtree (e.g. an activity that forces its own app-theme class on
   * its root) so the sheet inherits that theme instead of whatever is
   * ambient at the document root.
   */
  container?: HTMLElement | null
} & ComponentPropsWithoutRef<typeof SheetPrimitive.Content> &
  VariantProps<typeof sheetVariants>

const SheetContent = forwardRef<
  ComponentRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = "right", className, children, container, ...props }, ref) => {
  const given = useContext(SheetFootContext)
  const foot = side === "bottom" ? given : null
  const held = (
    <>
      {children}
      <SheetPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-secondary">
        <X className="size-4" />
        <span className="sr-only">Close</span>
      </SheetPrimitive.Close>
    </>
  )
  return (
    <SheetPortal container={container}>
      <SheetOverlay />
      <SheetPrimitive.Content
        ref={ref}
        {...props}
        className={
          foot === null
            ? cn(sheetVariants({ side }), className)
            : // Animated out to nothing, only so it stays while the sheet slides.
              "group/sheet fixed inset-0 z-50 flex flex-col justify-end data-[state=closed]:animate-out data-[state=closed]:duration-300"
        }
        style={
          foot === null
            ? props.style
            : { ...props.style, pointerEvents: "none" }
        }
      >
        {/* Its own plane: under a modal, the page's plane is hidden and out
          of reach, so what the sheet says lands at its top, or with a foot, whose
          dialog is the whole screen, at the screen's. */}
        <NoticeLayer className="top-3">
          {foot === null ? (
            held
          ) : (
            <>
              <div className={cn(PANEL, className, FOOT_ROOM)}>{held}</div>
              {foot}
            </>
          )}
        </NoticeLayer>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
})
SheetContent.displayName = SheetPrimitive.Content.displayName

const SheetHeader = ({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>): React.JSX.Element => (
  <div
    className={cn(
      "flex flex-col space-y-2 text-center sm:text-left",
      className
    )}
    {...props}
  />
)
SheetHeader.displayName = "SheetHeader"

const SheetFooter = ({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>): React.JSX.Element => (
  <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
SheetFooter.displayName = "SheetFooter"

const SheetTitle = forwardRef<
  ComponentRef<typeof SheetPrimitive.Title>,
  ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold text-foreground", className)}
    {...props}
  />
))
SheetTitle.displayName = SheetPrimitive.Title.displayName

const SheetDescription = forwardRef<
  ComponentRef<typeof SheetPrimitive.Description>,
  ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
SheetDescription.displayName = SheetPrimitive.Description.displayName

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetFoot,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
