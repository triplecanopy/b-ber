#!/usr/bin/env node

// Writes CHANGELOG.md from the commits on main (TASK-045).
//
// Every PR is squash-merged, so each commit on main is one PR. Its subject is
// the PR title, which CI requires to be a conventional commit header
// (`--check-pr`, below). Its body is the PR's commit messages, so a
// `BREAKING CHANGE:` footer written in any of them survives the squash and is
// found here.
//
// A release's section lists features, fixes, performance work and reverts,
// grouped by package scope, and every breaking change whatever its type. The
// rest (chore, docs, test, refactor, ci, build, style) is not for the people
// who use b-ber and is left out.
//
//   node scripts/changelog.js                  prepend the release in lerna.json
//   node scripts/changelog.js --version 5.0.0  prepend that version instead
//   node scripts/changelog.js --stdout         print the section, write nothing
//   node scripts/changelog.js --all            rewrite the whole file from tags
//   node scripts/changelog.js --notes 5.0.0    print a released section
//   node scripts/changelog.js --bump           major, minor or patch since the
//                                              last tag
//   node scripts/changelog.js --check-pr       check $PR_TITLE against the PR's
//                                              commit messages, one JSON string
//                                              a line on stdin
//
// Text written by hand under a `## Unreleased` heading at the top of the file
// becomes the start of the next release's section. That is where a migration
// guide goes, ahead of the release that needs it.
//
// No dependencies, deliberately: the parse is small, and conventional-changelog
// could not read the `TASK-NNN:` titles that main's history is full of.

const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const FILE = path.join(ROOT, 'CHANGELOG.md')
const REPO = 'https://github.com/triplecanopy/b-ber'

// The types @commitlint/config-conventional accepts.
const TYPES = [
  'feat',
  'fix',
  'perf',
  'revert',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'chore',
  'style',
]

// The sections a release shows, in order. Other types appear only when they
// break something.
const SECTIONS = [
  ['feat', 'Features'],
  ['fix', 'Bug fixes'],
  ['perf', 'Performance'],
  ['revert', 'Reverts'],
]

// commitlint's default header-max-length. GitHub appends ` (#NNN)` to the
// title when it squashes, which commitlint never sees, so it is not counted.
const MAX_TITLE = 100

const HEADER = /^(?<type>[a-z]+)(?:\((?<scope>[^()\s]+)\))?(?<bang>!)?: (?<subject>\S.*)$/
// Squash merges before TASK-045 were titled `TASK-NNN: Sentence (#PR)`, or
// several IDs joined by commas.
const LEGACY = /^TASK-\d+(?:,\s*(?:and\s+)?TASK-\d+)*:\s*(?<subject>\S.*)$/
// GitHub's squash body lists the PR's commits as `* <message>`.
const BULLET = /^\* (?<header>.+)$/
const PR_SUFFIX = /\s+\(#(?<pr>\d+)\)$/
const NOTE = /^BREAKING[ -]CHANGE:\s*(?<text>.*)$/
const TRAILER = /^[A-Z][A-Za-z-]+: \S/

const git = (args, cwd = ROOT) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })

function parseHeader(line) {
  const match = HEADER.exec(line.trim())
  if (!match || !TYPES.includes(match.groups.type)) return null
  const { type, scope = null, bang, subject } = match.groups
  return { type, scope, breaking: Boolean(bang), subject }
}

// Every `BREAKING CHANGE:` paragraph in a message. A note runs to the next
// blank line, bullet or trailer (`Co-Authored-By:`), so the squash body's
// other commits and their attribution do not leak into it.
function breakingNotes(body) {
  const notes = []
  let current = null
  for (const line of body.split('\n')) {
    const note = NOTE.exec(line)
    if (note) {
      current = [note.groups.text]
      notes.push(current)
      continue
    }
    if (!current) continue
    if (line.trim() === '' || BULLET.test(line) || TRAILER.test(line)) {
      current = null
      continue
    }
    current.push(line.trim())
  }
  return notes.map((lines) => lines.join(' ').trim()).filter(Boolean)
}

