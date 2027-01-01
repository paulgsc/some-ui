import { execFileSync } from "node:child_process"
import fs from "node:fs"
import { resolve } from "node:path"
import { createStylePlugins } from "@some-ui/styles/styles-build/dev-config"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import viteReact from "@vitejs/plugin-react"
import type { HtmlTagDescriptor, Plugin, UserConfig } from "vite"
import { defineConfig, loadEnv } from "vite"

import { RELEASE_MINIFY } from "./build.minify.ts"
import { offPathPublicFiles } from "./build.paths.ts"
import {
  buildAudiencePlugin,
  MOBILE_PROFILE,
  VIEWER_PROFILES,
} from "./build.profiles.ts"
import { moduleSideEffects } from "./build.treeshake.ts"
import {
  describeTarget,
  fileHostDevPlugin,
  isBlockedProxyPath,
  resolveFileHostTarget,
} from "./file-host.dev.ts"
import type { RenderedSite, SitePage } from "./src/landing/output.ts"
import {
  isSiteTemplate,
  MEDIA_PATH,
  SITE_BASE,
  SITE_FILE,
  SITE_MEDIA_DIR,
  SITE_TEMPLATES,
} from "./src/landing/output.ts"
import {
  OLD_WEBVIEW_PAGE,
  oldWebViewPage,
} from "./src/lib/old-webview/index.ts"
import styleContext from "./style.context.ts"

// The dev/preview counterpart of the /api/resume/ location in
// apps/www/nginx.https.conf, for the LAN /resume-build page. The container
// publishes no port, so in dev run the service on the host instead:
// `node packages/ui/resume/scripts/serve.mjs` (port 3100, or PORT).
const RESUME_PROXY_PATH = "/api/resume"
const resumeProxyTarget =
  process.env.RESUME_PROXY_TARGET || "http://127.0.0.1:3100"

// The same trick for the same reason, one port over: file_host (paulgsc/server)
// serves plain HTTP on 3000 and terminates no TLS, so an https:// page cannot
// fetch it directly - mixed content, blocked before the request leaves the
// page, and no amount of ALLOWED_ORIGINS on the server changes that. This is
// the study origin's only route to sessions and push subscriptions, since a
// service worker requires a secure context in the first place.
//
// Kept in step by hand with the location block in apps/www/nginx.https.conf
// and with FILE_HOST_PROXY_PATH in src/lib/file-host-config - changing it means
// changing all three.
//
// Where it points is file-host.dev.ts's call: paulgsc/server's `make dev` while
// it runs (it records its port when the container already holds 3000), the
// container otherwise, and FILE_HOST_PROXY_TARGET over both.
const FILE_HOST_PROXY_PATH = "/api/file-host"
const fileHost = resolveFileHostTarget()
const fileHostProxyTarget = fileHost.target

// honeycomb's sfx (see scripts/link-content-assets.js) is curated,
// gitignored, and only ever present if a developer symlinked it in on purpose
// - never auto-run on dev startup (see that script's header for why). Without
// it, requests like /sfx/correct.mp3 fall through vite's SPA history fallback
// and come back as index.html, which the browser reports as an opaque
// "Content-Type text/html is not supported" media error. Surface the actual
// cause loudly instead of leaving that to guess.
//
// hangul is deliberately not warned about: its absence is expected and
// legible in the UI on its own (a bundled demo pool), so a startup warning
// would fire on almost every checkout and mean nothing. Topik lessons are not
// a public/ asset at all any more - they come from file_host (#1048).
function warnMissingContentAssets(): Plugin {
  return {
    name: "warn-missing-content-assets",
    configureServer(): void {
      const missing = ["sfx"].filter(
        (name) => !fs.existsSync(resolve(import.meta.dirname, "public", name))
      )
      if (missing.length === 0) return
      // oxlint-disable-next-line no-console
      console.warn(
        `\n[www] public/${missing.join(", public/")} not found - honeycomb sound` +
          ` won't load. The browser will show a confusing` +
          ` "Content-Type text/html" media error instead of a 404.\n` +
          `  If you have the real files under packages/some-content/public/, run:\n` +
          `    pnpm run content:link\n` +
          `  Otherwise this is expected on a fresh checkout - those assets are` +
          ` curated and gitignored.\n`
      )
    },
  }
}

