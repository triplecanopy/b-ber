import { saveCover } from '@canopycanopycanopy/b-ber-tasks'
import type { Argv } from 'yargs'
import { noExtraArguments } from '../lib/arguments'
import { inBuildContext } from '../lib/context'
import { exitOnFailure, fail } from '../lib/exit'

const command = 'cover'
const describe =
  'Generate a cover into the project, where metadata.yml lists none, and list it there'
const builder = (yargs: Argv) =>
  yargs
    .check(noExtraArguments)
    .fail((msg, err) => fail(msg, err, yargs))
    .help('h')
    .alias('h', 'help')
    .usage(`\nUsage: $0 cover\n\n${describe}`)

// In the epub build's context, the target b-ber always defaulted to. A
// build generates a cover for itself where metadata.yml lists none, and
// writes nothing to the project (TASK-170); this command keeps one there
const handler = exitOnFailure(() =>
  inBuildContext('epub', (ctx) => saveCover(ctx))
)

export default {
  command,
  describe,
  builder,
  handler,
}