// One commit on main. Returns null for anything that is not a change: release
// commits, merges, and the free-form subjects from before conventional commits.
function parseCommit(message, sha = '') {
  const [first = '', ...rest] = message.replace(/\r\n/g, '\n').split('\n')
  const body = rest.join('\n')

  let subjectLine = first.trim()
  let pr = null
  const suffix = PR_SUFFIX.exec(subjectLine)
  if (suffix) {
    pr = Number(suffix.groups.pr)
    subjectLine = subjectLine.slice(0, suffix.index)
  }

  const notes = breakingNotes(body)
  const header = parseHeader(subjectLine)
  if (header) {
    return { ...header, breaking: header.breaking || notes.length > 0, notes, pr, sha }
  }

  // A legacy `TASK-NNN:` title says nothing about the change, so take the type
  // and scope from the most significant commit in the squash body.
  const legacy = LEGACY.exec(subjectLine)
  if (!legacy) return null
  const commits = body
    .split('\n')
    .map((line) => BULLET.exec(line))
    .filter(Boolean)
    .map((match) => parseHeader(match.groups.header))
    .filter(Boolean)
  if (commits.length === 0) return null
  const rank = (c) => TYPES.indexOf(c.type)
  const lead = commits.reduce((best, c) => (rank(c) < rank(best) ? c : best))
  // One package's change keeps its scope. A PR whose leading commits span
  // packages is a monorepo change, not the first package it happened to touch.
  const scopes = new Set(commits.filter((c) => c.type === lead.type).map((c) => c.scope))
  return {
    type: lead.type,
    scope: scopes.size === 1 ? lead.scope : 'monorepo',
    breaking: commits.some((c) => c.breaking) || notes.length > 0,
    subject: lowerFirst(legacy.groups.subject),
    notes,
    pr,
    sha,
  }
}

// Legacy titles are sentence case; conventional subjects are not.
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

function bumpFor(changes) {
  if (changes.some((c) => c.breaking)) return 'major'
  if (changes.some((c) => c.type === 'feat')) return 'minor'
  return 'patch'
}

// Subjects name things like <dist>/<target>/, which GitHub would otherwise
// render as an HTML tag and drop. Inside a code span the backslash would show,
// so the odd-numbered pieces of a split on backticks are left alone.
const escape = (text) =>
  text
    .split('`')
    .map((piece, i) => (i % 2 ? piece : piece.replace(/</g, '\\<')))
    .join('`')

function link(change) {
  if (change.pr) return ` ([#${change.pr}](${REPO}/pull/${change.pr}))`
  if (change.sha) return ` ([${change.sha.slice(0, 7)}](${REPO}/commit/${change.sha}))`
  return ''
}

function entry(change, text) {
  const scope = change.scope ? `**${change.scope}:** ` : ''
  return `- ${scope}${escape(text)}${link(change)}`
}

const byScope = (a, b) =>
  (a.scope ?? '').localeCompare(b.scope ?? '') || a.subject.localeCompare(b.subject)

// A release's whole section, heading included.
function renderRelease({ version, previous, date, changes, intro = '' }) {
  const title = previous
    ? `[${version}](${REPO}/compare/v${previous}...v${version})`
    : version
  const parts = [`## ${title} (${date})`]
  if (intro.trim()) parts.push(intro.trim())

  const breaking = changes.filter((c) => c.breaking).sort(byScope)
  if (breaking.length > 0) {
    const lines = breaking.flatMap((c) =>
      c.notes.length > 0 ? c.notes.map((note) => entry(c, note)) : [entry(c, c.subject)]
    )
    parts.push(`### Breaking changes\n\n${lines.join('\n')}`)
  }

  for (const [type, heading] of SECTIONS) {
    const listed = changes.filter((c) => c.type === type).sort(byScope)
    if (listed.length > 0) {
      parts.push(`### ${heading}\n\n${listed.map((c) => entry(c, c.subject)).join('\n')}`)
    }
  }

  if (parts.length === 1) parts.push('No user-facing changes.')
  return `${parts.join('\n\n')}\n`
}

// Releases are the stable `vX.Y.Z` tags reachable from HEAD. Prereleases are
// canaries and are not listed; the lts-2 branch's 2.0.x tags are not on main.
const STABLE = /^v(\d+)\.(\d+)\.(\d+)$/

function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i]
  return 0
}

function releasedVersions(cwd) {
  return git(['tag', '--merged', 'HEAD', '--list', 'v*'], cwd)
    .split('\n')
    .filter((tag) => STABLE.test(tag))
    .map((tag) => tag.slice(1))
    .sort(compareVersions)
}

// The non-merge commits in `from..to`. Not first-parent: 4.0.0 arrived as one
// merge of the feat/upgrades branch, and its changes are that branch's commits.
function changesBetween(from, to, cwd) {
  const range = from ? `${from}..${to}` : to
  const out = git(['log', '--no-merges', '--format=%H%x1f%B%x1e', range], cwd)
  return out
    .split('\x1e')
    .map((record) => record.replace(/^\n/, ''))
    .filter(Boolean)
    .map((record) => {
      const [sha, message] = record.split('\x1f')
      return parseCommit(message, sha)
    })
    .filter(Boolean)
}

const tagDate = (version, cwd) => git(['log', '-1', '--format=%cs', `v${version}`], cwd).trim()
const today = () => new Date().toISOString().slice(0, 10)

