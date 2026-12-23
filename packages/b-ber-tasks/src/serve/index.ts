import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import {
  type BuildContext,
  createBuildContext,
  loadProject,
  type Project,
} from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import { create } from 'browser-sync' // eslint-disable-line import/no-unresolved
import debounce from 'lodash/debounce'
import { distDir, srcDir } from '../context'
import { buildTargets } from '../run'

type BrowserSync = ReturnType<typeof create>

const port = 4000
const debounceSpeed = 500

// Each rebuild is a run of its own, as `bber build` runs one: prepared, with
// a new context, and staged, so that nothing a build collects (figures,
// footnotes, the spine's additions) carries over to the next, and the server
// goes on serving the last good build while it runs, or when it fails. The
// URLs are the server's
const rebuild = (project: Project, target: string, url: string) => () =>
  buildTargets(project, [target], {
    configure: (ctx) => {
      ctx.config.web.url = '/'
      ctx.config.reader.url = url
    },
  })

// Browsersync's own `files` option takes exactly this {match, fn} shape, so the
// watch does not need a plugin. It used to be nested inside bs-html-injector's
// options; that worked, but the plugin was only ever carrying the config — its
// actual job, diffing and injecting HTML, was redundant against the full reload
// `fn` already performs. Removing it drops the abandoned `request` and `xmldom`
// packages, whose advisories can never be patched.
//
// Worked out from the project's source directory. They used to be fixed at
// `_project/` when the module was imported
const watchFiles = (ctx: BuildContext, reload: () => unknown) => [
  {
    match: [
      path.resolve(srcDir(ctx), '**', '*.scss'),
      path.resolve(srcDir(ctx), '**', '*.js'),
      path.resolve(srcDir(ctx), '**', '*.md'),
    ],
    fn: debounce(() => reload(), debounceSpeed, {
      leading: false,
      trailing: true,
    }),
  },
]

const browserSyncMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void
) => {
  // Set headers for XHTML files to allow document.write
  if (/\.xhtml$/.test(req.url ?? '')) {
    res.setHeader('Content-Type', 'text/html; charset=UTF-8')
  }

  next()
}

// Serves the build's own directory, which config.yml's `dist` names. It used to
// be `project-<build>` whatever `dist` said.
//
// Browsersync listens on every interface unless told otherwise, so the build,
// and its control panel on port 3001, were open to the whole network even
// without `--external`. Only `--external` does that now (TASK-192)
const init = (
  browserSync: BrowserSync,
  ctx: BuildContext,
  reload: () => unknown,
  external: boolean
) =>
  new Promise<void>((resolve) => {
    const options = {
      port,
      ...(external ? {} : { listen: 'localhost' }),
      open: false, // Opens browser programatically below
      // reloadDelay: 2000
      // reloadDebounce: 2000
      // reloadThrottle: 2000
      server: {
        baseDir: path.resolve(distDir(ctx)),
        middleware: [browserSyncMiddleware],
      },
      files: watchFiles(ctx, reload),
    }

    browserSync.init(options, () => resolve())
  })

// Browsersync's public API cannot change `open` after init, or open a browser
// on demand. These internals can; its types do not describe them
interface BrowserSyncInternals {
  instance: {
    options: unknown
    setOption(name: string, value: unknown): void
    utils: {
      openBrowser(url: string, options: unknown, instance: unknown): void
    }
  }
}

const serve = async ({
  build: buildOption,
  external,
}: {
  build?: string
  external?: boolean
}) => {
  const location = external ? 'external' : 'local'
  const target = buildOption || 'reader'
  // Here, where the default is known. The command printed it from its
  // argument, so `bber serve` alone said `b-ber-undefined` (#743)
  log.notice(`Serving [b-ber-${target}]`)
  const project = loadProject(process.cwd())
  const browserSync = create()

  // The first build needs the server's URL, so the watch starts before there
  // is anything to rebuild with
  let update: () => Promise<void> = async () => {}
  const reload = () => update().then(() => browserSync.reload())

  await init(
    browserSync,
    createBuildContext(project, target),
    reload,
    Boolean(external)
  )

  const url = browserSync.getOption('urls').get(location)

  update = rebuild(project, target, url)

  await update()

  // Update the location in the config object so that a call can be made
  // to openBrowser once the project has been built
  const bs = browserSync as unknown as BrowserSyncInternals
  bs.instance.setOption('open', location)
  bs.instance.utils.openBrowser(url, bs.instance.options, bs.instance)
}

export default serve
