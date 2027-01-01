const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const {
  breakingNotes,
  bumpFor,
  changesBetween,
  checkPullRequest,
  notesFor,
  parseCommit,
  parseHeader,
  prepend,
  rebuild,
  releasedVersions,
  renderRelease,
} = require('../changelog')

// The shape GitHub gives a squash merge of several commits: the PR title, then
// each commit's message as a `* ` bullet.
const squash = (title, ...commits) => `${title}\n\n${commits.map((c) => `* ${c}`).join('\n\n')}\n`

describe('changelog parseHeader', () => {
  test('reads type, scope, ! and subject', () => {
    expect(parseHeader('feat(lib)!: builds every target at once')).toEqual({
      type: 'feat',
      scope: 'lib',
      breaking: true,
      subject: 'builds every target at once',
    })
    expect(parseHeader('fix: rounds the index')).toMatchObject({ type: 'fix', scope: null })
  })

  test.each([
    'TASK-169: Move every target', // the old PR title convention
    'feature(lib): unknown type',
    'feat(lib):no space',
    'feat(lib): ',
    '5.0.0',
    'Merge branch main',
  ])('rejects %j', (line) => {
    expect(parseHeader(line)).toBeNull()
  })
})

describe('changelog breakingNotes', () => {
  test('ends a note at a blank line, a bullet or a trailer', () => {
    const body = [
      'Some body.',
      '',
      'BREAKING CHANGE: output moves from <dist>-<target>/',
      'to <dist>/<target>/.',
      '',
      'Co-Authored-By: Someone <a@example.com>',
      '',
      '* test(lib): another commit',
      'BREAKING-CHANGE: second note',
      'Co-Authored-By: Someone <a@example.com>',
    ].join('\n')
    expect(breakingNotes(body)).toEqual([
      'output moves from <dist>-<target>/ to <dist>/<target>/.',
      'second note',
    ])
  })

  test('finds nothing in an ordinary body', () => {
    expect(breakingNotes('A change.\n\nCo-Authored-By: x <y@z>')).toEqual([])
  })
})

describe('changelog parseCommit', () => {
  test('a conventional squash title, with its PR number', () => {
    const change = parseCommit('fix(tasks): binds the dev server to localhost (#882)', 'abc')
    expect(change).toMatchObject({
      type: 'fix',
      scope: 'tasks',
      subject: 'binds the dev server to localhost',
      breaking: false,
      pr: 882,
      sha: 'abc',
    })
  })

  test('a footer in the squash body makes it breaking', () => {
    const message = squash(
      'feat(monorepo)!: moves output under <dist>/<target>/ (#913)',
      'feat(monorepo): moves output\n\nBREAKING CHANGE: output moves.\n\nCo-Authored-By: x <y@z>'
    )
    expect(parseCommit(message)).toMatchObject({ breaking: true, notes: ['output moves.'], pr: 913 })
  })

  test('a footer without ! in the title still counts', () => {
    const message = 'feat(lib): renames a key\n\nBREAKING CHANGE: `a` is now `b`.'
    expect(parseCommit(message)).toMatchObject({ breaking: true })
  })

  describe('a legacy TASK-NNN title', () => {
    test('takes its type and scope from the leading commit in the body', () => {
      const message = squash(
        'TASK-166: Build targets concurrently (#907)',
        'test(tasks): renders every target at once',
        'feat(lib): builds targets at once',
        'docs(monorepo): says so'
      )
      expect(parseCommit(message)).toMatchObject({
        type: 'feat',
        scope: 'lib',
        subject: 'build targets concurrently',
        pr: 907,
      })
    })

    test('is a monorepo change when its leading commits span packages', () => {
      const message = squash(
        'TASK-119: Make npm run typecheck green (#724)',
        'fix(grammar-vimeo): types the embed',
        'fix(lib): types the config'
      )
      expect(parseCommit(message)).toMatchObject({ type: 'fix', scope: 'monorepo' })
    })

    test('several task IDs', () => {
      const message = squash('TASK-180, TASK-181, TASK-183: One config schema (#875)', 'feat(lib): adds it')
      expect(parseCommit(message)).toMatchObject({ subject: 'one config schema' })
    })

    test('is breaking when a commit in it is', () => {
      const message = squash('TASK-1: Thing (#1)', 'feat(lib)!: removes it')
      expect(parseCommit(message)).toMatchObject({ breaking: true })
    })

    test('with no conventional commits in the body is skipped', () => {
      expect(parseCommit('TASK-1: Thing (#1)\n\nfree text')).toBeNull()
    })
  })

  test.each(['5.0.0', '4.0.3 (#600)', 'adds a thing', 'Merge pull request #1'])(
    'skips %j',
    (message) => {
      expect(parseCommit(message)).toBeNull()
    }
  )
})