// The Android app carries sessions and nothing else (src/lib/app-surface), so
// its build leaves out the document entry below, which exists only for
// /resume.
const isMobileBuild = process.env.SOME_UI_PROFILE === MOBILE_PROFILE

// `pnpm build:fit` and `build:fit-phone`: build only a ui-fit page, with this
// config (tests/ui-fit/panel-page/main.tsx says why). `WWW_FIT_PAGE` picks
// the page; the panel page unless said.
const isFitHarnessBuild = process.env.WWW_FIT_HARNESS === "1"

const FIT_PAGES = {
  panel: "tests/ui-fit/panel-page/index.html",
  phone: "tests/ui-fit/phone-page/index.html",
} as const

const isFitPage = (page: string): page is keyof typeof FIT_PAGES =>
  Object.hasOwn(FIT_PAGES, page)

function fitPageEntry(): Record<string, string> {
  const page = process.env.WWW_FIT_PAGE ?? "panel"
  if (!isFitPage(page)) {
    throw new Error(
      `WWW_FIT_PAGE=${page} names no ui-fit page; one of ${Object.keys(FIT_PAGES).join(", ")}.`
    )
  }
  // The phone page mounts `apk` workspaces, which every other profile stubs
  // (`FIT_PHONE_PAGE`, build.profiles.ts).
  if (page === "phone" && process.env.SOME_UI_PROFILE !== MOBILE_PROFILE) {
    throw new Error(
      `The ui-fit phone page is built under SOME_UI_PROFILE=${MOBILE_PROFILE} only (pnpm --filter www build:fit-phone).`
    )
  }
  return {
    [`${page}-page`]: resolve(import.meta.dirname, FIT_PAGES[page]),
  }
}

// `pnpm build:stage`: the recording stage alone (stage/main.tsx), into
// out/stage, with its page at the output's root.
const isStageBuild = process.env.WWW_STAGE === "1"
// The Pages deployable: the public site's static pages (publicSite, below),
// and no app.
const isPagesSiteBuild = isPagesBuild() && !isFitHarnessBuild && !isStageBuild

function stageEntry(): Record<string, string> {
  const profile = process.env.SOME_UI_PROFILE
  if (profile !== undefined && profile !== "" && profile !== "lan") {
    throw new Error(
      `The recording stage is built under the lan profile only (SOME_UI_PROFILE=${profile}); pnpm --filter www build:stage.`
    )
  }
  return { stage: resolve(import.meta.dirname, "stage/index.html") }
}

