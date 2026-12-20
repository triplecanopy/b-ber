import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import autoprefixer from 'autoprefixer'
import browserslist from 'browserslist'
import fs from 'fs-extra'
import postcss from 'postcss'
import dartSass from 'sass'
import { dist, env, src } from '../context'

// dart-sass writes its warnings straight to stderr, where they bury the
// build's own output: a build of either bundled theme prints dozens of
// deprecation warnings that only b-ber can act on. Deprecations, and the
// count of those dart-sass leaves out, go to the verbose output; a `@warn` in
// a stylesheet is a warning
const OMITTED_DEPRECATIONS = /repetitive deprecation warnings omitted/

const sassLogger = {
  warn(message: string, { deprecation }: { deprecation: boolean }) {
    if (deprecation || OMITTED_DEPRECATIONS.test(message)) {
      log.info('sass deprecation: %s', message)
    } else {
      log.warn('sass %s', message)
    }
  },
  debug(message: string) {
    log.info('sass %s', message)
  },
}

// The directories beside a theme's entry that hold assets its stylesheet
// references. The sass step copies them into the build
const ASSET_DIRNAMES = ['fonts', 'images']

// b-ber's browsers, for a project with no browserslist config of its own
const DEFAULT_BROWSERS = ['defaults', '> 1%', 'not dead', 'not IE 11']

// The project's browserslist config, where every tool that targets browsers
// looks for it (`.browserslistrc`, or `browserslist` in package.json), read
// when the task runs. config.yml's `autoprefixer_options` chose until
// TASK-183; no GitLab project had a list of its own. `flexbox: 'no-2009'` is
// b-ber's
const autoprefixerOptions = () => ({
  overrideBrowserslist:
    browserslist.loadConfig({ path: process.cwd() }) ?? DEFAULT_BROWSERS,
  flexbox: 'no-2009' as const,
})

// Check to see if there's an `application.scss` in `_stylesheets`, and if so
// load that; else verify that a theme is selected in `config`, and that the
// theme's `application.scss` exists, then load that; else write a blank file.
const createSCSSString = (ctx: BuildContext) => {
  const chunks = []
  const { theme } = ctx.project
  const themeName = theme.name

  const themeSettingsPath = src(ctx).stylesheets(themeName, '_settings.scss')
  const themeOverridesPath = src(ctx).stylesheets(themeName, '_overrides.scss')
  const themeStylesPath = theme.entry

  // load user-defined variables
  if (fs.existsSync(themeSettingsPath)) {
    const variableOverrides = fs.readFileSync(themeSettingsPath)
    log.info(`sass use overrides [${path.basename(themeSettingsPath)}]`)
    log.info('sass prepend overrides')
    chunks.push(variableOverrides)
  }

  // load theme styles
  if (fs.existsSync(themeStylesPath)) {
    const themeStyles = fs.readFileSync(themeStylesPath)
    log.info(`sass attempt build with [${themeName}] theme`)
    chunks.push(themeStyles)
  }

  // load user-defined styles
  if (fs.existsSync(themeOverridesPath)) {
    const styleOverrides = fs.readFileSync(themeOverridesPath)
    log.info(
      `sass use user-defined styles [${path.basename(themeOverridesPath)}]`
    )
    log.info('sass append user-defined styles')
    chunks.push(styleOverrides)
  }

  if (chunks.length < 1) throw log.error('No readable stylesheets were found')

  return Buffer.concat(chunks)
}

// make sure the compiled output dir exists
const ensureCSSDir = (ctx: BuildContext) => fs.mkdirp(dist(ctx).stylesheets())

