import {
  noFixedStatusColor,
  noStructuralPaletteColor,
  noThemeBoundary,
} from "@eslint/rules/index.js"

/**
 * Plugin enforcing the theme protocol (`@some-ui/styles/theme`) at the one
 * boundary nothing could check before: reusable UI source.
 *
 * It states how a *component* may express theme-dependent intent. Without
 * it, components mounted their own palette (`dark code` on a root) or used
 * literal grays, invisible in review, and those subtrees ignored the session
 * theme.
 */
const themeProtocolPlugin = {
  meta: { name: "theme-protocol" },
  rules: {
    "no-theme-boundary": noThemeBoundary,
    "no-structural-palette-color": noStructuralPaletteColor,
    "no-fixed-status-color": noFixedStatusColor,
  },
}

export default themeProtocolPlugin
