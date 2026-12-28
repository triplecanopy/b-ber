/* eslint-disable global-require, import/no-dynamic-require */

// Reading a project from disk, explicitly, for a build (`loadProject`) or a
// command that edits the project (`readConfig`). b-ber-lib's `State` used to
// do all of this in its constructor, when it was imported (TASK-163,
// TASK-173).

import crypto from 'node:crypto'
import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import isEqual from 'lodash/isEqual'
import mime from 'mime-types'
import {
  migrateConfig,
  migrateNavigation,
  type TargetNavigationFile,
} from './ConfigMigration'
import {
  type Config,
  type ConfigFile,
  checkConfig,
  resolveConfig,
} from './ConfigSchema'
import type GuideItem from './GuideItem'
import Spine from './Spine'
import type SpineItem from './SpineItem'
import { targets } from './Target'
import { builtInThemes, THEMES_DIRECTORY, type ThemeModule } from './themes'
import Yaml, { type MetadataEntry } from './Yaml'
import YamlAdaptor from './YamlAdaptor'

// One entry of media.yml, which maps a media ID to a directive for each build
export interface MediaEntry {
  // The directive the `media` directive is replaced with, e.g. `vimeo`
  type: string
  caption?: string
  // The replacement directive's attributes
  [attribute: string]: unknown
}

// The rendered footnotes of one file, from b-ber-markdown's footnotes grammar
export interface FootnotesEntry {
  fileName: string
  title: string
  notes: string
}

// One build's settings and the collections its tasks fill, from
// `readBuildSettings`
export interface BuildSettings {
  src: string
  // The directory the build writes its tree to: `<dist>/<target>`, or
  // `<target>` in the staging directory when the build is staged
  dist: string
  // Where the build writes its packaged file (`<identifier>.epub`, `.mobi`,
  // `.pdf`, xml's `<identifier>.xml`): the staging directory when the build is
  // staged, beside its tree; otherwise the target's output directory
  packages: string
  // Set when the build is staged: it writes everything into `dir`, and b-ber-
  // tasks moves it to `dist` and `packages` once it succeeds (TASK-166)
  staging?: Staging
  // The build's section of config.yml, merged over the base config later
  config: Record<string, unknown>
  guide: GuideItem[]
  spine: Spine
  // The nested navigation, `spine.nested`
  toc: SpineItem[]
  // b-ber-templates' FigureData. Not typed here because b-ber-templates
  // depends on this package
  figures: unknown[]
  footnotes: FootnotesEntry[]
  // URLs of media the project embeds from elsewhere
  remoteAssets: string[]
  // The pages b-ber-tasks' `loi` task generates for each figure
  loi: SpineItem[]
}

// A staged build's directory, and where its output goes when it succeeds
export interface Staging {
  // `<dist>/.work/<target>-<run>/`. It holds the tree, `<dir>/<target>/`,
  // and the packaged file beside it
  dir: string
  // The target's output directory, `<dist>/<target>`, which b-ber-tasks'
  // `publish` replaces: with the tree, or for epub, mobi and pdf with only
  // the packaged file when there is one (TASK-169)
  dist: string
  // Where the packaged file goes: the same directory
  packages: string
}

export type Metadata = Yaml<MetadataEntry[]>
export type MediaMap = Record<string, Record<string, MediaEntry>>

// The navigation file a target reads when config.yml names none
const DEFAULT_NAVIGATION = 'toc.yml'

export const randomHash = (): string => crypto.randomBytes(20).toString('hex')

// A stand-in until a project's metadata.yml is read; it mocks the YAML API
export const emptyMetadata = (): Metadata =>
  ({ json: () => [{}] }) as unknown as Metadata

// Migrates and checks a config file's contents, reports what it finds, and
// returns what is valid. `source` names the file in the messages. A key in
// the wrong place, or one b-ber does not know, is a warning and is left out;
// a value of the wrong kind stops the build. `warn: false` keeps the
// warnings back, for a second read of a file that has been reported once
export function parseConfig(
  raw: unknown,
  source: string,
  { warn = true }: { warn?: boolean } = {}
): ConfigFile {
  const { config: migrated, warnings } = migrateConfig(raw)
  const { config, issues } = checkConfig(migrated)

  const errors: string[] = []
  for (const { level, message } of issues) {
    if (level === 'error') errors.push(`${source}: ${message}`)
  }
  if (warn) {
    for (const warning of warnings) log.warn(`${source}: ${warning}`)
    for (const { level, message } of issues) {
      if (level === 'warning') log.warn(`${source}: ${message}`)
    }
  }
  if (errors.length) throw log.error(errors.join('\n'))

  return config
}