// Copies the theme's `fonts/` and `images/` (the directories beside its
// entry) into the build, where its stylesheet finds them:
//
// my-theme/fonts/my-font.ttf    -> OPS/fonts/my-font.ttf
// my-theme/images/my-image.jpg  -> OPS/images/my-image.jpg
//
// A file the project has in `_fonts/` or `_images/` under the same name wins:
// it is left for the `copy` step, which copies the project's own. Dotfiles
// are left out, as `copy` leaves them out.
//
// They were copied into the project's `_fonts/` and `_images/`, for `copy`
// to take from there, until TASK-170: a build writes nothing to the
// project. `bber theme set` still copies them there
const copyThemeAssets = (ctx: BuildContext) => {
  const { theme } = ctx.project

  const promises = ASSET_DIRNAMES.map(async (dirname) => {
    const themePath = path.resolve(path.dirname(theme.entry), dirname)
    const projectPath = path.resolve(src(ctx).root(`_${dirname}`))
    const buildPath = dist(ctx).ops(dirname)

    try {
      if (!(await fs.lstat(themePath)).isDirectory()) return
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return
      throw new Error(
        `There was a problem copying [${themePath}] to [${buildPath}]`
      )
    }

    // Whether the project has its own file at the same place
    const inProject = (file: string) =>
      fs.existsSync(path.join(projectPath, path.relative(themePath, file)))

    await fs.copy(themePath, buildPath, {
      overwrite: false,
      errorOnExist: false,
      filter: (file: string) =>
        file === themePath ||
        (path.basename(file).charAt(0) !== '.' &&
          (fs.statSync(file).isDirectory() || !inProject(file))),
    })
  })

  return Promise.all(promises)
}

function resolveImportedModule(ctx: BuildContext, importPath: string) {
  // Remove preceeding tilde
  const trimmedImportPath = importPath.slice(1)

  // Get the import path as an array
  let importTree = trimmedImportPath.split(path.sep)

  // Remove empty entries caused by leading/trailing slashes
  importTree = importTree.filter(Boolean)

  // Define both the scope and the name - the scope will be
  // used to resolve the import and get the necessary path, the
  // name will be used to construct the final file path
  let moduleScope = ''
  let moduleName = importTree.shift()!

  // Allow scoped packages
  if (moduleName[0] === '@') {
    moduleScope = moduleName
    moduleName = importTree.shift()!
  }

  // @foo/bar | foo
  const moduleNameWithScope = path.join(moduleScope, moduleName)

  // Get the module
  const modulePath = require.resolve(moduleNameWithScope, {
    paths: [path.join(path.dirname(ctx.project.theme.entry))],
  })

  // No path was provided, return the imported node module
  if (!importTree.length) return modulePath

  // User is importing a specific file, find it and return its location. Remove
  // the modules scope from the name when finding the path
  const moduleIndex = modulePath.indexOf(moduleName) + moduleName.length
  const packagePath = modulePath.slice(0, moduleIndex)
  const importedModule = path.join(packagePath, ...importTree)

  return importedModule
}

const renderCSS = (
  ctx: BuildContext,
  scssString: Buffer
): Promise<{ css: Buffer }> =>
  new Promise((resolve) => {
    const { theme } = ctx.project
    dartSass.render(
      {
        // Importer allows use of '~' to denote node_modules directory in SCSS files
        importer: (url, _file, done) => {
          const file = url[0] === '~' ? resolveImportedModule(ctx, url) : url

          return done({ file })
        },

        // Add build vars at runtime with the SCSS buffer (which is transformed
        // to string in the backticks)
        // `$build` is the target's name, one of the four places a project
        // sees it (TASK-160)
        data: `$build: "${ctx.target.name}";${scssString}`,

        includePaths: [
          src(ctx).stylesheets(),
          path.dirname(theme.entry),
          path.dirname(path.dirname(theme.entry)),
        ],
        outputStyle: env() === 'production' ? 'compressed' : 'expanded',
        logger: sassLogger,
        // @ts-expect-error `errLogToConsole` is a node-sass option, which
        // dart-sass ignores. Kept so this change is types-only; it can go
        errLogToConsole: true,
      },
      (err, result) => {
        if (err) throw err
        resolve(result as { css: Buffer })
      }
    )
  })

const applyPostProcessing = (ctx: BuildContext, { css }: { css: Buffer }) =>
  postcss(autoprefixer(autoprefixerOptions())).process(css, {
    from: undefined,
  })

const writeCSSFile = (ctx: BuildContext, { css }: { css: string }) => {
  const fileName =
    env() === 'production' ? `${ctx.hash}.css` : 'application.css'

  return fs.writeFile(dist(ctx).stylesheets(fileName), css)
}

const sass = (ctx: BuildContext) =>
  ensureCSSDir(ctx)
    .then(() => copyThemeAssets(ctx))
    .then(() => createSCSSString(ctx))
    .then((scss) => renderCSS(ctx, scss))
    .then((result) => applyPostProcessing(ctx, result))
    .then((result) => writeCSSFile(ctx, result))
    .catch((err) => {
      throw log.error(err)
    })

export default sass
