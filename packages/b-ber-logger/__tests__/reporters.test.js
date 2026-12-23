/**
 * @jest-environment node
 */

// node: the spinner's timer is unref'd, and jsdom's timers have no `unref`

import { formatDuration } from '../src/format'
import Logger from '../src/Logger'
import { CompactReporter, LinesReporter } from '../src/reporters'

// The redrawing line's prefix: back to the start of the line, and clear it
const CLEAR = '\r\x1b[2K'

// A stream that records what is written to it. `columns` as a terminal has
const fakeStream = (columns = 100) => {
  const stream = {
    chunks: [],
    columns,
    write: jest.fn((chunk) => {
      stream.chunks.push(String(chunk))
      return true
    }),
    text: () => stream.chunks.join(''),
  }
  return stream
}

// What a terminal would show once the output had been written. Knows the
// sequences the reporter writes: `\r`, clear the line (`ESC[2K`), up n lines
// (`ESC[nA`) and clear to the end of the screen (`ESC[J`)
const screen = (text) => {
  const rows = ['']
  let row = 0
  let col = 0
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matches an ANSI escape
  for (const part of text.split(/(\n|\r|\x1b\[\d*[AJK]|\x1b\[2K)/)) {
    if (!part) continue
    if (part === '\n') {
      row += 1
      col = 0
      if (rows[row] === undefined) rows[row] = ''
    } else if (part === '\r') col = 0
    else if (part === '\x1b[2K') rows[row] = ''
    else if (part === '\x1b[J') {
      rows[row] = rows[row].slice(0, col)
      rows.length = row + 1
    } else if (part.startsWith('\x1b[') && part.endsWith('A')) {
      row -= Number(part.slice(2, -1))
    } else {
      rows[row] =
        rows[row].slice(0, col) + part + rows[row].slice(col + part.length)
      col += part.length
    }
  }
  while (rows.length && rows.at(-1) === '') rows.pop()
  return rows
}

const PLAN = [{ name: 'web', tasks: ['clean', 'render', 'web'] }]
const TWO = [
  { name: 'epub', tasks: ['clean', 'epub'] },
  { name: 'web', tasks: ['clean', 'web'] },
]
const STATE = {
  config: { theme: 'serif' },
  metadata: { json: () => [{ term: 'title', value: 'A Book' }] },
  toc: [{ title: 'One', name: 'one' }],
}

// Runs the tasks of each format in `plan` one after another, as b-ber-tasks'
// build does, calling `during(format, task)` inside each. `tagged`: each
// format's build inside `log.withTarget`, as b-ber-lib's runBuild runs it
const build = (log, plan, during = () => {}, { tagged = false } = {}) => {
  log.registerSequence(plan)
  for (const { name, tasks } of plan) {
    const run = () => {
      for (const task of tasks) {
        log.notify('start', task)
        during(name, task)
        log.notify('stop', task)
      }
      log.notify('done', { state: { ...STATE, build: name } })
    }
    if (tagged) log.withTarget(name, run)
    else run()
  }
}

// Runs `fn` in the build of `target`: what a concurrent build interleaves
const inTarget = (target, fn) => log.withTarget(target, fn)
const start = (target, task) =>
  inTarget(target, () => log.notify('start', task))
const finish = (target) =>
  inTarget(target, () =>
    log.notify('done', { state: { ...STATE, build: target } })
  )

let log
let reporter
let out
let err

// The logger's own default reporter writes to stdout: keep it quiet
let stdoutSpy
beforeAll(() => {
  stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
})
afterAll(() => stdoutSpy.mockRestore())

const setup = ({ live = false, columns, ...options } = {}) => {
  log = new Logger({ logLevel: 2, boringOutput: true, ...options })
  out = fakeStream(columns)
  err = fakeStream(columns)
  reporter = new CompactReporter(log, live, out, [out, err])
}

afterEach(() => {
  reporter?.detach()
  jest.useRealTimers()
})

describe('plain (CompactReporter, not live)', () => {
  test('holds warnings back, groups them, and ends with the result', () => {
    setup()
    build(log, PLAN, (_, task) => {
      if (task === 'render') {
        log.warn('[a] is deprecated')
        log.warn('[a] is deprecated')
        log.warn('another')
      }
    })

    expect(screen(out.text())).toEqual([
      'warn  [a] is deprecated ×2',
      'warn  another',
      expect.stringMatching(/^✓ Built web in \d+ms · 3 warnings$/),
    ])
  })

  test('never moves the cursor', () => {
    setup()
    build(log, TWO, () => log.warn('w'))
    expect(out.text()).not.toContain('\r')
    expect(out.text()).not.toContain('\x1b')
  })

  test('prints errors and notices as they happen', () => {
    setup()
    build(log, PLAN, (_, task) => {
      if (task === 'clean') log.notice('Applying [x]')
      if (task === 'render') log.warn('later')
      if (task === 'web') log.error('broken')
    })

    expect(screen(out.text())).toEqual([
      'info  Applying [x]',
      'error broken',
      'warn  later',
      expect.stringMatching(/^✓ Built web in \d+ms · 1 warning$/),
    ])
  })

  test('puts the count of a multi-line warning on its first line', () => {
    setup()
    build(log, PLAN, (_, task) => {
      if (task === 'clean') {
        log.warn('first line\nsecond line')
        log.warn('first line\nsecond line')
      }
    })

    expect(screen(out.text()).slice(0, 2)).toEqual([
      'warn  first line ×2',
      '      second line',
    ])
  })

  test('says where a failed build stopped, after its warnings', () => {
    setup()
    log.registerSequence(PLAN)
    log.notify('start', 'clean')
    log.notify('stop', 'clean')
    log.notify('start', 'render')
    log.warn('w')
    log.error('Image not found')
    log.printFailure(1)

    expect(screen(out.text())).toEqual([
      'error Image not found',
      'warn  w',
      expect.stringMatching(
        /^✗ Build failed at render \(2\/3\) after \d+ms · 1 warning$/
      ),
    ])
  })

  test('prints messages as they happen when no build is running', () => {
    setup()
    log.warn('not a build')
    log.printFailure(1)

    expect(screen(out.text())).toEqual([
      'warn  not a build',
      'error exited with code 1',
    ])
  })

  test('reports a rebuild that registered no sequence (bber serve)', () => {
    setup()
    log.notify('start', 'render')
    log.notify('stop', 'render')
    log.notify('done', { state: { ...STATE, build: 'web' } })

    expect(screen(out.text())).toEqual([
      expect.stringMatching(/^✓ Built web in \d+ms$/),
    ])
  })

  test('at log level 1 shows errors and the result, without warnings', () => {
    setup({ logLevel: 1 })
    build(log, PLAN, () => log.warn('w'))
    expect(screen(out.text())).toEqual([
      expect.stringMatching(/^✓ Built web in \d+ms$/),
    ])
  })

  test('prints nothing at log level 0', () => {
    setup({ logLevel: 0 })
    build(log, PLAN, () => {
      log.warn('w')
      log.error('e')
    })
    log.printFailure(1)
    expect(out.text()).toBe('')
  })

  test('prints the summary after the result when it is enabled', () => {
    setup({ summary: true })
    build(log, PLAN)

    const lines = screen(out.text())
    expect(lines[0]).toMatch(/^✓ Built web/)
    expect(lines).toContain('info  Stats')
    expect(lines).toContain('info  title: A Book')
  })
})

describe('progress (CompactReporter, live)', () => {
  test('draws a line for each task as it begins', () => {
    setup({ live: true })
    log.registerSequence(PLAN)
    log.notify('start', 'clean')
    log.notify('stop', 'clean')
    log.notify('start', 'render')

    expect(out.chunks).toEqual([
      `${CLEAR}⠋ [1/3] clean`,
      `${CLEAR}⠋ [2/3] render`,
    ])
  })

  test('pads the counter so the line does not shift', () => {
    setup({ live: true })
    log.registerSequence([{ name: 'web', tasks: new Array(12).fill('t') }])
    log.notify('start', 't')
    expect(out.text()).toBe(`${CLEAR}⠋ [ 1/12] t`)
  })

  test('prints a line above the redrawing one, and redraws it', () => {
    setup({ live: true })
    log.registerSequence(PLAN)
    log.notify('start', 'clean')
    log.error('broken')

    expect(out.chunks.slice(1)).toEqual([
      CLEAR,
      'error broken\n',
      `${CLEAR}⠋ [1/3] clean`,
    ])
  })

  test('ends with the result, and the line gone', () => {
    setup({ live: true })
    build(log, PLAN)

    expect(screen(out.text())).toEqual([
      expect.stringMatching(/^✓ Built web in \d+ms$/),
    ])
  })

  test('leaves out what does not fit in the terminal', () => {
    setup({ live: true, columns: 12 })
    log.registerSequence(PLAN)
    log.notify('start', 'a-long-task-name')
    expect(out.text()).toBe(`${CLEAR}⠋ [1/3]`)
  })

  test('turns the spinner on a timer, and stops it at the end', () => {
    jest.useFakeTimers()
    setup({ live: true })
    log.registerSequence(PLAN)
    log.notify('start', 'clean')
    jest.advanceTimersByTime(80)
    expect(out.chunks.at(-1)).toBe(`${CLEAR}⠙ [1/3] clean`)

    log.notify('stop', 'clean')
    log.notify('done', { state: STATE })
    expect(jest.getTimerCount()).toBe(0)
  })

  describe('output it does not write', () => {
    test('is written above the line, which is redrawn after it', () => {
      setup({ live: true })
      log.registerSequence(PLAN)
      log.notify('start', 'clean')
      err.write('Validating\n')

      expect(out.chunks.slice(1)).toEqual([CLEAR, `${CLEAR}⠋ [1/3] clean`])
      expect(err.chunks).toEqual(['Validating\n'])
    })

    test('is not drawn over while it has not ended its line', () => {
      jest.useFakeTimers()
      setup({ live: true })
      log.registerSequence(PLAN)
      log.notify('start', 'clean')
      out.write('Checking...')
      jest.advanceTimersByTime(800)
      log.warn('held, so nothing is printed')
      expect(out.text()).toBe(`${CLEAR}⠋ [1/3] clean${CLEAR}Checking...`)

      out.write(' done\n')
      const last = out.chunks.at(-1)
      expect(last.startsWith(CLEAR)).toBe(true)
      expect(last.endsWith(' [1/3] clean')).toBe(true)
    })

    test('a line it prints first finishes the line left open', () => {
      setup({ live: true })
      log.registerSequence(PLAN)
      log.notify('start', 'clean')
      out.write('Checking...')
      log.error('broken')
      expect(screen(out.text())).toEqual([
        'Checking...',
        'error broken',
        '⠋ [1/3] clean',
      ])
    })

    test('goes straight through once the build has finished', () => {
      setup({ live: true })
      const write = err.write
      build(log, PLAN)
      expect(err.write).toBe(write)
    })
  })
})

const THREE = [
  { name: 'epub', tasks: ['clean', 'render', 'epub'] },
  { name: 'web', tasks: ['clean', 'web'] },
  { name: 'reader', tasks: new Array(12).fill('t') },
]

// Two targets building at once: their events interleave. epub fails at
// render; web finishes. Both raise the same warning
const interleaved = () => {
  log.registerSequence(TWO)
  log.notice('Preparing [%s]', 'cover')
  start('epub', 'clean')
  start('web', 'clean')
  inTarget('epub', () => log.warn('[a] is deprecated'))
  inTarget('web', () => log.warn('[a] is deprecated'))
  inTarget('web', () => log.warn('only web'))
  start('epub', 'epub')
  inTarget('epub', () => log.error('Image not found [%s]', 'a.jpg'))
  inTarget('web', () => log.notice('Applying [x]'))
  start('web', 'web')
  finish('web')
}

describe('plain, several targets', () => {
  test('prints each target as it finishes, then the whole build', () => {
    setup()
    build(log, TWO, () => {}, { tagged: true })

    expect(screen(out.text())).toEqual([
      expect.stringMatching(/^✓ epub {2}\d+ms$/),
      expect.stringMatching(/^✓ web {3}\d+ms$/),
      expect.stringMatching(/^✓ Built 2 formats in \d+ms$/),
    ])
  })

  test('tags errors and notices, and a failed target as it fails', () => {
    setup()
    interleaved()
    log.printFailure(1)

    expect(screen(out.text())).toEqual([
      'info        Preparing [cover]',
      'error epub  Image not found [a.jpg]',
      expect.stringMatching(/^✗ epub {2}failed at epub \(2\/2\) after \d+ms$/),
      'info  web   Applying [x]',
      expect.stringMatching(/^✓ web {3}\d+ms$/),
      'warn  [a] is deprecated ×2 (epub, web)',
      'warn  only web (web)',
      expect.stringMatching(
        /^✗ 1 of 2 formats failed \(epub\) after \d+ms · 3 warnings$/
      ),
    ])
  })

  test('waits for the CLI to exit once a target has failed', () => {
    setup()
    interleaved()
    expect(screen(out.text()).at(-1)).toMatch(/^✓ web/)
  })

  test('says which targets were never built', () => {
    setup()
    log.registerSequence(THREE)
    start('epub', 'clean')
    inTarget('epub', () => log.error('broken'))
    log.printFailure(1)

    expect(screen(out.text())).toEqual([
      'error epub    broken',
      expect.stringMatching(/^✗ epub {4}failed at clean \(1\/3\) after \d+ms$/),
      '- web     not built',
      '- reader  not built',
      expect.stringMatching(/^✗ 1 of 3 formats failed \(epub\) after \d+ms$/),
    ])
  })

  test('a target running when the CLI exits failed there', () => {
    setup()
    log.registerSequence(TWO)
    start('epub', 'clean')
    // Not reported in a target's build: nothing says whose it is
    log.error('broken')
    log.printFailure(1)

    expect(screen(out.text())).toEqual([
      'error       broken',
      expect.stringMatching(/^✗ epub {2}failed at clean \(1\/2\) after \d+ms$/),
      '- web   not built',
      expect.stringMatching(/^✗ 1 of 2 formats failed \(epub\) after \d+ms$/),
    ])
  })

  test('attributes untagged progress to the next target, one after another', () => {
    setup()
    build(log, TWO, (_format, task) => {
      if (task === 'clean') log.warn('same')
    })

    expect(screen(out.text())).toEqual([
      expect.stringMatching(/^✓ epub {2}\d+ms$/),
      expect.stringMatching(/^✓ web {3}\d+ms$/),
      'warn  same ×2',
      expect.stringMatching(/^✓ Built 2 formats in \d+ms · 2 warnings$/),
    ])
  })

  test('prints the summary of each target in its column', () => {
    setup({ summary: true })
    build(log, TWO, () => {}, { tagged: true })
    const lines = screen(out.text())
    expect(lines).toContain('info  epub  Stats')
    expect(lines).toContain('info  web   title: A Book')
  })
})

describe('progress, several targets', () => {
  test('draws a line for each target that has started', () => {
    setup({ live: true })
    log.registerSequence(THREE)
    start('epub', 'clean')
    expect(screen(out.text())).toEqual(['⠋ epub    [1/3]   clean'])

    start('reader', 't')
    start('epub', 'render')
    expect(screen(out.text())).toEqual([
      '⠋ epub    [2/3]   render',
      '⠋ reader  [ 1/12] t',
    ])
  })

  test('prints errors above the block, tagged, and redraws it', () => {
    setup({ live: true })
    interleaved()

    expect(screen(out.text())).toEqual([
      'info        Preparing [cover]',
      'error epub  Image not found [a.jpg]',
      'info  web   Applying [x]',
      expect.stringMatching(/^✗ epub {2}failed at epub \(2\/2\) after \d+ms$/),
      expect.stringMatching(/^✓ web {3}\d+ms$/),
    ])
  })

  test('ends with each target, the warnings, the failures, and the result', () => {
    setup({ live: true })
    interleaved()
    log.printFailure(1)

    expect(screen(out.text())).toEqual([
      'info        Preparing [cover]',
      'error epub  Image not found [a.jpg]',
      'info  web   Applying [x]',
      expect.stringMatching(/^✓ web {3}\d+ms$/),
      'warn  [a] is deprecated ×2 (epub, web)',
      'warn  only web (web)',
      expect.stringMatching(/^✗ epub {2}failed at epub \(2\/2\) after \d+ms$/),
      expect.stringMatching(
        /^✗ 1 of 2 formats failed \(epub\) after \d+ms · 3 warnings$/
      ),
    ])
  })

  test('ends a build where every target succeeded', () => {
    jest.useFakeTimers()
    setup({ live: true })
    log.registerSequence(TWO)
    start('epub', 'clean')
    start('web', 'clean')
    inTarget('web', () => log.warn('w'))
    finish('web')
    finish('epub')

    expect(screen(out.text())).toEqual([
      expect.stringMatching(/^✓ epub {2}\d+ms$/),
      expect.stringMatching(/^✓ web {3}\d+ms$/),
      'warn  w (web)',
      expect.stringMatching(/^✓ Built 2 formats in \d+ms · 1 warning$/),
    ])
    expect(jest.getTimerCount()).toBe(0)
  })

  test('erases the whole block before printing above it', () => {
    setup({ live: true })
    log.registerSequence(TWO)
    start('epub', 'clean')
    start('web', 'clean')
    inTarget('web', () => log.error('broken'))

    const printed = out.chunks.indexOf('error web   broken\n')
    expect(out.chunks[printed - 1]).toBe('\r\x1b[1A\x1b[J')
  })

  test('keeps output it does not write above the block', () => {
    setup({ live: true })
    log.registerSequence(TWO)
    start('epub', 'clean')
    start('web', 'clean')
    out.write('Validating\n')

    expect(screen(out.text())).toEqual([
      'Validating',
      '⠋ epub  [1/2] clean',
      '⠋ web   [1/2] clean',
    ])
  })

  test('leaves out of each line what does not fit in the terminal', () => {
    setup({ live: true, columns: 20 })
    log.registerSequence(TWO)
    start('epub', 'a-long-task-name')
    expect(screen(out.text())).toEqual(['⠋ epub  [1/2]'])
  })
})

describe('lines, several targets', () => {
  const setupLines = (options = {}) => {
    log = new Logger({ logLevel: 3, boringOutput: true, ...options })
    out = fakeStream()
    reporter = new LinesReporter(log, out)
  }
  // Without the timestamps and the task times
  const lines = () =>
    out
      .text()
      .replace(/\[[^\]]+Z\] /g, '')
      .replace(/\(\d+\.\d+ms\)/g, '(T)')
      .trimEnd()
      .split('\n')

  test('puts the target after the label, blank outside any target', () => {
    setupLines()
    log.registerSequence(TWO)
    start('epub', 'clean')
    inTarget('epub', () => log.warn('careful\nsecond line'))
    log.notice('outside')
    inTarget('epub', () => log.notify('stop', 'clean'))
    finish('epub')
    start('web', 'clean')
    finish('web')
    log.notice('after')

    expect(lines()).toEqual([
      'info        Preparing to run 4 tasks',
      'warn  epub  careful',
      '            second line',
      'info        outside',
      'info  epub  clean done (T)',
      'info  epub  Build succeeded',
      'info  web   Build succeeded',
      // Every target has finished
      'info  after',
    ])
  })

  test('has no column for a build of one target', () => {
    setupLines()
    log.registerSequence(PLAN)
    start('web', 'clean')
    inTarget('web', () => log.warn('w'))
    finish('web')
    expect(lines()).toEqual([
      'info  Preparing to run 3 tasks',
      'warn  w',
      'info  Build succeeded',
    ])
  })
})

describe('log.configure({ reporter })', () => {
  test('replaces the reporter, which stops listening', () => {
    const logger = new Logger({ boringOutput: true })
    const before = logger.listenerCount('message')
    logger.configure({ reporter: 'plain' })
    logger.configure({ reporter: 'progress' })
    logger.configure({ reporter: 'lines' })
    expect(logger.listenerCount('message')).toBe(before)
  })
})

describe('formatDuration', () => {
  test.each([
    [12.4, '12ms'],
    [999, '999ms'],
    [4210, '4.2s'],
    [59_940, '59.9s'],
    [72_000, '1m 12s'],
  ])('%d ms is %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text)
  })
})
