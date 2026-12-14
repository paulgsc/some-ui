#!/bin/bash
set -euo pipefail

# Only run in Claude Code on the web / remote sandboxes. Local dev (Nix
# flakes) already handles toolchain + build setup differently.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

pnpm install

# Build every workspace package's dist/ output so lint/typecheck can resolve
# `@some-ui/shared`, `@some-ui/react-hooks`, etc. via their
# package.json main/exports instead of hitting TS2307 (or, in the
# type-aware lint, unresolved types) on a cold checkout.
#
# - `build` runs under scripts/with-limits.sh, which finds no user systemd in
#   this sandbox and so runs turbo without resource limits.
# - The crates filter lives in the root package.json rather than here. The
#   Rust/wasm-bindgen crates (leetype-wasm, hangul-game-core, some-hexagon)
#   are
#   consumed from the npm registry by every workspace that needs them, so
#   nothing in a normal build depends on crates/*/dist. Building them
#   requires wasm-pack, the wasm32-unknown-unknown target and wasm-opt's
#   binaryen download (see scripts/bootstrap-wasm-crates.sh) and costs ~4min
#   of cargo compilation. When a task genuinely needs a locally built crate,
#   ask for it declaratively with `pnpm build:crates` (or run
#   `scripts/bootstrap-wasm-crates.sh` first on a cold sandbox).
# - `--continue=always`: without it, one package's build failure aborts the
#   whole turbo run and leaves every other, unrelated package unbuilt too.
pnpm build --continue=always || true

# apps/www's build regenerates src/routeTree.gen.ts via
# @tanstack/router-plugin's codegen, whose output format (quote style,
# import order) has drifted from what's committed as the plugin version
# floats on its ^ range. It's fully derived from src/routes/** - discard
# any diff so the build doesn't leave every session starting dirty.
git -C "$CLAUDE_PROJECT_DIR" checkout -- apps/www/src/routeTree.gen.ts 2>/dev/null || true