describe('changelog bumpFor', () => {
  const c = (type, breaking = false) => ({ type, breaking })
  test.each([
    [[c('fix'), c('chore', true)], 'major'],
    [[c('fix'), c('feat')], 'minor'],
    [[c('fix'), c('docs')], 'patch'],
    [[], 'patch'],
  ])('%j → %s', (changes, bump) => {
    expect(bumpFor(changes)).toBe(bump)
  })
})

describe('changelog renderRelease', () => {
  const change = (fields) => ({ scope: null, breaking: false, notes: [], pr: null, sha: '', ...fields })

  test('sections in order, grouped by scope, with links; other types left out', () => {
    const out = renderRelease({
      version: '5.0.0',
      previous: '4.0.3',
      date: '2026-12-31',
      changes: [
        change({ type: 'fix', scope: 'tasks', subject: 'fixes b', pr: 2 }),
        change({ type: 'feat', scope: 'lib', subject: 'adds a', sha: 'abcdef1234' }),
        change({ type: 'fix', scope: 'cli', subject: 'fixes a', pr: 1 }),
        change({ type: 'docs', scope: 'monorepo', subject: 'documents it' }),
        change({ type: 'chore', scope: 'deps', subject: 'updates x' }),
      ],
    })
    expect(out).toBe(
      [
        '## [5.0.0](https://github.com/triplecanopy/b-ber/compare/v4.0.3...v5.0.0) (2026-12-31)',
        '',
        '### Features',
        '',
        '- **lib:** adds a ([abcdef1](https://github.com/triplecanopy/b-ber/commit/abcdef1234))',
        '',
        '### Bug fixes',
        '',
        '- **cli:** fixes a ([#1](https://github.com/triplecanopy/b-ber/pull/1))',
        '- **tasks:** fixes b ([#2](https://github.com/triplecanopy/b-ber/pull/2))',
        '',
      ].join('\n')
    )
  })

  test('lists a breaking change of any type, by its notes', () => {
    const out = renderRelease({
      version: '5.0.0',
      previous: '4.0.3',
      date: '2026-12-31',
      changes: [
        change({ type: 'chore', breaking: true, subject: 'drops node 20' }),
        change({ type: 'feat', scope: 'lib', breaking: true, subject: 'x', notes: ['`a` is now `b`'], pr: 9 }),
      ],
    })
    expect(out).toContain(
      '### Breaking changes\n\n- drops node 20\n- **lib:** `a` is now `b` ([#9](https://github.com/triplecanopy/b-ber/pull/9))'
    )
  })

  test('escapes < so GitHub does not read it as a tag', () => {
    const out = renderRelease({
      version: '1.0.0',
      previous: null,
      date: 'd',
      changes: [change({ type: 'feat', subject: 'writes <dist>/<target>/, not `<dist>-<target>`' })],
    })
    expect(out).toContain('- writes \\<dist>/\\<target>/, not `<dist>-<target>`')
    expect(out.startsWith('## 1.0.0 (d)')).toBe(true)
  })

  test('says so when nothing is user-facing', () => {
    expect(renderRelease({ version: '1.0.1', previous: '1.0.0', date: 'd', changes: [] })).toContain(
      'No user-facing changes.'
    )
  })
})

