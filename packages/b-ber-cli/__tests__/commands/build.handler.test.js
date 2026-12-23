import os from 'node:os'
import path from 'node:path'
import { loadProject, runBuild } from '@canopycanopycanopy/b-ber-lib'
import { ensure } from '@canopycanopycanopy/b-ber-lib/utils'
import log from '@canopycanopycanopy/b-ber-logger'
import {
  build as buildTarget,
  buildTargets,
} from '@canopycanopycanopy/b-ber-tasks'
import fs from 'fs-extra'
import build from '../../src/commands/build'
import { flushPromises, mockProcessExit, spyOnLogger } from '../helpers/cli'

// Each target's steps are stood in for by `clean` and the target's name
jest.mock('@canopycanopycanopy/b-ber-tasks', () => {
  const tasks = {
    build: jest.fn(),
    targetNames: ['epub', 'mobi', 'pdf', 'web', 'sample', 'reader', 'xml'],
    targetSteps: jest.fn((name) => ['clean', name]),
  }
  tasks.buildTargets = require('../helpers/cli').mockBuildTargets(
    tasks,
    require('@canopycanopycanopy/b-ber-lib')
  )
  return tasks
})

jest.mock('@canopycanopycanopy/b-ber-lib', () =>
  require('../helpers/cli').createMockBuildApi()
)

jest.mock('@canopycanopycanopy/b-ber-lib/utils', () => ({
  ensure: jest.fn(),
  fail: jest.fn(),
}))

jest.mock('@canopycanopycanopy/b-ber-templates/Project', () => ({}))

// The order `bber build` runs them in
const FORMATS = ['epub', 'mobi', 'pdf', 'web', 'sample', 'reader', 'xml']

const mockYargs = () => ({
  check: jest.fn().mockReturnThis(),
  option: jest.fn().mockReturnThis(),
  command: jest.fn().mockReturnThis(),
  help: jest.fn().mockReturnThis(),
  alias: jest.fn().mockReturnThis(),
  usage: jest.fn().mockReturnThis(),
  fail: jest.fn().mockReturnThis(),
})

// The overrides the handler read the project with
const overrides = () => loadProject.mock.calls.map(([, o]) => o)

let exit
let logger

beforeEach(() => {
  jest.clearAllMocks()
  exit = mockProcessExit()
  logger = spyOnLogger(log)
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  ensure.mockResolvedValue()
  buildTarget.mockResolvedValue()
})

afterEach(() => jest.restoreAllMocks())

describe('build builder', () => {
  it('registers a fail handler that shows this command’s help and exits 1', () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined)
    const write = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true)
    const yargs = { ...mockYargs(), showHelp: jest.fn() }
    build.builder(yargs)

    const [handler] = yargs.fail.mock.calls[0]
    handler('Unknown argument: x', undefined)

    expect(yargs.showHelp).toHaveBeenCalled()
    expect(exit).toHaveBeenCalledWith(1)
    exit.mockRestore()
    write.mockRestore()
  })

  it('registers every format as a sub-command sharing the one handler', () => {
    const yargs = mockYargs()
    build.builder(yargs)

    const registered = yargs.command.mock.calls.map(([name]) => name)
    expect(registered).toEqual(['', ...FORMATS.slice().sort()])
    for (const [, , builder, handler] of yargs.command.mock.calls) {
      expect(builder).toEqual(expect.any(Function))
      expect(handler).toBe(build.handler)
    }
  })

  it('applies the shared config options', () => {
    const yargs = mockYargs()
    build.builder(yargs)
    expect(yargs.option).toHaveBeenCalledWith('config', expect.any(Object))
  })

  it('registers a fail handler, so a usage error is reported and exits 1', () => {
    // Issue 741: build used to register none, so a usage error printed
    // app.ts's generic usage text and never the error
    const yargs = mockYargs()
    build.builder(yargs)
    expect(yargs.fail).toHaveBeenCalledWith(expect.any(Function))
  })

  it('lists every format in its usage line, xml included', () => {
    // Issue 741: the hand-written command string left out xml. The line is
    // built from the targets now, so it lists whatever `bber build` builds.
    const yargs = mockYargs()
    build.builder(yargs)

    const [[usage]] = yargs.usage.mock.calls
    expect(usage).toContain(`build [${FORMATS.join('|')}]`)
  })

  it('takes no positional, which would hide an unknown format from the check', () => {
    expect(build.command).toBe('build')
  })

  it('registers a global check that rejects an unknown format', () => {
    const yargs = mockYargs()
    build.builder(yargs)

    // Global (no second argument), so it also runs inside the format
    // sub-command that matched
    const [[check, global]] = yargs.check.mock.calls
    expect(global).toBeUndefined()
    expect(check({ _: ['build', 'epub', 'web'] })).toBe(true)
    expect(check({ _: ['build', 'ebup'] })).toBe('Unknown format: ebup')
  })
})

