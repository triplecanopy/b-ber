/* eslint-disable no-continue */
/* eslint-disable global-require, import/no-dynamic-require */

import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import uniq from 'lodash/uniq'
import type { Config } from './ConfigSchema'
import { builtInThemes, THEMES_DIRECTORY, type ThemeModule } from './themes'
import { safeWrite } from './utils'
import YamlAdaptor from './YamlAdaptor'

// What the theme commands read from the project's config: its source
// directory, which a theme's files are copied into, and the theme it uses
export type ThemeConfig = Pick<Config, 'src' | 'theme'>

// get any themes installed via npm.
const getVendorThemes = (): string[] => {
  const packageJSON = path.resolve('package.json')
  if (!fs.existsSync(packageJSON)) return []

  let themes: string[] = []
  const { dependencies, devDependencies } = fs.readJSONSync(packageJSON) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const deps = dependencies ? Object.keys(dependencies) : []
  const devDeps = devDependencies ? Object.keys(devDependencies) : []

  themes = themes.concat(deps, devDeps)
  themes = themes.filter((name) => /^b-ber-theme/.test(name))

  return themes
}

// gets themes from the project/themes dir
const getUserThemes = (): string[] => {
  const dir = path.resolve(THEMES_DIRECTORY)

  if (!fs.existsSync(dir)) {
    log.warn(`Themes directory [${path.basename(dir)}] does not exist`)
    return []
  }

  return fs
    .readdirSync(dir)
    .reduce(
      (acc: string[], curr: string) =>
        fs.lstatSync(path.resolve(dir, curr)).isDirectory()
          ? acc.concat(curr)
          : acc,
      []
    )
}

const getThemeList = (
  themes: string[],
  current = ''
): { text: string; duplicates: string[] } => {
  const themes_ = uniq(themes)
  const duplicates: string[] = []
  const text = themes_
    .reduce((acc: string, curr: string) => {
      let curr_ = `${current === curr ? '✓' : '○'} ${curr}`
      if (themes.indexOf(curr) !== themes.lastIndexOf(curr)) {
        duplicates.push(curr)
        curr_ += ' [(duplicate)]'
      }
      curr_ += '\n'
      return acc.concat(curr_)
    }, '')
    .slice(0, -1) // remove trailing newline

  return { text, duplicates }
}

const getThemes = (
  config: ThemeConfig
): { current: string; themes: string[] } => {
  const current = config.theme ? config.theme : ''
  const userThemes = getUserThemes()
  const vendorThemes = getVendorThemes()
  const themes = [
    ...Object.keys(builtInThemes()),
    ...userThemes,
    ...vendorThemes,
  ]

  return { current, themes }
}

const createProjectThemeDirectory = (
  name: string,
  { src }: ThemeConfig
): Promise<unknown> =>
  fs.mkdirp(path.resolve(src, '_stylesheets', name)).catch((err) => {
    throw log.error(err)
  })

const copyThemeAssets = (
  theme: ThemeModule,
  { src }: ThemeConfig
): Promise<unknown> => {
  const themePath = path.dirname(theme.entry)
  const themeSettings = path.join(themePath, '_settings.scss')
  const stylesheets = path.join(src, '_stylesheets', theme.name)
  const settingsPath = path.resolve(stylesheets, '_settings.scss')
  const overridesPath = path.resolve(stylesheets, '_overrides.scss')
  const fontsPath = path.resolve(src, '_fonts')
  const imagesPath = path.resolve(src, '_images')

  return fs
    .copy(themeSettings, settingsPath, { overwrite: false })
    .then(() => safeWrite(overridesPath, ''))
    .then(() => {
      if (!theme.fonts.length) return
      const promises = theme.fonts.map((font: string) => {
        const fontPath = path.join(themePath, 'fonts', font)
        return fs.copy(fontPath, path.join(fontsPath, font), {
          overwrite: false,
        })
      })
      return Promise.all(promises)
    })
    .then(() => {
      if (!theme.images.length) return
      const promises = theme.images.map((image: string) => {
        const imagePath = path.join(themePath, 'images', image)
        return fs.copy(imagePath, path.join(imagesPath, image), {
          overwrite: false,
        })
      })
      return Promise.all(promises)
    })
}

const updateConfig = (name: string): Promise<void> => {
  const configPath = path.resolve('config.yml')
  const config = YamlAdaptor.load(configPath) as Record<string, unknown>

  config.theme = name

  const config_ = YamlAdaptor.dump(config)
  return fs.writeFile(configPath, config_)
}

// `config` is the project's resolved config. The commands are run in the
// project's directory, which the paths in it are relative to
class Theme {
  static list = (config: ThemeConfig): void => {
    const { current, themes } = getThemes(config)
    const { text, duplicates } = getThemeList(themes, current)

    log.notice('The following themes are available:', '\n', text)
    if (duplicates.length) {
      log.notice(
        'Duplicate themes have been found in both the [node_modules] and [themes] directory'
      )
      log.notice(
        'Resolve this issue by either removing the duplicate directory from [themes] or by running [npm rm <location> <package>]'
      )
    }
  }

  static set = (
    name: string,
    config: ThemeConfig,
    force = false
  ): Promise<unknown> => {
    let theme: ThemeModule

    const cwd = process.cwd()
    const cwdArr = cwd.split('/')
    const modulePaths = new Set([...module.paths])

    let cwdPath: string

    // Add modules paths that reference the current b-ber project
    do {
      cwdPath = `${cwdArr.join('/')}/node_modules`
      if (modulePaths.has(cwdPath)) continue

      module.paths.push(cwdPath)
    } while (cwdArr.pop())

    if (builtInThemes()[name]) {
      theme = builtInThemes()[name]
    } else {
      try {
        theme = require(name)
      } catch (err) {
        throw log.error(`Could not load theme [${name}]`)
      }
    }

    return createProjectThemeDirectory(name, config)
      .then(() => copyThemeAssets(theme, config))
      .then(() => updateConfig(name))
      .then(() => !force && log.notice(`Updated theme [${name}]`))
      .catch((err) => {
        throw log.error(err)
      })
  }
}

export default Theme