describe('changelog prepend and notesFor', () => {
  const feat = { type: 'feat', scope: 'lib', subject: 'adds it', breaking: false, notes: [], pr: 5, sha: '' }
  const release = { version: '5.0.0', previous: '4.0.3', date: '2026-12-31', changes: [feat] }
  const file = '## [4.0.3](x) (2026-09-21)\n\n### Bug fixes\n\n- fixes it\n'

  test('puts the release on top', () => {
    const out = prepend(file, release)
    expect(out.indexOf('## [5.0.0]')).toBe(0)
    expect(out).toContain('\n\n## [4.0.3](x)')
  })

  test('takes the Unreleased text as the release intro', () => {
    const out = prepend(`## Unreleased\n\n### Upgrading\n\n- rename a key\n\n${file}`, release)
    expect(out).not.toContain('Unreleased')
    expect(out).toMatch(/^## \[5\.0\.0\][^\n]*\n\n### Upgrading\n\n- rename a key\n\n### Features/)
  })

  test('refuses to write a version twice, which would lose its intro', () => {
    const once = prepend(`## Unreleased\n\nNotes.\n\n${file}`, release)
    expect(() => prepend(once, release)).toThrow('already has a section for 5.0.0')
  })

  test('notesFor gives the section without its heading', () => {
    const out = prepend(file, release)
    expect(notesFor(out, '4.0.3')).toBe('### Bug fixes\n\n- fixes it\n')
    expect(notesFor(out, '5.0.0')).toMatch(/^### Features/)
    expect(notesFor(out, '9.9.9')).toBeNull()
  })
})

describe('changelog checkPullRequest', () => {
  const footer = 'feat(lib): renames\n\nBREAKING CHANGE: `a` is now `b`.'

  test('accepts a conventional title', () => {
    expect(checkPullRequest('feat(lib): builds at once (TASK-166)', ['feat(lib): x'])).toEqual([])
  })

  test('ignores the PR number GitHub appends', () => {
    expect(checkPullRequest('fix(cli): exits 1 (#12)', [])).toEqual([])
  })

  test('rejects the old TASK-NNN title', () => {
    const [problem] = checkPullRequest('TASK-166: Build targets concurrently', [])
    expect(problem).toMatch(/not a conventional commit header/)
  })

  test('rejects a title over 100 characters', () => {
    const [problem] = checkPullRequest(`fix(cli): ${'x'.repeat(95)}`, [])
    expect(problem).toMatch(/105 characters/)
  })

  test('accepts ! with a footer', () => {
    expect(checkPullRequest('feat(lib)!: renames a key', ['test(lib): x', footer])).toEqual([])
  })

  test('rejects ! without a footer', () => {
    const [problem] = checkPullRequest('feat(lib)!: renames a key', ['feat(lib)!: renames'])
    expect(problem).toMatch(/no commit has a `BREAKING CHANGE:` footer/)
  })

  test.each([
    ['a footer', footer],
    ['a ! commit', 'feat(lib)!: renames'],
  ])('rejects %s without ! in the title', (_, message) => {
    const problems = checkPullRequest('feat(lib): renames a key', [message])
    expect(problems.join('\n')).toMatch(/the title does not/)
  })
})

describe('changelog against a git repository', () => {
  let dir
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  const commit = (message) => {
    writeFileSync(path.join(dir, 'file'), message)
    git('add', 'file')
    git('commit', '-q', '-m', message)
  }

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'changelog-'))
    git('init', '-q')
    git('config', 'user.email', 'test@example.com')
    git('config', 'user.name', 'test')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'tag.gpgsign', 'false')
    commit('feat(lib): first feature')
    git('tag', 'v1.0.0')
    commit('fix(cli): a fix (#2)')
    commit('chore(deps): updates x (#3)')
    git('tag', 'v1.0.1')
    git('tag', 'v1.1.0-canary.0')
    commit(squash('TASK-9: Add a thing (#4)', 'feat(tasks): adds it'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  test('releasedVersions lists stable tags in version order', () => {
    git('tag', 'v1.0.10', 'v1.0.1')
    expect(releasedVersions(dir)).toEqual(['1.0.0', '1.0.1', '1.0.10'])
  })

  test('changesBetween reads each commit once, newest first', () => {
    const changes = changesBetween('v1.0.0', 'HEAD', dir)
    expect(changes.map((c) => c.subject)).toEqual(['add a thing', 'updates x', 'a fix'])
    expect(changes[0].sha).toMatch(/^[0-9a-f]{40}$/)
  })

  test('rebuild writes every release and keeps the Unreleased text', () => {
    const out = rebuild('## Unreleased\n\nUpgrade notes.\n\n## [0.0.1] old\n', dir)
    expect(out).toMatch(/^## Unreleased\n\nUpgrade notes\.\n\n## \[1\.0\.1\]/)
    expect(out).toContain('- **cli:** a fix')
    expect(out).toMatch(/## 1\.0\.0 \(\d{4}-\d{2}-\d{2}\)\n\n### Features\n\n- \*\*lib:\*\* first feature/)
    expect(out).not.toContain('0.0.1')
    expect(out).not.toContain('add a thing')
  })
})
