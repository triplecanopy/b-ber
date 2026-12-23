import { loadProject, type TargetName } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import {
  buildTargets,
  targetNames,
  targetSteps,
} from '@canopycanopycanopy/b-ber-tasks'
import type { Arguments, Argv } from 'yargs'
import { knownFormats, positiveConcurrency } from '../lib/arguments'
import { configOverrides, withConfigFlags } from '../lib/config-options'
import { exitOnFailure, fail } from '../lib/exit'

// Every format `bber build` knows, in the order `bber build` alone runs them
const FORMATS: string[] = targetNames

// No positional: one would take the first word that is not a format
// sub-command (`bber build ebup`) out of `argv._`, where knownFormats could
// not see it, and the handler would build every format. The formats are in
// the usage line instead, from the targets, so that it cannot leave one out.
const command = 'build'
const describe = 'Build a project'

const noop = () => {}

const handler = exitOnFailure(async (argv: Arguments) => {
  process.env.NODE_ENV = process.env.NODE_ENV || 'development'

  // `--no-compile` is read by the tasks that package a build, and
  // `--concurrency` by the run; neither is a config key
  const { _: words, $0, compile, concurrency, ...options } = argv
  // The formats named, in the order given, each once, or every format. The
  // other words are the command's own (`build`); knownFormats has rejected
  // anything else. A format named twice would build twice at once, into one
  // output, under one log tag
  const named = words.filter((word): word is TargetName =>
    FORMATS.includes(String(word))
  )
  const targets: TargetName[] = named.length ? [...new Set(named)] : targetNames

  // The overrides apply before the project is read, so that a flag naming the
  // source or output directory, or the theme, takes effect (TASK-163). Each
  // target then resolves its own config: config.yml, its section, the
  // overrides
  const overrides = await configOverrides(options)
  const project = loadProject(process.cwd(), overrides)

  log.registerSequence(
    targets.map((name) => ({
      name,
      tasks: [...targetSteps(name)],
    }))
  )

  // A build writes nothing to the project (TASK-170). It used to create the
  // source directories, toc.yml and _javascripts/application.js here when
  // they were missing: a missing one now reads as empty, and the scripts
  // step uses b-ber's application.js where the project has none.
  //
  // The targets build at once, each staged and moved into place when it
  // succeeds; one failing does not stop the others (TASK-166)
  await buildTargets(project, targets, {
    concurrency: concurrency as number | undefined,
  })
})

const builder = (yargs: Argv) =>
  withConfigFlags(yargs)
    .option('compile', {
      describe:
        'Package the build: zip the epub, run ebook-convert for mobi and pdf. --no-compile stops before',
      type: 'boolean',
    })
    .option('concurrency', {
      describe:
        'How many formats build at once. Every format named, by default, up to the number of CPUs; 1 builds one after another',
      type: 'number',
    })
    .command('', 'Build all formats', noop, handler)
    .command('epub', 'Build an Epub', noop, handler)
    .command('mobi', 'Build a Mobi', noop, handler)
    .command('pdf', 'Build a PDF', noop, handler)
    .command('reader', 'Build for the b-ber-reader format', noop, handler)
    .command('sample', 'Build a sample Epub', noop, handler)
    .command('web', 'Build for web', noop, handler)
    .command('xml', 'Build for XML', noop, handler)
    // Global, the default, so that it also runs in the format sub-command
    // that matched, which leaves any later words in `argv._`
    .check(knownFormats(FORMATS))
    .check(positiveConcurrency)
    .help('h')
    .alias('h', 'help')
    .usage(`\nUsage: $0 build [${FORMATS.join('|')}]\n\n${describe}`)
    .fail((msg, err) => fail(msg, err, yargs))

export default {
  command,
  describe,
  builder,
  handler,
}