describe('build handler', () => {
  describe.each(FORMATS)('bber build %s', (format) => {
    beforeEach(async () => {
      await build.handler({ _: ['build', format], $0: 'bber' })
      await flushPromises()
    })

    it('builds only that format', () => {
      expect(buildTarget).toHaveBeenCalledTimes(1)
      expect(buildTarget.mock.calls[0][0].target.name).toBe(format)
    })

    it('builds the format in its own context', () => {
      expect(runBuild).toHaveBeenCalledTimes(1)
      expect(runBuild.mock.calls[0][1]).toEqual([format])
    })

    it('reads the project once, from the working directory', () => {
      expect(loadProject).toHaveBeenCalledTimes(1)
      expect(loadProject).toHaveBeenCalledWith(process.cwd(), {})
    })

    it('registers the sequence with the logger', () => {
      expect(logger.registerSequence).toHaveBeenCalledWith([
        { name: format, tasks: ['clean', format] },
      ])
    })

    it('does not exit', () => {
      expect(exit).not.toHaveBeenCalled()
    })
  })

  it('builds the formats named in the order they are given', async () => {
    await build.handler({ _: ['build', 'web', 'epub'], $0: 'bber' })
    await flushPromises()

    expect(runBuild.mock.calls[0][1]).toEqual(['web', 'epub'])
    expect(buildTarget.mock.calls.map(([ctx]) => ctx.target.name)).toEqual([
      'web',
      'epub',
    ])
  })

  describe('bber build (no format)', () => {
    it('builds every format, one after another, each in its own context', async () => {
      await build.handler({ _: ['build'], $0: 'bber' })
      await flushPromises()

      expect(buildTarget.mock.calls.map(([ctx]) => ctx.target.name)).toEqual(
        FORMATS
      )
      expect(runBuild.mock.calls[0][1]).toEqual(FORMATS)
    })

    it('registers each format and its tasks with the logger, in order', async () => {
      await build.handler({ _: ['build'], $0: 'bber' })
      await flushPromises()

      expect(logger.registerSequence).toHaveBeenCalledTimes(1)
      expect(logger.registerSequence).toHaveBeenCalledWith(
        FORMATS.map((name) => ({ name, tasks: ['clean', name] }))
      )
    })

    // TASK-166: how many at once is the run's to decide (b-ber-lib's
    // runBuild): every format, up to the machine's parallelism
    it('leaves the concurrency to the run', async () => {
      await build.handler({ _: ['build'], $0: 'bber' })
      await flushPromises()

      expect(buildTargets.mock.calls[0][2]).toEqual({ concurrency: undefined })
    })
  })

  describe('--concurrency', () => {
    it('is passed to the run, and is not a config key', async () => {
      await build.handler({ _: ['build'], $0: 'bber', concurrency: 1 })
      await flushPromises()

      expect(buildTargets.mock.calls[0][2]).toEqual({ concurrency: 1 })
      expect(overrides()).toEqual([{}])
      expect(logger.warn).not.toHaveBeenCalled()
    })

    it('is registered as a number option', () => {
      const yargs = mockYargs()
      build.builder(yargs)
      expect(yargs.option).toHaveBeenCalledWith(
        'concurrency',
        expect.objectContaining({ type: 'number' })
      )
    })

    it.each([
      [1, true],
      [4, true],
      [undefined, true],
      [0, '--concurrency must be a whole number of 1 or more; it is 0'],
      [1.5, '--concurrency must be a whole number of 1 or more; it is 1.5'],
      [
        Number.NaN,
        '--concurrency must be a whole number of 1 or more; it is NaN',
      ],
    ])('checks a value of %s', (concurrency, expected) => {
      const yargs = mockYargs()
      build.builder(yargs)
      const check = yargs.check.mock.calls[1][0]
      expect(check({ _: ['build'], concurrency })).toBe(expected)
    })
  })

  // TASK-167: two builds of one target at once would share their output, their
  // log tag and their timer
  it('builds a format named twice once', async () => {
    await build.handler({ _: ['build', 'epub', 'web', 'epub'], $0: 'bber' })
    await flushPromises()

    expect(runBuild.mock.calls[0][1]).toEqual(['epub', 'web'])
    expect(logger.registerSequence).toHaveBeenCalledWith([
      { name: 'epub', tasks: ['clean', 'epub'] },
      { name: 'web', tasks: ['clean', 'web'] },
    ])
  })

  // TASK-170: a build writes nothing to the project. It used to create the
  // source directories, toc.yml and _javascripts/application.js first
  it('creates nothing in the project before building', async () => {
    await build.handler({ _: ['build', 'epub'], $0: 'bber' })
    await flushPromises()

    expect(ensure).not.toHaveBeenCalled()
    expect(buildTarget).toHaveBeenCalledTimes(1)
  })

  it('resolves once the build has run', async () => {
    // Issue 740: the handler used to resolve before the ensure/buildTarget
    // chain had run, so nothing could see a build failure
    let finishBuild
    buildTarget.mockReturnValueOnce(
      new Promise((resolve) => (finishBuild = resolve))
    )

    let resolved = false
    const handled = build
      .handler({ _: ['build', 'epub'], $0: 'bber' })
      .then(() => (resolved = true))
    await flushPromises()
    expect(resolved).toBe(false)
    expect(buildTarget).toHaveBeenCalledTimes(1)

    finishBuild()
    await handled
    expect(resolved).toBe(true)
  })

  describe('NODE_ENV', () => {
    const saved = process.env.NODE_ENV
    afterEach(() => {
      process.env.NODE_ENV = saved
    })

    it('defaults to development', async () => {
      delete process.env.NODE_ENV
      await build.handler({ _: ['build', 'epub'], $0: 'bber' })
      expect(process.env.NODE_ENV).toBe('development')
    })

    it('keeps a value already set', async () => {
      process.env.NODE_ENV = 'production'
      await build.handler({ _: ['build', 'epub'], $0: 'bber' })
      expect(process.env.NODE_ENV).toBe('production')
    })
  })

  it('applies a --src flag before the project is read', async () => {
    // TASK-162, audit bug 1: the flag used to arrive after State had read the
    // project from config.yml's src
    await build.handler({ _: ['build', 'epub'], $0: 'bber', src: 'content' })
    await flushPromises()

    expect(overrides()).toEqual([{ src: 'content' }])
  })

  describe('config options', () => {
    // Every flag and --config key is checked against b-ber-lib's config
    // schema, the one declaration of config.yml (TASK-180)
    const warned = () => logger.warn.mock.calls.map(([message]) => message)

    it('reads the project with a known option', async () => {
      await build.handler({ _: ['build', 'epub'], $0: 'bber', noindex: true })
      await flushPromises()

      expect(overrides()).toEqual([{ noindex: true }])
      expect(logger.notice).toHaveBeenCalledWith(
        'Applying configuration option [%s]:[%s]',
        'noindex',
        true
      )
    })

    it('takes a nested key by its path, as yargs parses --reader.layout', async () => {
      await build.handler({
        _: ['build', 'reader'],
        $0: 'bber',
        reader: { layout: 'scroll' },
      })
      await flushPromises()

      expect(overrides()).toEqual([{ reader: { layout: 'scroll' } }])
      expect(logger.notice).toHaveBeenCalledWith(
        'Applying configuration option [%s]:[%s]',
        'reader.layout',
        'scroll'
      )
    })

    it('drops an unknown option with a warning', async () => {
      await build.handler({ _: ['build', 'epub'], $0: 'bber', bogus: 1 })
      await flushPromises()

      expect(warned()).toEqual([
        'the command line: `bogus` is not a config key. It is ignored',
      ])
      expect(overrides()).toEqual([{}])
    })

    it('drops a target-only key outside its section, naming the section', async () => {
      await build.handler({ _: ['build', 'epub'], $0: 'bber', controls: {} })
      await flushPromises()

      expect(warned()).toContain(
        'the command line: `controls` belongs in the `reader:` section. It is ignored'
      )
    })

    it('fails on a value of the wrong kind, before reading the project', async () => {
      await build.handler({
        _: ['build', 'epub'],
        $0: 'bber',
        noindex: 'yes',
      })

      expect(log.errors.map((e) => e.message)).toEqual([
        'the command line: `noindex` must be true or false; it is "yes"',
      ])
      expect(exit).toHaveBeenCalledWith(1)
      expect(loadProject).not.toHaveBeenCalled()
    })

    it('migrates an old flag to its new key, with a warning', async () => {
      await build.handler({
        _: ['build', 'web'],
        $0: 'bber',
        base_url: '/book/',
      })
      await flushPromises()

      expect(overrides()).toEqual([{ web: { url: '/book/' } }])
      expect(warned()).toEqual([
        'the command line: `base_url` is now `web.url`. Replace it with `web.url: "/book/"`',
      ])
    })

    it('accepts --deploy.bucket, which config.yml need not set (#742)', async () => {
      // The old --bucket_url was offered, then rejected unless config.yml
      // already set it, because the flags were checked against config.yml
      // rather than a declaration of the keys
      await build.handler({
        _: ['build', 'epub'],
        $0: 'bber',
        deploy: { bucket: 's3://b/book' },
      })
      await flushPromises()

      expect(overrides()).toEqual([{ deploy: { bucket: 's3://b/book' } }])
      expect(warned()).toEqual([])
    })

    it('takes --no-compile without a warning: it is not a config key', async () => {
      // TASK-162, audit bug 9: it warned "Invalid configuration option
      // [compile]" on every build
      await build.handler({ _: ['build', 'epub'], $0: 'bber', compile: false })
      await flushPromises()

      expect(overrides()).toEqual([{}])
      expect(warned()).toEqual([])
    })

    it('applies the options to every format, announcing each once', async () => {
      await build.handler({ _: ['build'], $0: 'bber', noindex: true })
      await flushPromises()

      // One project for every format; each format's context resolves the
      // overrides over config.yml and its own section
      expect(overrides()).toEqual([{ noindex: true }])
      expect(runBuild.mock.calls[0][0].overrides).toEqual({ noindex: true })
      expect(
        logger.notice.mock.calls.filter(([, key]) => key === 'noindex')
      ).toHaveLength(1)
    })

    describe('--config file', () => {
      let tmpDir

      beforeAll(async () => {
        tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'b-ber-cli-build-'))
      })

      afterAll(() => fs.remove(tmpDir))

      it('merges the file’s options, with command-line flags winning', async () => {
        const config = path.join(tmpDir, 'config.json')
        await fs.writeJson(config, {
          theme: 'b-ber-theme-sans',
          reader: { layout: 'scroll', url: 'http://file' },
        })

        await build.handler({
          _: ['build', 'epub'],
          $0: 'bber',
          config,
          reader: { url: 'http://flag' },
        })
        await flushPromises()

        // `config` names the file; it is not an option itself
        expect(overrides()).toEqual([
          {
            theme: 'b-ber-theme-sans',
            reader: { layout: 'scroll', url: 'http://flag' },
          },
        ])
      })

      it('checks and migrates the file as it does config.yml, naming it', async () => {
        const config = path.join(tmpDir, 'old.json')
        await fs.writeJson(config, { private: true, bogus: 1 })

        await build.handler({ _: ['build', 'epub'], $0: 'bber', config })
        await flushPromises()

        expect(overrides()).toEqual([{ noindex: true }])
        expect(warned()).toEqual([
          `${config}: \`private\` is now \`noindex\`. Replace it with \`noindex: true\``,
          `${config}: \`bogus\` is not a config key. It is ignored`,
        ])
      })

      it('exits 1 through log.error when the file does not exist', async () => {
        const config = path.join(tmpDir, 'missing.json')

        // parseConfigFile throws what log.error returns, so it stops there: the file is
        // never read
        await build.handler({ _: ['build', 'epub'], $0: 'bber', config })

        expect(logger.error).toHaveBeenCalledWith(
          `Could not find config at [${config}]`
        )
        expect(log.errors.map((e) => e.message)).toEqual([
          `Could not find config at [${config}]`,
        ])
        expect(exit).toHaveBeenCalledTimes(1)
        expect(exit).toHaveBeenCalledWith(1)
        expect(buildTarget).not.toHaveBeenCalled()
      })

      it('exits 1 through log.error when the file is not JSON or YAML', async () => {
        const config = path.join(tmpDir, 'config.txt')
        await fs.writeFile(config, '{}')

        await build.handler({ _: ['build', 'epub'], $0: 'bber', config })

        expect(logger.error).toHaveBeenCalledWith(
          'Config file must have a .json or .yaml/.yml file extension'
        )
        expect(exit).toHaveBeenCalledWith(1)
        expect(buildTarget).not.toHaveBeenCalled()
      })
    })
  })

  describe('when a task fails', () => {
    it('exits 1 when the failure reaches log.error, as every real task failure does', async () => {
      // b-ber-tasks' build ends in a catch that prints the
      // failure and rethrows it: the handler turns it into the exit, without
      // printing it again.
      const error = new Error('render failed')
      buildTarget.mockImplementationOnce(() =>
        Promise.reject(error).catch((err) => {
          throw log.error(err)
        })
      )

      await build.handler({ _: ['build', 'epub'], $0: 'bber' })
      await flushPromises()

      expect(logger.error).toHaveBeenCalledWith(error)
      expect(log.errors).toHaveLength(1)
      expect(exit).toHaveBeenCalledWith(1)
      expect(exit).toHaveBeenCalledTimes(1)
    })

    it('exits 1 on a rejection the logger has not reported, printing it', async () => {
      // Issue 740: `.catch(console.error)` used to catch a rejection that
      // reached the handler (from ensure or build), so the process ended
      // with status 0.
      const error = new Error('build rejected')
      buildTarget.mockRejectedValueOnce(error)

      await build.handler({ _: ['build', 'epub'], $0: 'bber' })

      expect(log.errors.map((e) => e.message)).toEqual(['build rejected'])
      expect(console.error).not.toHaveBeenCalled()
      expect(exit).toHaveBeenCalledWith(1)
    })

    it('exits 1 when a format after the first fails, once every format has built', async () => {
      // Issue 740: run() used to start the next format inside `.then`
      // without returning it, so a rejection from the second format onward
      // was unhandled: Node crashed with a stack trace, not through the
      // logger. TASK-166: a failing format no longer stops the others
      const error = new Error('mobi failed')
      buildTarget.mockResolvedValueOnce().mockRejectedValueOnce(error)

      await build.handler({ _: ['build'], $0: 'bber' })

      expect(buildTarget).toHaveBeenCalledTimes(FORMATS.length)
      expect(log.errors.map((e) => e.message)).toEqual(['mobi failed'])
      expect(exit).toHaveBeenCalledTimes(1)
      expect(exit).toHaveBeenCalledWith(1)
    })
  })
})