// config.yml, checked, without the defaults or any override. A project with
// no config.yml has none
export function readConfig(
  root: string = process.cwd(),
  options: { warn?: boolean } = {}
): ConfigFile {
  const file = path.join(root, 'config.yml')
  if (!fs.existsSync(file)) return {}

  // Not strict: config.yml is checked against ConfigSchema's declaration
  const yaml = new Yaml('config', false)
  yaml.load(file)
  return parseConfig(yaml.json(), 'config.yml', options)
}

// Whether two navigation files list the same thing. A file that cannot be
// read or parsed is the build's to report, not this comparison's
function sameNavigation(a: string, b: string): boolean {
  try {
    const textA = fs.readFileSync(a, 'utf8')
    const textB = fs.readFileSync(b, 'utf8')
    return (
      textA === textB ||
      isEqual(YamlAdaptor.parse(textA), YamlAdaptor.parse(textB))
    )
  } catch {
    return false
  }
}

// The `<target>.yml` files in the source directory, each compared with
// `toc.yml`
function findTargetNavigation(
  src: string
): Record<string, TargetNavigationFile> {
  const toc = path.resolve(src, 'toc.yml')
  return Object.fromEntries(
    Object.keys(targets)
      .map((target): [string, string] => [
        target,
        path.resolve(src, `${target}.yml`),
      ])
      .filter(([, file]) => fs.existsSync(file))
      .map(([target, file]) => [
        target,
        { sameAsToc: sameNavigation(file, toc) },
      ])
  )
}

// config.yml with each `<target>.yml` that a target still reads by its name
// named in that target's section, as `navigation` (TASK-172), and a warning
// for each such file. `src` is the source directory, as config.yml and the
// overrides resolve it
export function readNavigation(
  config: ConfigFile,
  overrides: ConfigFile,
  src: string,
  { warn = true }: { warn?: boolean } = {}
): ConfigFile {
  // The source directory as the author knows it: relative to the project,
  // unless it is outside it
  const dir = path.relative(process.cwd(), path.resolve(src))
  const migrated = migrateNavigation(
    config as Record<string, unknown>,
    overrides as Record<string, unknown>,
    findTargetNavigation(src),
    dir.startsWith('..') || path.isAbsolute(dir) ? path.resolve(src) : dir
  )
  if (warn) for (const warning of migrated.warnings) log.warn(warning)
  return migrated.config as ConfigFile
}

export function readMetadata(src: string): Metadata {
  const file = path.resolve(src, 'metadata.yml')
  if (!fs.existsSync(file)) return emptyMetadata()

  const metadata: Metadata = new Yaml<MetadataEntry[]>('metadata')
  metadata.load(file)
  return metadata
}

export function readMedia(src: string): MediaMap {
  const file = path.resolve(src, 'media.yml')
  if (!fs.existsSync(file)) return {}

  const media = new Yaml<MediaMap>('media')
  media.load(file)
  return media.json()
}

// The audio and video files in `_media`, none when there is no `_media`.
// Reading a project writes nothing to it; this created the directory until
// TASK-170
export function readAudioVideo(src: string): {
  audio: string[]
  video: string[]
} {
  const mediaPath = path.resolve(src, '_media')
  const files = fs.existsSync(mediaPath) ? fs.readdirSync(mediaPath) : []
  const of = (kind: RegExp) =>
    files.filter((a) => kind.test(mime.lookup(a) as string))
  return { video: of(/^video/), audio: of(/^audio/) }
}

// The project's theme: a built-in one, or one `require`d from the project's
// themes directory or node_modules, falling back to b-ber-theme-serif
export function readTheme(config: Config): ThemeModule {
  const themes = builtInThemes()
  // Searched whether or not it exists. Reading a project writes nothing to
  // it; this created the directory until TASK-170
  const userThemesPath = path.resolve(THEMES_DIRECTORY)

  // Add modules path that references the current b-ber project's theme dir
  module.paths.push(userThemesPath)

  const cwdArr = process.cwd().split('/')
  const modulePaths = new Set([...module.paths])

  // Add modules paths that reference the current b-ber project
  do {
    const cwdPath = `${cwdArr.join('/')}/node_modules`
    if (modulePaths.has(cwdPath)) continue
    module.paths.push(cwdPath)
  } while (cwdArr.pop())

  const themeName = config.theme

  if (themes[themeName]) {
    log.info(`Loaded theme [${themeName}]`)
    return themes[themeName]
  }

  // Possibly a user defined theme, or one installed with npm
  try {
    const theme = require(themeName) as ThemeModule
    log.info(`Loaded theme [${themeName}]`)
    return theme
  } catch (err) {
    log.warn(`There was an error during require [${themeName}]`)
    log.warn('Using default theme [b-ber-theme-serif]')
    log.warn((err as Error).message)
    return themes['b-ber-theme-serif']
  }
}

