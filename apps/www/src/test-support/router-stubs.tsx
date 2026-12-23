/**
 * `@tanstack/react-router` with `Link` as a plain `<a>`, for a `vi.mock`
 * factory: `vi.mock("@tanstack/react-router", async (importOriginal) =>
 * withPlainLink(await importOriginal()))`.
 */
import type { JSX, ReactNode } from "react"
import type * as ReactRouterModule from "@tanstack/react-router"

export function withPlainLink(
  actual: typeof ReactRouterModule
): typeof ReactRouterModule {
  return {
    ...actual,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- LinkComponent's real signature is generic over the whole route tree; a plain <a> stand-in has no narrower match.
    Link: (({ children, ...props }: { children?: ReactNode }) => (
      <a {...props}>{children}</a>
    )) as typeof ReactRouterModule.Link,
    // A link made with `createLink` (`CardRoute`) draws its component the
    // same way: the props as given, `to` included, and no router.
    // oxlint-disable-next-line typescript/consistent-type-assertions -- as for Link: createLink's real return is generic over the whole route tree.
    createLink: ((Comp: (props: object) => ReactNode) => {
      const PlainLink = ({
        children,
        ...props
      }: {
        children?: ReactNode
      }): JSX.Element => <Comp {...props}>{children}</Comp>
      return PlainLink
    }) as unknown as typeof ReactRouterModule.createLink,
  }
}

type ReadableLink = {
  params?: unknown
  search?: unknown
  children?: ReactNode
}

/** The same, with where a link goes readable off its anchor: its `params` and `search` as JSON. */
export function withReadableLink(
  actual: typeof ReactRouterModule
): typeof ReactRouterModule {
  return {
    ...withPlainLink(actual),
    // oxlint-disable-next-line typescript/consistent-type-assertions -- as `withPlainLink`'s own: Link's real signature is generic over the route tree
    Link: (({ params, search, children, ...props }: ReadableLink) => (
      <a
        {...props}
        {...{
          params: JSON.stringify(params),
          search: JSON.stringify(search),
        }}
      >
        {children}
      </a>
    )) as unknown as typeof ReactRouterModule.Link,
  }
}

/** A file route's component, for rendering it directly in a test. */
export function routeComponent(route: {
  options: { component?: unknown }
}): () => JSX.Element {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- createFileRoute's Route.options.component is typed broader than the concrete component a route registered; there is no narrower accessor.
  return route.options.component as () => JSX.Element
}
