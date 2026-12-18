import {
  readConfig,
  readNavigation,
  resolveConfig,
} from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import { navigationFiles, toc } from '@canopycanopycanopy/b-ber-tasks'
import type { Arguments, Argv } from 'yargs'
import { noExtraArguments } from '../lib/arguments'
import { configOverrides, withConfigFlags } from '../lib/config-options'
import { exitOnFailure, fail } from '../lib/exit'

const command = 'toc'
const describe =
  'Add the Markdown files missing from the navigation files, and list the entries with no file'

const builder = (yargs: Argv) =>
  withConfigFlags(yargs)
    .option('dry-run', {
      describe: 'List what would be added, and write nothing',
      type: 'boolean',
      default: false,
    })
    .help('h')
    .alias('h', 'help')
    .usage(`\nUsage: $0 toc [--dry-run]\n\n${describe}`)
    .check(noExtraArguments)
    .fail((msg, err) => fail(msg, err, yargs))

// The navigation files are the ones a build reads: config.yml, and the
// command line's overrides, resolved for each target, with a `<target>.yml`
// still read by its name (TASK-172). Exits 1 when a file lists a page with
// no Markdown file, or config.yml names a file that does not exist, with or
// without --dry-run: a build fails on both, and only the author can fix them
const handler = exitOnFailure(async (argv: Arguments) => {
  const { _, $0, 'dry-run': dashed, dryRun, ...options } = argv
  const overrides = await configOverrides(options)
  const file = readConfig(process.cwd())
  const { src } = resolveConfig(file, undefined, overrides)
  const config = readNavigation(file, overrides, src)

  const results = await toc({
    src,
    files: navigationFiles(config, overrides),
    dryRun: Boolean(dryRun ?? dashed),
  })

  const unmatched = results.reduce((n, r) => n + r.unmatched.length, 0)
  const absent = results.filter((r) => r.absent).length
  if (unmatched || absent) {
    const problems = [
      unmatched
        ? `${unmatched} navigation ${unmatched > 1 ? 'entries have' : 'entry has'} no Markdown file`
        : '',
      absent ? `${absent} navigation file${absent > 1 ? 's' : ''} missing` : '',
    ].filter(Boolean)
    throw log.error(`toc ${problems.join(', ')}`)
  }
})

export default {
  command,
  describe,
  builder,
  handler,
}