// The directory a run's intermediates go in: the staged builds and what the
// run prepares for every target (the generated cover). Under `dist`, which
// after TASK-169 holds every target's output too
export const WORK_DIRECTORY = '.work'

// Where `target`'s output goes: `<dist>/<target>`, which the target owns
// (TASK-169). It was `<dist>-<target>`, beside `dist`, with the packaged
// file in the working directory
export const outputDirectory = (dist: string, target: string): string =>
  path.join(dist, target)

export const workDirectory = (dist: string): string =>
  path.join(dist, WORK_DIRECTORY)

// Where a staged build of `target` in `run` writes. Kept relative when
// `dist` is: the reader task joins its paths onto the working directory
export const stagingDirectory = (
  dist: string,
  target: string,
  run: string
): string => path.join(workDirectory(dist), `${target}-${run}`)

// One target's settings and the collections its tasks fill. `section` is the
// target's section of config.yml. With `run`, the build is staged: it writes
// into its own directory under `<dist>/.work/`, and its output is moved into
// place only once it has succeeded
export function readBuildSettings(
  config: Config,
  type: string,
  section: unknown = {},
  run?: string
): BuildSettings {
  const { src, dist } = config
  const projectDir = path.resolve(src)

  if (!fs.existsSync(projectDir))
    throw log.error(`Project directory [${projectDir}] does not exist`)

  // The target's navigation file, `toc.yml` unless config.yml names another
  // (TASK-172). A missing `toc.yml` reads as empty, so the spine is every
  // Markdown file (`Spine`); a build created it empty until TASK-170. A file
  // the config names has to exist
  const navigationConfigFile = path.resolve(src, config.navigation)
  if (
    !fs.existsSync(navigationConfigFile) &&
    path.normalize(config.navigation) !== DEFAULT_NAVIGATION
  )
    throw log.error(
      `The ${type} build's navigation file [${path.join(src, config.navigation)}] does not exist. \`navigation\` in config.yml names it`
    )

  // Every target owns one directory under `dist`, and puts its packaged file
  // there too (TASK-169)
  const output = outputDirectory(dist, type)
  const staging = run
    ? { dir: stagingDirectory(dist, type, run), dist: output, packages: output }
    : undefined
  const buildDist = staging ? path.join(staging.dir, type) : output
  const spine = new Spine({ src, dist: buildDist, navigationConfigFile })

  return {
    src,
    dist: buildDist,
    packages: staging ? staging.dir : output,
    ...(staging && { staging }),
    // `resolveConfig` merges the section; it is kept here as well, as it
    // always has been
    config: { ...(section as Record<string, unknown>) },
    guide: [],
    spine,
    toc: spine.nested,
    figures: [],
    footnotes: [],
    remoteAssets: [],
    loi: [],
  }
}

// What a build reads from the project, read once, explicitly
export interface Project {
  root: string
  // config.yml, checked, before the defaults and any override. A
  // `<target>.yml` that its target still reads by its name is named in the
  // target's section (`readNavigation`)
  config: ConfigFile
  // The --config file and CLI flags, checked, which win over config.yml and
  // its target sections
  overrides: ConfigFile
  metadata: Metadata
  media: MediaMap
  theme: ThemeModule
  audio: string[]
  video: string[]
}

// Reads a project. The overrides apply before anything is read, so a flag
// that names a directory or a theme takes effect (TASK-162, audit bug 1).
// Paths in the config stay relative to the working directory, as they always
// have; `root` locates config.yml.
//
// The source directory, the theme and the themes directory come from
// config.yml and the overrides only: a target's section can't set them,
// because the project is read once for every target
export function loadProject(
  root: string = process.cwd(),
  overrides: ConfigFile = {}
): Project {
  const file = readConfig(root)
  const shared = resolveConfig(file, undefined, overrides)
  const { src } = shared
  const config = readNavigation(file, overrides, src)

  return {
    root,
    config,
    overrides,
    metadata: readMetadata(src),
    media: readMedia(src),
    theme: readTheme(shared),
    ...readAudioVideo(src),
  }
}
