import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import Project from '@canopycanopycanopy/b-ber-templates/Project'
import fs from 'fs-extra'
import uglifyJS from 'uglify-js'
import { dist, env, src, srcDir } from '../context'

// The minifier is an implementation detail, so its options are b-ber's.
// config.yml's `uglify_options` could change them until TASK-183; no GitLab
// project did
const UGLIFY_OPTIONS = {
  compress: {
    // eslint-disable-next-line camelcase
    dead_code: true,
    conditionals: true,
    booleans: true,
  },
}

const uglify = (contents: string) => {
  const result = uglifyJS.minify(contents, UGLIFY_OPTIONS)
  if (result.error) throw result.error
  if (result.warnings) log.warn(result.warnings)
  return result.code
}

// One of the build's scripts: a file in `_javascripts`, or one of b-ber's
// defaults, which has its `content`
interface Script {
  name: string
  content?: string
}

const read = (ctx: BuildContext, { name, content }: Script): string =>
  content ?? fs.readFileSync(path.resolve(src(ctx).javascripts(name)), 'utf8')

// The project's scripts: each `.js` file in `_javascripts`, and any of the
// scripts `bber new` scaffolds (`application.js`, from b-ber-templates) that
// the project does not have. A build wrote those into the project until
// TASK-170, so a project without one built with it, and still does: the
// output is the same. A project with no `_javascripts` has only those
const projectScripts = (ctx: BuildContext): Script[] => {
  const dir = src(ctx).javascripts()
  const files: Script[] = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .filter((name) => path.extname(name) === '.js')
    .map((name) => ({ name }))
  const defaults: Script[] = Project.javascripts(path.resolve(srcDir(ctx)))
    .filter(({ absolutePath }) => !fs.existsSync(absolutePath))
    .map(({ absolutePath, content }) => ({
      name: path.basename(absolutePath),
      content,
    }))

  // In name order, where the directory listing put them when they were
  // written into the project
  return defaults.length
    ? [...files, ...defaults].sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      )
    : files
}

const optimized = (ctx: BuildContext, scripts: Script[]): Promise<void> => {
  const contents = scripts.map((script) => read(ctx, script)).join('')
  const js = uglify(contents)
  const { hash } = ctx
  const out = dist(ctx).javascripts(`${hash}.js`)

  return fs
    .writeFile(out, js)
    .then(() =>
      log.info(
        'scripts emit [%s]',
        `javascripts${path.sep}${path.basename(out)}`
      )
    )
}

const unoptimized = (ctx: BuildContext, scripts: Script[]) => {
  const promises = scripts.map((script) => {
    const output = dist(ctx).javascripts(script.name)
    const written =
      script.content === undefined
        ? fs.copy(src(ctx).javascripts(script.name), output)
        : fs.writeFile(output, script.content)
    return written.then(() =>
      log.info(
        'scripts emit [%s]',
        `javascripts${path.sep}${path.basename(output)}`
      )
    )
  })

  return Promise.all(promises)
}

const write = async (ctx: BuildContext) => {
  const scripts = projectScripts(ctx)
  await (env() === 'production' ? optimized : unoptimized)(ctx, scripts)
}

const ensureDir = (ctx: BuildContext) => fs.mkdirp(dist(ctx).javascripts())

const scripts = (ctx: BuildContext) =>
  ensureDir(ctx)
    .then(() => write(ctx))
    .catch((err) => {
      throw log.error(err)
    })

export default scripts
