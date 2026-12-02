import path from 'node:path'
import {
  loadProject,
  resolveConfig,
  runBuild,
  type TargetName,
} from '@canopycanopycanopy/b-ber-lib'
import { ensure } from '@canopycanopycanopy/b-ber-lib/utils'
import log from '@canopycanopycanopy/b-ber-logger'
import {
  build,
  targetNames,
  targetSteps,
} from '@canopycanopycanopy/b-ber-tasks'
import Project from '@canopycanopycanopy/b-ber-templates/Project'
import type { Arguments, Argv } from 'yargs'
import { knownFormats } from '../lib/arguments'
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

  // `--no-compile` is read by the tasks that package a build; it is not a
  // config key
  const { _: words, $0, compile, ...options } = argv
  // The formats named, in the order given, or every format. The other words
  // are the command's own (`build`); knownFormats has rejected anything else
  const named = words.filter((word): word is TargetName =>
    FORMATS.includes(String(word))
  )
  const targets: TargetName[] = named.length ? named : targetNames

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

  const { src } = resolveConfig(project.config, undefined, overrides)
  const projectPath = path.resolve(src)
  const files = [...Project.javascripts(projectPath), ...Project.stylesheets()]

  await ensure({ files, src })
  await runBuild(project, targets, build)
})

const builder = (yargs: Argv) =>
  withConfigFlags(yargs)
    .option('compile', {
      describe:
        'Package the build: zip the epub, run ebook-convert for mobi and pdf. --no-compile stops before',
      type: 'boolean',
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
