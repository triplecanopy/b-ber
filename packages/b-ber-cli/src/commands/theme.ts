import { readConfig, resolveConfig } from '@canopycanopycanopy/b-ber-lib'
import Theme from '@canopycanopycanopy/b-ber-lib/Theme'
import { ensure } from '@canopycanopycanopy/b-ber-lib/utils'
import type { Arguments, Argv } from 'yargs'
import { noExtraArguments } from '../lib/arguments'
import { exitOnFailure, fail } from '../lib/exit'

const _command = 'theme <command> [options]'
const describe = "Manage a project's theme"

const handler = exitOnFailure(
  async (args: Arguments<{ command?: string; options?: string }>) => {
    await ensure()
    // The project's config.yml, in the working directory
    const config = resolveConfig(readConfig(process.cwd()))
    // `choices` in the builder restricts `command` to these two.
    if (args.command === 'list') {
      Theme.list(config)
      return
    }
    await Theme.set(args.options as string, config)
  }
)

const builder = (yargs: Argv) =>
  yargs
    .positional('command', {
      describe: 'Theme command to execute',
      choices: ['set', 'list'],
      type: 'string',
    })
    .positional('options', {
      describe: 'Name of the theme to activate',
      type: 'string',
    })
    .help('h')
    .alias('h', 'help')
    .usage(`\nUsage: $0 theme\n\n${describe}`)
    .check(noExtraArguments)
    .fail((msg, err) => fail(msg, err, yargs))

export default {
  command: _command,
  describe,
  builder,
  handler,
}
