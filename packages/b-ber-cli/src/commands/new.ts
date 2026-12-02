import { init as Initializer } from '@canopycanopycanopy/b-ber-tasks'
import type { Arguments, Argv } from 'yargs'
import { noExtraArguments } from '../lib/arguments'
import { configOverrides, withConfigFlags } from '../lib/config-options'
import { exitOnFailure, fail } from '../lib/exit'

const command = 'new <name>'
const describe = 'Create a new project'
const builder = (yargs: Argv) =>
  withConfigFlags(
    yargs.positional('name', {
      describe: 'New project name',
      type: 'string',
    })
  )
    .check(noExtraArguments)
    .fail((msg, err) => fail(msg, err, yargs))
    .help('h')
    .alias('h', 'help')
    .usage(`\nUsage: $0 new "My Project"\n\n${describe}`)

const handler = exitOnFailure(async (argv: Arguments<{ name?: string }>) => {
  const { _, $0, name, ...options } = argv
  // Checked against config.yml's schema: a key b-ber does not know is left
  // out of the new project's config.yml, with a warning
  const projectConfig = await configOverrides(options)

  // `<name>` in the command string is required, so yargs never calls the
  // handler without it
  const initializer = new Initializer({
    name: name as string,
    config: projectConfig,
  })
  await initializer.start()
})

export default {
  command,
  describe,
  builder,
  handler,
}
