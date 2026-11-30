/* eslint-disable global-require, import/no-dynamic-require */

// Reading a project from disk, explicitly. `State` used to do all of this in
// its constructor, when it was imported. These functions are the one
// implementation: `State` calls them when it loads itself, and `loadProject`
// calls them for a build (TASK-163).

import crypto from 'node:crypto'
import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import mime from 'mime-types'
import { migrateConfig } from './ConfigMigration'
import {
  type Config,
  type ConfigFile,
  checkConfig,
  resolveConfig,
} from './ConfigSchema'
import Spine from './Spine'
import type { BuildSettings, MediaEntry, ThemeModule } from './State'
import { builtInThemes, THEMES_DIRECTORY } from './themes'
import Yaml, { type MetadataEntry } from './Yaml'

export type Metadata = Yaml<MetadataEntry[]>
export type MediaMap = Record<string, Record<string, MediaEntry>>

export const randomHash = (): string => crypto.randomBytes(20).toString('hex')

// A stand-in until a project's metadata.yml is read; it mocks the YAML API
export const emptyMetadata = (): Metadata =>
  ({ json: () => [{}] }) as unknown as Metadata

// Migrates and checks a config file's contents, reports what it finds, and
// returns what is valid. `source` names the file in the messages. A key in
// the wrong place, or one b-ber does not know, is a warning and is left out;
// a value of the wrong kind stops the build
export function parseConfig(raw: unknown, source: string): ConfigFile {
  const { config: migrated, warnings } = migrateConfig(raw)
  const { config, issues } = checkConfig(migrated)

  for (const warning of warnings) log.warn(`${source}: ${warning}`)
  const errors: string[] = []
  for (const { level, message } of issues) {
    if (level === 'warning') log.warn(`${source}: ${message}`)
    else errors.push(`${source}: ${message}`)
  }
  if (errors.length) throw log.error(errors.join('\n'))

  return config
}

// config.yml, checked, without the defaults or any override. A project with
// no config.yml has none
export function readConfig(root: string = process.cwd()): ConfigFile {
  const file = path.join(root, 'config.yml')
  if (!fs.existsSync(file)) return {}

  // Not strict: config.yml is checked against ConfigSchema's declaration
  const yaml = new Yaml('config', false)
  yaml.load(file)
  return parseConfig(yaml.json(), 'config.yml')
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

// The audio and video files in `_media`. Creates the directory if it is
// missing, as State always has; TASK-170 stops builds writing to the source
export function readAudioVideo(src: string): {
  audio: string[]
  video: string[]
} {
  const mediaPath = path.resolve(src, '_media')
  fs.ensureDirSync(mediaPath)

  const files = fs.readdirSync(mediaPath)
  const of = (kind: RegExp) =>
    files.filter((a) => kind.test(mime.lookup(a) as string))
  return { video: of(/^video/), audio: of(/^audio/) }
}

// The project's theme: a built-in one, or one `require`d from the project's
// themes directory or node_modules, falling back to b-ber-theme-serif
export function readTheme(config: Config): ThemeModule {
  const themes = builtInThemes()
  const userThemesPath = path.resolve(THEMES_DIRECTORY)

  fs.ensureDirSync(userThemesPath)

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

// One target's settings and the collections its tasks fill. `section` is the
// target's section of config.yml
export function readBuildSettings(
  config: Config,
  type: string,
  section: unknown = {}
): BuildSettings {
  const { src, dist } = config
  const projectDir = path.resolve(src)

  if (!fs.existsSync(projectDir))
    throw log.error(`Project directory [${projectDir}] does not exist`)

  // One TOC to rule them all (toc.yml). A user can override the TOC for a
  // specific build by including a <type>.yml file, which will be loaded
  // instead of toc.yml below.
  const navigationConfigFileDefaultPath = path.resolve(src, 'toc.yml')
  const navigationConfigFilePath = path.resolve(src, `${type}.yml`)
  const navigationConfigFile = fs.existsSync(navigationConfigFilePath)
    ? navigationConfigFilePath
    : navigationConfigFileDefaultPath

  const buildDist = `${dist}-${type}`
  const spine = new Spine({ src, dist: buildDist, navigationConfigFile })

  return {
    src,
    dist: buildDist,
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
  // config.yml, checked, before the defaults and any override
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
  const config = readConfig(root)
  const shared = resolveConfig(config, undefined, overrides)
  const { src } = shared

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
