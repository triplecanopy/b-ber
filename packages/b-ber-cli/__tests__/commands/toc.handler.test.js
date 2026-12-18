import log from '@canopycanopycanopy/b-ber-logger'
import {
  navigationFiles,
  toc as tocTask,
} from '@canopycanopycanopy/b-ber-tasks'
import toc from '../../src/commands/toc'
import {
  flushPromises,
  mockProcessExit,
  runCli,
  spyOnLogger,
} from '../helpers/cli'

jest.mock('@canopycanopycanopy/b-ber-tasks', () => ({
  toc: jest.fn(),
  navigationFiles: jest.fn(),
}))

jest.mock('@canopycanopycanopy/b-ber-lib/utils', () => ({
  ensure: jest.fn(),
  fail: jest.fn(),
}))

jest.mock('@canopycanopycanopy/b-ber-lib/Theme', () => ({}))

jest.mock('@canopycanopycanopy/b-ber-templates/Project', () => ({}))

const FILES = [{ file: 'toc.yml', targets: ['epub'] }]

const result = (overrides = {}) => ({
  file: 'toc.yml',
  targets: ['epub'],
  added: [],
  unmatched: [],
  absent: false,
  ...overrides,
})

let exit
let logger

beforeEach(() => {
  jest.clearAllMocks()
  exit = mockProcessExit()
  logger = spyOnLogger(log)
  navigationFiles.mockReturnValue(FILES)
  tocTask.mockResolvedValue([result()])
})

afterEach(() => jest.restoreAllMocks())

describe('toc handler', () => {
  // The package directory has no config.yml, so the defaults: `_project`
  it("updates the navigation files a build reads, from the project's config", async () => {
    await toc.handler({ _: ['toc'] })

    expect(navigationFiles).toHaveBeenCalledWith(
      expect.objectContaining({}),
      {}
    )
    expect(tocTask).toHaveBeenCalledWith({
      src: '_project',
      files: FILES,
      dryRun: false,
    })
    expect(exit).not.toHaveBeenCalled()
  })

  it('is reached through yargs, with --dry-run', async () => {
    const { tasks } = runCli(['toc', '--dry-run'], ({ tasks, log }) => {
      tasks.navigationFiles.mockReturnValue(FILES)
      tasks.toc.mockResolvedValue([result({ added: ['one'] })])
      spyOnLogger(log)
    })
    await flushPromises()

    expect(tasks.toc).toHaveBeenCalledWith({
      src: '_project',
      files: FILES,
      dryRun: true,
    })
    expect(exit).not.toHaveBeenCalled()
  })

  // As `bber build` reads them, so that --navigation names the same file
  it('passes the config flags on as overrides', async () => {
    const { tasks } = runCli(
      ['toc', '--navigation', 'contents.yml'],
      ({ tasks, log }) => {
        tasks.navigationFiles.mockReturnValue(FILES)
        tasks.toc.mockResolvedValue([result()])
        spyOnLogger(log)
      }
    )
    await flushPromises()

    expect(tasks.navigationFiles).toHaveBeenCalledWith(expect.anything(), {
      navigation: 'contents.yml',
    })
  })

  it('rejects a word it does not take', () => {
    const { stoppedByExit, tasks } = runCli(['toc', 'extra'], ({ log }) =>
      spyOnLogger(log)
    )

    expect(stoppedByExit).toBe(true)
    expect(tasks.toc).not.toHaveBeenCalled()
  })

  it('exits 0 when it only adds files', async () => {
    tocTask.mockResolvedValue([result({ added: ['one', 'two'] })])

    await toc.handler({ _: ['toc'] })

    expect(logger.error).not.toHaveBeenCalled()
    expect(exit).not.toHaveBeenCalled()
  })

  // A build fails on the same entries, and only the author can remove them
  it.each([false, true])(
    'exits 1 on an entry with no file (dry run: %s)',
    async (dryRun) => {
      tocTask.mockResolvedValue([
        result({ unmatched: ['gone'] }),
        result({ file: 'reader.yml', unmatched: ['old', 'older'] }),
      ])

      await toc.handler({ _: ['toc'], dryRun })

      expect(logger.error).toHaveBeenCalledWith(
        'toc 3 navigation entries have no Markdown file'
      )
      expect(exit).toHaveBeenCalledWith(1)
    }
  )

  it('exits 1 when config.yml names a file that does not exist', async () => {
    tocTask.mockResolvedValue([result({ file: 'gone.yml', absent: true })])

    await toc.handler({ _: ['toc'] })

    expect(logger.error).toHaveBeenCalledWith('toc 1 navigation file missing')
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('exits 1 when the task fails', async () => {
    tocTask.mockImplementationOnce(async () => {
      throw log.error('toc [toc.yml] is not a list of pages')
    })

    await toc.handler({ _: ['toc'] })

    expect(exit).toHaveBeenCalledWith(1)
  })
})
