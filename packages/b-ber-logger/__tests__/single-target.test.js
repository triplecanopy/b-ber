/**
 * @jest-environment node
 */

// Pins what each reporter prints for a build of one target, write by write.
// Concurrent builds (TASK-166, TASK-167) change what a build of several
// targets looks like; a build of one must look exactly as it did. The
// snapshots were taken before the logger learnt about targets.

import Logger from '../src/Logger'
import { CompactReporter, LinesReporter } from '../src/reporters'

// The timer's frames: fake, so that the spinner never turns between writes
beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

// The logger's own default reporter writes to stdout: keep it quiet
let stdoutSpy
beforeAll(() => {
  stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
})
afterAll(() => stdoutSpy.mockRestore())

const fakeStream = (columns = 100) => {
  const stream = {
    chunks: [],
    columns,
    write: jest.fn((chunk) => {
      stream.chunks.push(String(chunk))
      return true
    }),
  }
  return stream
}

// Each write, readable, and without what changes from run to run: durations,
// timestamps, the summary's dates and stack traces
const readable = (chunk) =>
  chunk
    .replace(/^ {4}at [\s\S]*/, '<STACK>')
    .replaceAll('\r', '<CR>')
    .replaceAll('\x1b[', '<ESC>[')
    .replace(/\b\d+(\.\d+)?(ms|s)\b/g, '<T>')
    .replace(/\b\d+m \d+s\b/g, '<T>')
    .replace(/\[\d{4}-\d\d-\d\dT[^\]]+Z\]/g, '[<TS>]')
    .replace(/(Build (Start|End): ).*/g, '$1<DATE>')

const PLAN = [{ name: 'web', tasks: ['clean', 'render', 'opf', 'web'] }]
const STATE = {
  build: 'web',
  config: { theme: 'serif' },
  metadata: { json: () => [{ term: 'title', value: 'A Book' }] },
  toc: [{ title: 'One', name: 'one' }],
}

// What happens during a build of one target, as b-ber-tasks drives the
// logger: messages before the sequence (the config's), then each step
// between start and stop, then done. `inBuild` runs what the target's build
// does: in `log.withTarget` when the events are tagged, as b-ber-lib's
// runBuild runs it
const succeed = (log, { out, err }, inBuild) => {
  log.warn('config.yml: `builds` is no longer used')
  log.registerSequence(PLAN)
  inBuild(() => {
    log.notify('start', 'clean')
    log.notice('Applying [%s]', 'serif')
    log.notify('stop', 'clean')
    log.notify('start', 'render')
    log.warn('[epub:subchapter] is [deprecated]')
    log.warn('[epub:subchapter] is [deprecated]')
    log.warn('first line\nsecond line')
    log.info('detail [%s]', 'a.md')
    log.notify('stop', 'render')
    log.notify('start', 'opf')
    // A child process's output, piped through
    err.write('Validating\n')
    out.write('Checking...')
    out.write(' done\n')
    log.warn('[notes] was not declared in the TOC')
    log.notify('stop', 'opf')
    log.notify('start', 'web')
    log.notify('stop', 'web')
    log.notify('done', { state: STATE })
  })
}

const fail = (log, _streams, inBuild) => {
  log.registerSequence(PLAN)
  inBuild(() => {
    log.notify('start', 'clean')
    log.notify('stop', 'clean')
    log.notify('start', 'render')
    log.warn('[epub:subchapter] is [deprecated]')
    log.error('Image not found [%s]', 'a.jpg')
  })
  log.printFailure(1)
}

// `bber serve`: a rebuild, with no sequence
const rebuild = (log, _streams, inBuild) => {
  inBuild(() => {
    log.notify('start', 'render')
    log.warn('w')
    log.notify('stop', 'render')
    log.notify('done', { state: STATE })
  })
}

// A command that is not a build (`bber check`, `bber toc`)
const command = (log) => {
  log.notice('Checking [%s]', 'config.yml')
  log.warn('`base_url` is now `web.url`')
  log.error('Invalid config')
  log.printFailure(1)
}

const SCENARIOS = { succeed, fail, rebuild, command }

// Runs `scenario` with a reporter writing to fake streams, and returns every
// write it made, readable
const run = (reporter, scenario, { tagged = false, ...options } = {}) => {
  const log = new Logger({ logLevel: 2, boringOutput: true, ...options })
  const out = fakeStream()
  const err = fakeStream()
  const streams = [out, err]
  const r =
    reporter === 'lines'
      ? new LinesReporter(log, out)
      : new CompactReporter(log, reporter === 'progress', out, streams)
  try {
    const inBuild = (fn) => (tagged ? log.withTarget('web', fn) : fn())
    SCENARIOS[scenario](log, { out, err }, inBuild)
  } finally {
    r.detach()
  }
  return out.chunks.map(readable)
}

describe.each(['progress', 'plain', 'lines'])('%s, one target', (reporter) => {
  test.each(Object.keys(SCENARIOS))('%s', (scenario) => {
    expect(run(reporter, scenario)).toMatchSnapshot()
  })

  test.each([1, 3, 4])('succeed at log level %d', (logLevel) => {
    expect(run(reporter, 'succeed', { logLevel })).toMatchSnapshot()
  })

  test('succeed with the summary', () => {
    expect(run(reporter, 'succeed', { summary: true })).toMatchSnapshot()
  })
})

// What the pipeline does since TASK-167: the build's events carry its target.
// With one target, nothing it prints changes
describe.each(['progress', 'plain', 'lines'])(
  '%s, one target, events tagged with it',
  (reporter) => {
    test.each(Object.keys(SCENARIOS))('%s', (scenario) => {
      expect(run(reporter, scenario, { tagged: true })).toEqual(
        run(reporter, scenario)
      )
    })

    test.each([1, 3, 4])('succeed at log level %d', (logLevel) => {
      expect(run(reporter, 'succeed', { logLevel, tagged: true })).toEqual(
        run(reporter, 'succeed', { logLevel })
      )
    })

    test('succeed with the summary', () => {
      expect(run(reporter, 'succeed', { summary: true, tagged: true })).toEqual(
        run(reporter, 'succeed', { summary: true })
      )
    })
  }
)