// Splits the file at its `## ` headings. The first part is anything above the
// first release: the `## Unreleased` section, when there is one.
function sections(text) {
  const out = []
  for (const block of text.split(/^(?=## )/m)) if (block.trim()) out.push(block)
  return out
}

const UNRELEASED = /^## Unreleased[^\n]*\n/
const versionOf = (section) => /^## \[?(\d+\.\d+\.\d+)/.exec(section)?.[1] ?? null

// Puts `version`'s section at the top of the file, taking any `## Unreleased`
// text as its intro. A section already there for the version is an error, not
// rewritten: its intro, the Unreleased text, would be lost. The release
// workflow runs on a fresh checkout of main, which never has one.
function prepend(text, { version, previous, date, changes }) {
  let rest = sections(text)
  let intro = ''
  if (rest[0] && UNRELEASED.test(rest[0])) {
    intro = rest[0].replace(UNRELEASED, '')
    rest = rest.slice(1)
  }
  if (rest.some((s) => versionOf(s) === version)) {
    throw new Error(`CHANGELOG.md already has a section for ${version}; edit it there`)
  }
  const section = renderRelease({ version, previous, date, changes, intro })
  return [section, ...rest].map((s) => s.trimEnd()).join('\n\n') + '\n'
}

// The body of a released section, for the GitHub Release.
function notesFor(text, version) {
  const section = sections(text).find((s) => versionOf(s) === version)
  if (!section) return null
  return `${section.replace(/^## [^\n]*\n/, '').trim()}\n`
}

// The whole file, every release from its tag. Keeps the `## Unreleased` text.
function rebuild(text, cwd) {
  const versions = releasedVersions(cwd)
  const released = versions.map((version, i) => {
    const previous = versions[i - 1] ?? null
    return renderRelease({
      version,
      previous,
      date: tagDate(version, cwd),
      changes: changesBetween(previous && `v${previous}`, `v${version}`, cwd),
    })
  })
  const head = sections(text)[0]
  const unreleased = head && UNRELEASED.test(head) ? [head] : []
  return [...unreleased, ...released.reverse()].map((s) => s.trimEnd()).join('\n\n') + '\n'
}

// A PR's title, which becomes the squash commit's subject, against its commit
// messages, which become the body. Returns the problems found.
function checkPullRequest(title, messages) {
  const problems = []
  const subject = title.trim().replace(PR_SUFFIX, '')
  const header = parseHeader(subject)
  if (!header) {
    problems.push(
      `The title is not a conventional commit header: "${subject}". Write ` +
        '`<type>(<scope>): <subject>`, where <type> is one of ' +
        `${TYPES.join(', ')}, e.g. \`feat(lib): builds every target at once (TASK-166)\`.`
    )
    return problems
  }
  if (subject.length > MAX_TITLE) {
    problems.push(`The title is ${subject.length} characters; keep it to ${MAX_TITLE}.`)
  }
  const notes = messages.flatMap(breakingNotes)
  const breakingCommit = messages.some((m) => parseHeader(m.split('\n')[0])?.breaking)
  if (header.breaking && notes.length === 0) {
    problems.push(
      'The title says this breaks something (`!`), but no commit has a ' +
        '`BREAKING CHANGE:` footer. Add one saying what a project has to change; ' +
        'it is what the changelog shows.'
    )
  }
  if (!header.breaking && (notes.length > 0 || breakingCommit)) {
    problems.push(
      'A commit marks a breaking change, but the title does not. Add `!` after ' +
        'the type or scope, e.g. `feat(lib)!: …`, so the release is a major one.'
    )
  }
  return problems
}

function option(name) {
  const at = process.argv.indexOf(name)
  return at === -1 ? undefined : process.argv[at + 1]
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function main() {
  const has = (flag) => process.argv.includes(flag)
  const text = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : ''

  if (has('--check-pr')) {
    // One JSON string per line, as `gh api … --jq '.[].commit.message | @json'`
    // prints the PR's commit messages.
    const messages = (await readStdin())
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line))
    const problems = checkPullRequest(process.env.PR_TITLE ?? '', messages)
    for (const problem of problems) console.error(problem)
    if (problems.length === 0) console.log('PR title OK')
    process.exitCode = problems.length === 0 ? 0 : 1
    return
  }

  if (has('--notes')) {
    const version = option('--notes')
    const notes = version && notesFor(text, version)
    if (!notes) throw new Error(`CHANGELOG.md has no section for ${version}`)
    process.stdout.write(notes)
    return
  }

  const versions = releasedVersions()
  const last = versions.at(-1) ?? null
  const changes = changesBetween(last && `v${last}`, 'HEAD')

  if (has('--bump')) {
    console.log(bumpFor(changes))
    return
  }

  if (has('--all')) {
    fs.writeFileSync(FILE, rebuild(text))
    return
  }

  const version = option('--version') ?? require(path.join(ROOT, 'lerna.json')).version
  if (versions.includes(version)) {
    throw new Error(`v${version} is already tagged; bump the version first`)
  }
  const release = { version, previous: last, date: today(), changes }
  if (has('--stdout')) {
    process.stdout.write(renderRelease(release))
    return
  }
  fs.writeFileSync(FILE, prepend(text, release))
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}

module.exports = {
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
}
