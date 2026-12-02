import path from 'node:path'
import {
  type ConfigFile,
  configEntries,
  configFlags,
  mergeConfig,
  parseConfig,
} from '@canopycanopycanopy/b-ber-lib'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import type { Argv } from 'yargs'

// The config.yml keys `build` and `new` take as flags, from b-ber-lib's
// schema, and `--config`. A nested key's flag is its path, `--reader.url`,
// which yargs parses into `{ reader: { url } }`
export function withConfigFlags<T>(yargs: Argv<T>): Argv<T> {
  let withFlags = yargs
  for (const { name, type, describe, choices } of configFlags()) {
    withFlags = withFlags.option(name, {
      describe,
      type,
      ...(choices ? { choices: [...choices] } : {}),
    })
  }
  return withFlags.option('config', {
    describe:
      'Path to a JSON or YAML configuration file that will extend the base configuration',
    type: 'string',
  })
}

export const parseConfigFile = async (
  configFile: string
): Promise<Record<string, unknown>> => {
  const ext = path.extname(configFile)
  const configPath = path.resolve(process.cwd(), configFile)

  if (!(await fs.pathExists(configPath))) {
    throw log.error(`Could not find config at [${configPath}]`)
  }

  if (/^\.(?:ya?ml|json)/i.test(ext) === false) {
    throw log.error(
      'Config file must have a .json or .yaml/.yml file extension'
    )
  }

  const contents = (await fs.readFile(configPath)).toString()

  if (/^\.ya?ml/i.test(ext))
    return YamlAdaptor.parse(contents) as Record<string, unknown>

  return JSON.parse(contents)
}

// The config the command line gives: the --config file, then the flags,
// which win. Each is checked against the schema and has its old keys
// migrated, as config.yml does, and each value applied is announced once.
// `options` is what yargs parsed, less the command's own arguments
export async function configOverrides({
  config: file,
  ...flags
}: Record<string, unknown>): Promise<ConfigFile> {
  const fromFile =
    typeof file === 'string'
      ? parseConfig(await parseConfigFile(file), file)
      : {}
  const fromFlags = parseConfig(flags, 'the command line')
  const overrides = mergeConfig(fromFile, fromFlags)

  for (const [key, value] of configEntries(overrides)) {
    log.notice('Applying configuration option [%s]:[%s]', key, value)
  }
  return overrides
}
