import path from 'node:path'
import {
  type Config,
  readConfig,
  resolveConfig,
} from '@canopycanopycanopy/b-ber-lib'
import Theme from '@canopycanopycanopy/b-ber-lib/Theme'
import { ensure } from '@canopycanopycanopy/b-ber-lib/utils'
import log from '@canopycanopycanopy/b-ber-logger'
import getAssets from '@canopycanopycanopy/b-ber-resources'
import Project from '@canopycanopycanopy/b-ber-templates/Project'
import fs from 'fs-extra'

class Initializer {
  src!: string
  name!: string
  // Overrides for the new project's config.yml
  config!: Record<string, unknown>
  path!: string

  constructor({
    name = '',
    config,
  }: { name?: string; config?: Record<string, unknown> } = {}) {
    this.src = '_project'
    this.name = name
    this.config = config || {}
    this.path = path.join(name, this.src)

    if (fs.existsSync(this.path)) {
      throw log.error(`Project [${name}] already exits, aborting`)
    }
  }

  // `base` is the config the new project's config.yml starts from
  createAssets = (base: Config) => {
    const files = [
      Project.tocYAML(this.path),
      Project.configYAML(this.path, this.config, base),
      Project.metadataYAML(this.path),
      ...Project.javascripts(this.path),
      ...Project.stylesheets(),
      ...Project.markdown(this.path),
      Project.readme(this.path),
      Project.gitignore(
        this.path,
        (this.config.dist as string | undefined) ?? base.dist
      ),
    ]

    const dirs = Project.directories(this.path)

    return ensure({ files, dirs, prefix: this.name })
  }

  copyImages() {
    return getAssets().then((assets) => {
      const {
        'b-ber-logo': bberLogo,
        'default-publishers-logo': publishersLogo,
      } = assets
      const images = [bberLogo, publishersLogo]

      log.info('Copying development assets')

      const promises = images.map((a) =>
        fs.copy(a, path.join(this.path, '_images', path.basename(a)))
      )
      return Promise.all(promises)
    })
  }

  setTheme(base: Config) {
    process.chdir(this.name)
    return Theme.set(base.theme, base, true)
  }

  // Write default directories and files to the source directory
  start() {
    // The config of the directory `bber new` runs in: config.yml's defaults,
    // or that directory's config.yml if it has one, as State gave it. The
    // overrides given (`this.config`) are written over it
    const base = resolveConfig(readConfig(process.cwd()))

    return this.createAssets(base)
      .then(() => this.copyImages())
      .then(() => this.setTheme(base))
      .then(() => log.notice(`Created new project [${this.name}]`))
      .catch((err) => {
        throw log.error(err)
      })
  }
}

export default Initializer
