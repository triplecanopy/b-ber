// What the tasks read from the build they run in. Every task takes the
// build's context as its first argument and reads the project, the target and
// the config from it (TASK-165), and passes the library code it calls what
// that reads (TASK-173).

import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'

const SRC_DIR_IMAGES = '_images'
const SRC_DIR_MARKDOWN = '_markdown'
const SRC_DIR_STYLESHEETS = '_stylesheets'
const SRC_DIR_JAVASCRIPTS = '_javascripts'
const SRC_DIR_FONTS = '_fonts'
const SRC_DIR_MEDIA = '_media'

const DIST_DIR_OPS = 'OPS'
const DIST_DIR_TEXT = 'text'
const DIST_DIR_IMAGES = 'images'
const DIST_DIR_STYLESHEETS = 'stylesheets'
const DIST_DIR_JAVASCRIPTS = 'javascripts'
const DIST_DIR_FONTS = 'fonts'
const DIST_DIR_MEDIA = 'media'

type PathFn = (...args: string[]) => string

// What reading the project needs, which every build's context has. The run's
// prepare step, which no target's build owns, makes one of its own
export type ProjectContext = Pick<BuildContext, 'project' | 'config'>

// The project's source directory, config.yml's `src`
export const srcDir = (ctx: ProjectContext): string => ctx.config.src

// The directory the target's build writes: `<dist>/<target>` (TASK-169), or
// its staged copy under `<dist>/.work/` (TASK-166)
export const distDir = (ctx: BuildContext): string => ctx.settings.dist

// Where the target's packaged file is written: the target's output directory,
// or the staging directory, from which it is moved there (TASK-166, TASK-169)
export const packageDir = (ctx: BuildContext): string => ctx.settings.packages

// The project's source directories, and the target's output directories
export const src = (
  ctx: ProjectContext
): Record<
  | 'root'
  | 'images'
  | 'markdown'
  | 'stylesheets'
  | 'javascripts'
  | 'fonts'
  | 'media',
  PathFn
> => {
  const root = srcDir(ctx)
  return {
    root: (...args) => path.join(root, ...args),
    images: (...args) => path.join(root, SRC_DIR_IMAGES, ...args),
    markdown: (...args) => path.join(root, SRC_DIR_MARKDOWN, ...args),
    stylesheets: (...args) => path.join(root, SRC_DIR_STYLESHEETS, ...args),
    javascripts: (...args) => path.join(root, SRC_DIR_JAVASCRIPTS, ...args),
    fonts: (...args) => path.join(root, SRC_DIR_FONTS, ...args),
    media: (...args) => path.join(root, SRC_DIR_MEDIA, ...args),
  }
}

type DistPaths = Record<
  | 'root'
  | 'ops'
  | 'text'
  | 'images'
  | 'stylesheets'
  | 'javascripts'
  | 'fonts'
  | 'media',
  PathFn
>

const distPaths = (root: string): DistPaths => {
  const ops = (...args: string[]) => path.join(root, DIST_DIR_OPS, ...args)
  return {
    root: (...args) => path.join(root, ...args),
    ops,
    text: (...args) => ops(DIST_DIR_TEXT, ...args),
    images: (...args) => ops(DIST_DIR_IMAGES, ...args),
    stylesheets: (...args) => ops(DIST_DIR_STYLESHEETS, ...args),
    javascripts: (...args) => ops(DIST_DIR_JAVASCRIPTS, ...args),
    fonts: (...args) => ops(DIST_DIR_FONTS, ...args),
    media: (...args) => ops(DIST_DIR_MEDIA, ...args),
  }
}

// The directories the target's build writes
export const dist = (ctx: BuildContext): DistPaths => distPaths(distDir(ctx))

// The same directories where they will be once the build is in place: for a
// staged build, `<dist>/<target>` rather than its staging copy. For output
// that names its own files by path, which must not name the staging
// directory: xml's document refers to the build's images by their absolute
// paths
export const published = (ctx: BuildContext): DistPaths =>
  distPaths(ctx.settings.staging?.dist ?? distDir(ctx))

// `development` unless NODE_ENV says otherwise
export const env = (): string => process.env.NODE_ENV || 'development'

// b-ber-lib's version, which the OPF's generator and a generated cover print.
// Its package.json is beside the directory of its
// entry point, `dist/` when built (`src/` under Jest)
export const libVersion = (): string =>
  fs.readJSONSync(
    path.join(
      path.dirname(require.resolve('@canopycanopycanopy/b-ber-lib')),
      '..',
      'package.json'
    )
  ).version as string

// The value of one term of metadata.yml, as b-ber-lib's `getBookMetadata`
// gives it: the empty string, with a warning, when it is missing
export const bookMetadata = (ctx: ProjectContext, term: string): string => {
  const entry = ctx.project.metadata.json().find((item) => item.term === term)
  if (entry?.value) return entry.value
  log.warn(`Could not find metadata value for ${term}`)
  return ''
}