// Vite writes an HTML entry at its path under the root (stage/index.html);
// the recorders' server answers every path with the output's index.html.
function stagePageAtRoot(): Plugin {
  let outDir = ""
  return {
    name: "stage-page-at-root",
    apply: "build",
    configResolved(config): void {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle(): void {
      fs.renameSync(
        resolve(outDir, "stage/index.html"),
        resolve(outDir, "index.html")
      )
      fs.rmdirSync(resolve(outDir, "stage"))
    },
  }
}

// What a profile's output carries from public/ that it never loads
// (build.paths.ts, `offPathPublicFiles`; the Android app's résumé PDFs are
// about as much as every other file it ships from public/ together). Vite
// copies public/ wholesale, with no filter of its own, and before the bundle
// is written, so they come out once the build is done.
function omitOffPathPublicFiles(offPath: ReadonlyArray<RegExp>): Plugin {
  let outDir = ""
  return {
    name: "omit-off-path-public-files",
    apply: "build",
    configResolved(config): void {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle(): void {
      for (const name of fs.readdirSync(outDir)) {
        if (offPath.some((file) => file.test(name))) {
          fs.rmSync(resolve(outDir, name))
        }
      }
    },
  }
}

// The GitHub Pages build has no backend and no operator-bound traffic by
// design (`VITE_STATIC_DATA`, `lib/data-mode`), and a static host cannot set
// response headers. A <meta> policy is the one place this build can say so in a
// form the browser enforces: with `connect-src 'self'`, a `fetch`, `WebSocket`
// or beacon to any other origin is blocked, so a later change that adds one
// fails loudly on the demo instead of quietly sending something somewhere.
//
// `connect-src` only: the Pages build already runs without any other policy,
// and widening this to `default-src` would take on the font, image and
// service-worker questions this change does not need to answer. The lan and
// Docker builds are not covered, on purpose: they reach `file_host` on another
// port of the same host (`lib/file-host-config`) and a music-overlay socket,
// neither of which `connect-src` can name without also blocking a learner's
// own choices. Those are checked by
// tests/local-mode/no-egress.spec.ts instead.
//
// LA5 (docs/learner-data-authority.md): this tag is the invariant; widening the
// policy, dropping the plugin or moving the tag out of `head-prepend` breaks it.
//
// Prepended, because a meta policy only governs what loads after it.
const PAGES_CONNECT_POLICY = "connect-src 'self'"

function pagesConnectPolicy(): Plugin {
  return {
    name: "pages-connect-policy",
    apply: "build",
    transformIndexHtml(): Array<HtmlTagDescriptor> {
      if (!VIEWER_PROFILES.includes(process.env.SOME_UI_PROFILE ?? ""))
        return []
      return [
        {
          tag: "meta",
          attrs: {
            "http-equiv": "Content-Security-Policy",
            content: PAGES_CONNECT_POLICY,
          },
          injectTo: "head-prepend",
        },
      ]
    },
  }
}

// The public site (PAGES, #3401; C1055): under the Pages profile the build's
// entries are the site's templates (`SITE_TEMPLATES`) and nothing of the
// app. Each template is written once for each page render-public-site.ts
// rendered from the résumé's data (`SITE_FILE`): the landing as index.html,
// the résumé's pages, the authorship record, and 404.html, which GitHub Pages
// serves for every other path. No template is written under its own name.
// Every other profile keeps the app at index.html and builds none of these.

function isPagesBuild(): boolean {
  return process.env.SOME_UI_PROFILE === "pages"
}

function isSitePage(value: unknown): value is SitePage {
  return (
    typeof value === "object" &&
    value !== null &&
    "file" in value &&
    typeof value.file === "string" &&
    "template" in value &&
    isSiteTemplate(value.template) &&
    "head" in value &&
    typeof value.head === "string" &&
    "body" in value &&
    typeof value.body === "string"
  )
}

/**
 * The pages render-public-site.ts rendered (the www build runs it before
 * vite). Read from a file rather than rendered here, so this config, which
 * every build loads, imports nothing of the résumé's: the recording stage's
 * walk (scripts/stage-packages.ts, RI3) reads its imports.
 */
function readSite(): RenderedSite {
  const file = resolve(import.meta.dirname, SITE_FILE)
  if (!fs.existsSync(file)) {
    throw new Error(
      `The Pages build needs the rendered site (${SITE_FILE}): tsx render-public-site.ts, which the www build runs first.`
    )
  }
  const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"))
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("pages" in parsed) ||
    !Array.isArray(parsed.pages) ||
    !parsed.pages.every(isSitePage) ||
    !("media" in parsed) ||
    !Array.isArray(parsed.media) ||
    !parsed.media.every((key): key is string => typeof key === "string")
  ) {
    throw new Error(`${SITE_FILE} is not the rendered site`)
  }
  return { pages: parsed.pages, media: parsed.media }
}

const HEAD_MARKER = "<!--site:head-->"
const BODY_MARKER = "<!--site:body-->"

function publicSite(): Plugin {
  let base = "/"
  return {
    name: "public-site",
    apply: "build",
    // After Vite's own HTML plugin has emitted every template, so their
    // stylesheet and script are already the hashed files Rollup writes.
    enforce: "post",
    configResolved(config): void {
      base = config.base
    },
    generateBundle(_options, bundle): void {
      const { pages, media } = readSite()
      // The media the pages show, from where render-public-site.ts found
      // them, under media/ (never committed, C1029).
      for (const key of media) {
        this.emitFile({
          type: "asset",
          fileName: `${MEDIA_PATH}${key}`,
          source: fs.readFileSync(
            resolve(import.meta.dirname, SITE_MEDIA_DIR, key)
          ),
        })
      }
      for (const [kind, source] of Object.entries(SITE_TEMPLATES)) {
        const template = bundle[source]
        if (template?.type !== "asset" || typeof template.source !== "string") {
          this.error(`the Pages build has no ${source}`)
        }
        delete bundle[source]
        const html = template.source
        for (const page of pages.filter((p) => p.template === kind)) {
          // A template that has lost a marker would ship the page blank.
          for (const [marker, fill] of [
            [HEAD_MARKER, page.head],
            [BODY_MARKER, page.body],
          ] as const) {
            if (fill !== "" && !html.includes(marker)) {
              this.error(`${source} has no ${marker} for ${page.file}`)
            }
          }
          // Functions, so a `$` in the résumé's text is written as it is.
          this.emitFile({
            type: "asset",
            fileName: page.file,
            source: html
              .replace(HEAD_MARKER, () => page.head)
              .replace(BODY_MARKER, () => page.body)
              .replaceAll(SITE_BASE, () => base),
          })
        }
      }
    },
  }
}

// Capacitor's errorPath for a WebView too old for the bundle (src/lib/old-webview).
function oldWebViewPageAsset(): Plugin {
  return {
    name: "old-webview-page",
    apply: "build",
    generateBundle(): void {
      this.emitFile({
        type: "asset",
        fileName: OLD_WEBVIEW_PAGE,
        source: oldWebViewPage(),
      })
    },
  }
}

/**
 * The commit this build is made from, which `/assurance` names as the copy
 * of the ledger it shows; empty where there is no git checkout (a Docker
 * build context), and the page then says the commit is not known.
 */
const buildCommit = (): string => git(["rev-parse", "HEAD"])

/**
 * When that commit was made, in UTC to the second: what orders two builds
 * where home shows them (#4345); empty where the commit is.
 */
function buildCommittedAt(): string {
  const at = Number(git(["show", "-s", "--format=%ct", "HEAD"]))
  return at > 0 ? new Date(at * 1000).toISOString().replace(".000Z", "Z") : ""
}

/** What git prints for `args`, or nothing where it can't answer. */
function git(args: ReadonlyArray<string>): string {
  try {
    return execFileSync("git", args, {
      cwd: import.meta.dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return ""
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }): UserConfig => ({
  // GitHub Pages serves this app under /<repo>/ instead of domain root;
  // Docker/nginx and local dev serve it at "/". Unset -> "/" for both.
  base: process.env.VITE_BASE_PATH || "/",
  // The recording stage loads nothing from public/ (favicons, the résumé
  // PDFs, the app's service worker), so its output carries none of it.
  ...(isStageBuild ? { publicDir: false as const } : {}),
  server: {
    // Loopback, plain HTTP: Caddy serves it to other devices as
    // dev.home.maishatu.com, HMR websocket included (docs/study-nudge.md,
    // "Secure context"); Android's dev loop uses `adb reverse`.
    host: "127.0.0.1",
    allowedHosts: ["dev.home.maishatu.com"],
    port: 5173,
    strictPort: true,
    // `vite preview` inherits this (its own `preview.proxy` defaults to
    // `server.proxy`), so both dev servers speak.
    proxy: {
      [RESUME_PROXY_PATH]: {
        target: resumeProxyTarget,
        changeOrigin: true,
        rewrite: (path): string =>
          path.replace(new RegExp(`^${RESUME_PROXY_PATH}`), ""),
      },
      [FILE_HOST_PROXY_PATH]: {
        target: fileHostProxyTarget,
        changeOrigin: true,
        // `false` answers 404 (and refuses a WebSocket upgrade the same
        // way). See `isBlockedProxyPath`.
        bypass: (req): false | undefined =>
          isBlockedProxyPath(req.url) ? false : undefined,
        rewrite: (path): string =>
          path.replace(new RegExp(`^${FILE_HOST_PROXY_PATH}`), ""),
        // Name the backend. Vite's bare "http proxy error: ECONNREFUSED" is the
        // exact message that gets read as a CORS problem and sends
        // someone to reconfigure a server that was already correct.
        configure: (proxy): void => {
          proxy.on("error", (error: Error & { code?: string }): void => {
            if (error.code !== "ECONNREFUSED") return
            // oxlint-disable-next-line no-console
            console.warn(
              `\n[www] nothing is listening on ${describeTarget(fileHost)} - file_host is down.\n` +
                `  Sessions and study reminders will fail; everything else works.\n` +
                `  Start it from paulgsc/server (it finds a free port beside the container):\n` +
                `    make dev\n` +
                `  (set FILE_HOST_PROXY_TARGET if it runs on another host.)\n`
            )
          })
        },
      },
    },
  },
  plugins: [
    // Which workspaces this build carries (build.profiles.ts). First, so it
    // redirects imports of the ones its profile leaves out to stubs before
    // the router plugin or vite's own resolver sees them.
    buildAudiencePlugin(),
    // Single Tailwind pass over www's declared graph (style.context.ts):
    // utilities + the shared design layer are generated exactly once, from an
    // explicit @source set, instead of once per package. See #636.
    ...createStylePlugins(styleContext, isPagesSiteBuild ? "pages" : "default"),
    tanstackRouter({
      autoCodeSplitting: true,
      // src/routes/ is the routing tree: every filename in it is a route
      // path. Tests live in a `__tests__/` directory per #1471, and this
      // ignores that directory - nothing else.
      //
      // It deliberately does NOT ignore `*.test.tsx` by name any more. That
      // is what it used to do, and it made the routes tree a comfortable
      // place to drop tests: `_dashboard.shell.test.tsx` parses as the route
      // /_dashboard/shell, and the pattern quietly swallowed it. Narrowing
      // this to the directory means a test file dropped back beside a route
      // shows up as a phantom route instead of disappearing - loud, which is
      // the point.
      routeFileIgnorePattern: String.raw`(^|/)__tests__(/|$)`,
    }),
    viteReact(),
    ...(command === "serve"
      ? [warnMissingContentAssets(), fileHostDevPlugin(fileHost)]
      : []),
    omitOffPathPublicFiles(offPathPublicFiles(process.env.SOME_UI_PROFILE)),
    pagesConnectPolicy(),
    ...(isMobileBuild ? [oldWebViewPageAsset()] : []),
    ...(isStageBuild ? [stagePageAtRoot()] : []),
    ...(isPagesSiteBuild ? [publicSite()] : []),
  ],
  // An http:// page skips the proxy and asks :3000 directly
  // (src/lib/file-host-config) - the container. While the proxy points
  // anywhere else (`make dev`, or FILE_HOST_PROXY_TARGET), send it through
  // the proxy too, so every page reaches the server the proxy names.
  // An explicit VITE_FILE_HOST_ENDPOINT still wins, from the shell or an
  // env file: Vite reads env files only after this config, so they are
  // loaded here to see one.
  define: {
    "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(buildCommit()),
    "import.meta.env.VITE_BUILD_COMMITTED_AT":
      JSON.stringify(buildCommittedAt()),
    // The public site's build (C1055, #3401): read inline by the web door
    // (src/lib/web-surface), as it reads VITE_DEVICE_BACKEND, so the Pages
    // bundle carries the authorship record and nothing else behind it.
    "import.meta.env.VITE_PAGES_SITE": JSON.stringify(
      isPagesSiteBuild ? "true" : ""
    ),
    // The phone's own surface, for the shell (routes/_dashboard.tsx): read
    // inline, as VITE_DEVICE_BACKEND is, so a web build drops the menu and
    // what it records with. The ui-fit phone page draws the same shell with
    // no device backend, so it can't be that flag.
    "import.meta.env.VITE_PHONE_BUILD": JSON.stringify(
      isMobileBuild ? "true" : ""
    ),
    ...(command === "serve" &&
    fileHost.source !== "container" &&
    !loadEnv(mode, import.meta.dirname, "VITE_").VITE_FILE_HOST_ENDPOINT
      ? {
          "import.meta.env.VITE_FILE_HOST_ENDPOINT": JSON.stringify(
            `${FILE_HOST_PROXY_PATH}/api/v1`
          ),
        }
      : {}),
  },
  resolve: {
    alias: [{ find: "@", replacement: resolve(import.meta.dirname, "./src") }],
    tsconfigPaths: true,
  },
  // The grammars `@some-ui/shared`'s code-tokens loads. Each is a plain
  // script that exports nothing, so the dev server's pre-bundle gives it no
  // default export while still importing it as CommonJS, and no page loads.
  // Served as they are, each runs against the global Prism its `./core` set.
  optimizeDeps: {
    exclude: [
      "prismjs/components/prism-c",
      "prismjs/components/prism-cpp",
      "prismjs/components/prism-rust",
      "prismjs/components/prism-typescript",
    ],
  },
  build: {
    // Enable rollup bundle analysis
    rolldownOptions: {
      // The fit and stage builds aside (above), one HTML entry, the app's.
      // The Pages build's entries are the public site's templates alone
      // (publicSite, above), and carry no app.
      input: isFitHarnessBuild
        ? fitPageEntry()
        : isStageBuild
          ? stageEntry()
          : isPagesSiteBuild
            ? Object.fromEntries(
                Object.entries(SITE_TEMPLATES).map(([kind, source]) => [
                  kind,
                  resolve(import.meta.dirname, source),
                ])
              )
            : { main: resolve(import.meta.dirname, "index.html") },
      // No `output.manualChunks`. The hand-rolled version here matched with
      // `id.includes(pkg)` — a substring test against the full module path —
      // which under pnpm matches far more than the package named. pnpm
      // encodes peer deps in the virtual-store directory name
      // (`framer-motion@11.15.0_react-dom@19.0.0_react@19.0.0__react@19.0.0`),
      // so `includes("react")` swept up *every* package declaring react as a
      // peer: lucide-react, framer-motion/motion-dom, all of @tanstack,
      // cmdk, sonner, zustand. Those landed in one `react-vendor` chunk that
      // index.html then `modulepreload`ed, so the landing page eagerly
      // fetched ~190 KB gzip of which Lighthouse measured 56% unused —
      // undoing the route splitting `autoCodeSplitting: true` had just done.
      // Letting Rolldown chunk from the real import graph cut critical-path
      // JS from ~340 KB to ~161 KB gzip and moved FCP 3.3s -> 2.3s. Reach
      // for `output.codeSplitting` (Rolldown's grouping API) if this ever
      // needs manual grouping again — and match on package *boundaries*,
      // not substrings of the resolved path.
      // Production builds strip console calls (build.minify.ts).
      output: { minify: RELEASE_MINIFY },
      // Tree shaking options
      treeshake: {
        // Every module but those build.treeshake.ts lists is treated as
        // side-effect free, so an import that binds nothing
        // (`import "@some-ui/x/register"`) is dropped from the bundle along
        // with whatever that module does at load time, unless it is listed
        // there (VS1, #3121: the viewer's storage was dropped this way).
        // This overrides the `sideEffects` field of every workspace
        // package's manifest for JS.
        //
        // It does NOT drop stylesheets (#1458, measured on Vite 8 /
        // Rolldown): with `import "@some-ui/auth/style.css"` added to a
        // route and a marker rule appended to that file, the marker shipped
        // in www's CSS both with this setting and without it — Vite's CSS
        // pipeline keeps CSS modules regardless. So the 22 packages/ui
        // manifests that declare `sideEffects: ["*.css"]` are not being
        // overridden here; www imports no package CSS today anyway
        // (src/index.css runs one Tailwind pass over style.context.ts).
        moduleSideEffects,
        // Custom tree shaking for your authored packages
        propertyReadSideEffects: false,
        // Enable pure annotation checking
        annotations: true,
      },
    },
    // reportCompressedSize gzips every chunk only to print a column (#1449).
    reportCompressedSize: false,
    // Vite 8's default minifier (oxc), not terser: terser's renderChunk was
    // most of the plugin time in every build (#1449). `drop_console` moves
    // with it as oxc's `dropConsole` — set through `rolldownOptions.output`
    // above, which Vite spreads over its own `minify: true`.
    minify: "oxc",
    // Chunk size warnings
    chunkSizeWarningLimit: 1000,
  },
}))
