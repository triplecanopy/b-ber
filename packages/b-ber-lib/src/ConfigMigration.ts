// Reads the old config.yml keys (TASK-162, TASK-181). Every key an existing
// project sets keeps working: it is mapped to its new key when the file is
// read, with one warning naming the replacement. Keep the mapping for at least
// one major release.
//
// Every project `bber new` scaffolded pins every default, so most projects
// set most of these keys. A key whose value is the old default changes
// nothing, and is dropped without a warning; the new key's default is the
// same value. The URL keys are the exception. `remote_url`'s old default,
// `http://localhost:4000/`, is dropped, and `url` is `/` (TASK-169).
// `base_url` and `reader_url` follow `url` now, so their old default, and a
// URL naming the pre-5.0 `<dist>-<target>` directory, are dropped with a
// warning.

import { targetURL } from './ConfigSchema'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype

const isEqual = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

const show = (value: unknown): string => JSON.stringify(value)

// `paper_size` → `paperSize`, as Calibre's options are now named
const camelCase = (key: string): string =>
  key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())

// The reader's buttons, by the old key's nesting
const CONTROLS = {
  header_icons: ['home', 'toc', 'info'],
  footer_icons: ['chapter', 'page'],
} as const

interface Migration {
  // The file as it was read
  raw: Record<string, unknown>
  config: Record<string, unknown>
  warnings: string[]
}

// Sets `value` at `section.key` unless the new key is already set, which wins
function place(
  m: Migration,
  old: string,
  path: [string] | [string, string],
  value: unknown,
  note = ''
): void {
  const [first, second] = path
  const name = path.join('.')
  if (second === undefined) {
    if (m.config[first] !== undefined) {
      m.warnings.push(
        `\`${old}\` is now \`${name}\`, which is also set. \`${old}\` is ignored`
      )
      return
    }
    m.config[first] = value
  } else {
    const section = isPlainObject(m.config[first]) ? m.config[first] : {}
    if (section[second] !== undefined) {
      m.warnings.push(
        `\`${old}\` is now \`${name}\`, which is also set. \`${old}\` is ignored`
      )
      return
    }
    m.config[first] = { ...section, [second]: value }
  }
  m.warnings.push(
    `\`${old}\` is now \`${name}\`${note}. Replace it with \`${name}: ${show(value)}\``
  )
}

// A key renamed, its value unchanged
const rename =
  (path: [string] | [string, string], oldDefault?: unknown) =>
  (m: Migration, old: string, value: unknown): void => {
    if (oldDefault !== undefined && isEqual(value, oldDefault)) return
    place(m, old, path, value)
  }

// `ui_options.navigation.{header,footer}_icons` → `reader.controls`, flat.
// `header_icons.downloads` goes: the button already hides when there are no
// downloads. A project that hid it while listing downloads gets no downloads,
// which is what its readers saw
function uiOptions(m: Migration, old: string, value: unknown): void {
  const navigation = isPlainObject(value) ? value.navigation : undefined
  const controls: Record<string, unknown> = {}
  const notes: string[] = []

  if (isPlainObject(navigation)) {
    for (const [group, names] of Object.entries(CONTROLS)) {
      const icons = navigation[group]
      if (!isPlainObject(icons)) continue
      for (const name of names) {
        if (icons[name] === false) controls[name] = false
      }
    }
    const header = navigation.header_icons
    if (isPlainObject(header) && header.downloads === false) {
      const downloads = m.config.downloads
      if (Array.isArray(downloads) && downloads.length) {
        m.config.downloads = []
        notes.push(
          '`header_icons.downloads: false` hid the downloads, so `reader.downloads` is now empty'
        )
      }
    }
  }

  const ignored = Object.keys(isPlainObject(value) ? value : {}).filter(
    (key) => key !== 'navigation'
  )
  if (ignored.length) {
    notes.push(
      `${ignored.map((key) => `\`${old}.${key}\``).join(', ')} ${ignored.length > 1 ? 'are not reader controls, and are ignored' : 'is not a reader control, and is ignored'}`
    )
  }

  // Every button on, with nothing else in the key, is the default
  if (!Object.keys(controls).length && !notes.length) return
  if (!Object.keys(controls).length) {
    m.warnings.push(
      `\`${old}\` is now \`reader.controls\`. ${notes.join('. ')}`
    )
    return
  }
  place(
    m,
    old,
    ['reader', 'controls'],
    controls,
    notes.length ? `. ${notes.join('. ')}` : ''
  )
}

// `pdf_options` → `pdf.calibre`, with Calibre's option names camelCased
function pdfOptions(m: Migration, old: string, value: unknown): void {
  if (!isPlainObject(value) || !Object.keys(value).length) return
  place(
    m,
    old,
    ['pdf', 'calibre'],
    Object.fromEntries(
      Object.entries(value).map(([key, val]) => [camelCase(key), val])
    )
  )
}

// `group_footnotes: false` numbered the notes across the book
function groupFootnotes(m: Migration, old: string, value: unknown): void {
  if (value !== false) return
  place(m, old, ['footnotes'], { numbering: 'book' })
}

// The old URL keys' defaults. `remote_url`'s is `url`'s
const OLD_URL = 'http://localhost:4000/'
const OLD_TARGET_URLS = {
  web: 'http://localhost:4000/project-web',
  reader: 'http://localhost:4000/project-reader',
}

const sameURL = (a: unknown, b: string): boolean =>
  typeof a === 'string' && a.replace(/\/+$/, '') === b.replace(/\/+$/, '')

// The `url` this file gives, as `resolveConfig` will read it. A
// `remote_url` at its old default is dropped (`remoteURL`), so `url` is its
// own default, `/`
function projectURL(m: Migration): string {
  const { url, remote_url: remote } = m.raw
  if (typeof url === 'string') return url
  return typeof remote === 'string' && !sameURL(remote, OLD_URL) ? remote : '/'
}

// The URL `resolveConfig` gives a target whose section sets none, from what
// this file says (TASK-182, TASK-169)
const derivedURL = (m: Migration, target: 'web' | 'reader'): string =>
  targetURL(projectURL(m), target)

// The directory a target's output was published in, under `url`, before
// 5.0: `bber deploy` uploaded `<dist>-<target>/` from the project's root. A
// `dist` outside the project could only be its last name
function oldPublishedDir(dist: string, target: string): string {
  const p = dist.replace(/\\/g, '/')
  const relative =
    p.startsWith('/') || /^[A-Za-z]:/.test(p) || /(^|\/)\.\.(\/|$)/.test(p)
      ? (p.replace(/\/+$/, '').split('/').pop() ?? p)
      : p.replace(/^(\.\/)+/, '').replace(/\/+$/, '')
  return `${relative}-${target}`
}

// What `resolveConfig` derived for a target before 5.0 (TASK-182), from the
// target's own `dist`, which a `<target>:` section may change. `<remote_url>
// /project-reader` in all but 5 of the 266 GitLab projects that set
// `reader_url`
function oldLayoutURL(m: Migration, target: 'web' | 'reader'): string {
  const { dist } = m.raw
  const section = m.raw[target]
  const ownDist = isPlainObject(section) ? section.dist : undefined
  const stem =
    typeof ownDist === 'string'
      ? ownDist
      : typeof dist === 'string'
        ? dist
        : 'project'
  return `${projectURL(m).replace(/\/+$/, '')}/${oldPublishedDir(stem, target)}`
}

// `remote_url` was the URL the project's output directories are published
// under: what `bber deploy` uploads to `bucket_url`. `reader_url` was
// `<remote_url>/project-reader` in all but 5 of the 266 GitLab projects that
// set it. It is `url` now, which the target URLs derive from
function remoteURL(m: Migration, old: string, value: unknown): void {
  if (sameURL(value, OLD_URL)) return
  place(
    m,
    old,
    ['url'],
    value,
    ', where the project is published. `web.url` and `reader.url` follow it unless they are set'
  )
}

// `base_url` and `reader_url`: the target's own URL. One that `url` gives
// anyway is dropped, so that the target follows `url` from now on. b-ber's
// old default is dropped too: it was the derived URL of a project with the
// old defaults, and pinned localhost into a project published elsewhere
const targetURLKey =
  (target: 'web' | 'reader') =>
  (m: Migration, old: string, value: unknown): void => {
    const derived = derivedURL(m, target)
    const oldDefault = OLD_TARGET_URLS[target]
    if (sameURL(value, derived)) {
      if (!sameURL(value, oldDefault)) {
        m.warnings.push(
          `\`${old}\` is the URL \`url\` gives \`${target}.url\` (${show(derived)}). Remove it`
        )
      }
      return
    }
    // The output moved from `<dist>-<target>/` to `<dist>/<target>/`, and
    // `bber deploy` uploads it there, so a URL that named the old directory
    // names nothing after the next deploy (TASK-169)
    if (sameURL(value, oldLayoutURL(m, target))) {
      m.warnings.push(
        `\`${old}\` is where the ${target} build was published before 5.0, and is ignored: its output is now in \`<dist>/${target}/\`, published at ${show(derived)}. Remove it`
      )
      return
    }
    if (sameURL(value, oldDefault)) {
      m.warnings.push(
        `\`${old}\` is b-ber's old default, and is ignored: \`${target}.url\` follows \`url\` (${show(derived)}). Remove it`
      )
      return
    }
    place(m, old, [target, 'url'], value)
  }

// Old key → what happens to it, in the order they are applied. `ui_options`
// before `downloads`, because it may empty them
const MIGRATIONS: [
  string,
  (m: Migration, old: string, value: unknown) => void,
][] = [
  ['base_url', targetURLKey('web')],
  ['reader_url', targetURLKey('reader')],
  ['remote_url', remoteURL],
  ['private', rename(['noindex'], false)],
  ['layout', rename(['reader', 'layout'], 'columns')],
  ['ui_options', uiOptions],
  ['downloads', rename(['reader', 'downloads'], [])],
  ['group_footnotes', groupFootnotes],
  ['pdf_options', pdfOptions],
  ['bucket_url', rename(['deploy', 'bucket'])],
  ['ibooks_specified_fonts', specifiedFonts],
  ['autoprefixer_options', autoprefixerOptions],
  ['themes_directory', themesDirectory],
]

// The old keys a `<target>:` section may hold: the shared ones
const SECTION_MIGRATIONS = MIGRATIONS.filter(([old]) =>
  ['private', 'group_footnotes'].includes(old)
)

const TARGETS = ['epub', 'mobi', 'pdf', 'web', 'reader', 'sample', 'xml']

function migrateMapping(
  raw: Record<string, unknown>,
  migrations: typeof MIGRATIONS,
  prefix: string
): Migration {
  const old = new Set(migrations.map(([key]) => key))
  const m: Migration = {
    raw,
    config: Object.fromEntries(
      Object.entries(raw).filter(([key]) => !old.has(key))
    ),
    warnings: [],
  }
  // Read before any migration changes it
  const values = new Map(migrations.map(([key]) => [key, raw[key]]))
  // `ui_options` may empty the downloads, which `downloads` then moves
  if (Object.hasOwn(raw, 'downloads')) m.config.downloads = raw.downloads

  for (const [key, migrate] of migrations) {
    if (!Object.hasOwn(raw, key)) continue
    const value = key === 'downloads' ? m.config.downloads : values.get(key)
    if (key === 'downloads') delete m.config.downloads
    if (value === null || value === undefined) continue
    const before = m.warnings.length
    migrate(m, key, value)
    // Name the key by its path, for one in a target's section
    if (prefix) {
      for (let i = before; i < m.warnings.length; i++) {
        m.warnings[i] = m.warnings[i].replace(
          `\`${key}\``,
          `\`${prefix}${key}\``
        )
      }
    }
  }
  return m
}

// `ibooks_specified_fonts`: the OPF always says the fonts are the book's own
// now (TASK-183). `true` is what every project active since 2024 set
function specifiedFonts(m: Migration, old: string, value: unknown): void {
  if (value === true) return
  m.warnings.push(
    `\`${old}\` is no longer used: the OPF always writes \`ibooks:specified-fonts\` as true, so Apple Books keeps the theme's fonts. Remove it`
  )
}

// `autoprefixer_options`: sass reads the project's browserslist config now
// (TASK-183). The default said nothing a project chose
function autoprefixerOptions(m: Migration, old: string, value: unknown): void {
  const inert = {
    overrideBrowserslist: ['defaults', '> 1%', 'not dead', 'not IE 11'],
    flexbox: 'no-2009',
  }
  if (isEqual(value, inert)) return
  m.warnings.push(
    `\`${old}\` is no longer used: the stylesheets are prefixed for the browsers in the project's browserslist config (\`.browserslistrc\`, or \`browserslist\` in package.json), or b-ber's when there is none. Remove it`
  )
}

// `themes_directory`: a project's themes are in `themes/` (TASK-183). One
// GitLab project used another directory
function themesDirectory(m: Migration, old: string, value: unknown): void {
  if (typeof value === 'string' && /^(\.\/)?themes\/?$/.test(value)) return
  m.warnings.push(
    `\`${old}\` is no longer used: a project's themes are in \`themes/\`. Rename ${show(value)} to \`themes\`, and remove the key`
  )
}

// The keys removed outright (TASK-183), each with the values that did
// nothing, which are dropped without a word. The rest share one warning
const REMOVED: Record<string, unknown[]> = {
  // Broken since they were added: their URLs were joined onto the local
  // asset directory (#803)
  remote_javascripts: [[]],
  remote_stylesheets: [[]],
  // Passed to the reader, which never read them
  cache: [true],
  base_path: ['/'],
  // Never read: NODE_ENV is what the tasks read
  env: ['development'],
  // Read by nothing; `bber deploy <targets…>` chooses
  builds: [[]],
  // It only filtered the three asset directories, and its one use matched
  // nothing
  ignore: [[]],
  // The minifier's settings are b-ber's
  uglify_options: [{}],
}

function removeKeys(m: Migration): void {
  const named = Object.keys(REMOVED).filter((key) => {
    if (!Object.hasOwn(m.config, key)) return false
    const value = m.config[key]
    delete m.config[key]
    return (
      value !== null &&
      value !== undefined &&
      !REMOVED[key].some((inert) => isEqual(value, inert))
    )
  })
  if (!named.length) return
  const keys = named.map((key) => `\`${key}\``).join(', ')
  m.warnings.push(
    named.length > 1
      ? `${keys} are no longer used, and are ignored. Remove them`
      : `${keys} is no longer used, and is ignored. Remove it`
  )
}

// Maps the old keys in a config file's contents to the new ones. Returns the
// new form, and one warning per old key that was not at its default
export function migrateConfig(raw: unknown): {
  config: unknown
  warnings: string[]
} {
  if (!isPlainObject(raw)) return { config: raw, warnings: [] }

  const m = migrateMapping(raw, MIGRATIONS, '')
  removeKeys(m)
  for (const target of TARGETS) {
    const section = m.config[target]
    if (!isPlainObject(section)) continue
    const s = migrateMapping(section, SECTION_MIGRATIONS, `${target}.`)
    m.config[target] = s.config
    m.warnings.push(...s.warnings)
  }
  return { config: m.config, warnings: m.warnings }
}

// A `<target>.yml` found in a project's source directory
export interface TargetNavigationFile {
  // It parses to the same navigation as `toc.yml`
  sameAsToc: boolean
}

// A target used to read `<target>.yml` in place of `toc.yml` when the file
// existed, found by its name. config.yml names it now, with `navigation`
// (TASK-172). For one major release a `<target>.yml` that no `navigation`
// key names for its target is still read, with a warning: the file's section
// gets the key, as the author should write it. `found` holds the files that
// exist, by target; `dir` is how the messages name the source directory.
//
// `layers` are config.yml and the overrides, checked. A target whose
// section in any layer sets `navigation` reads that, and its file is not
// looked at. A top-level `navigation` names the file for every target, so
// a `<target>.yml` it doesn't name is no longer read: that says so, because
// the target read the file until the key was added
export function migrateNavigation(
  config: Record<string, unknown>,
  overrides: Record<string, unknown>,
  found: Record<string, TargetNavigationFile>,
  dir: string
): { config: Record<string, unknown>; warnings: string[] } {
  const result = { ...config }
  const warnings: string[] = []
  const layers = [config, overrides]
  // A path as config.yml may write it: `./reader.yml` is `reader.yml`
  const same = (a: string, b: string) =>
    a.replace(/^(\.\/)+/, '') === b.replace(/^(\.\/)+/, '')

  for (const [target, { sameAsToc }] of Object.entries(found)) {
    const name = `${target}.yml`
    const file = `\`${dir ? `${dir}/` : ''}${name}\``

    const inSection = layers.some((layer) => {
      const section = layer[target]
      return isPlainObject(section) && section.navigation !== undefined
    })
    if (inSection) continue

    const top = [overrides.navigation, config.navigation].find(
      (value) => value !== undefined
    )
    if (typeof top === 'string') {
      if (!same(top, name)) {
        warnings.push(
          `${file} is not read: \`navigation\` names ${show(top)} for every target. To build ${target} from it, add \`navigation: ${name}\` to the \`${target}:\` section of config.yml; otherwise remove it`
        )
      }
      continue
    }

    const section = isPlainObject(result[target]) ? result[target] : {}
    result[target] = { ...section, navigation: name }
    warnings.push(
      sameAsToc
        ? `${file} is the same as \`toc.yml\`, which ${target} reads without it. Remove it`
        : `${file} is read for ${target} because of its name, which b-ber will stop doing. Add \`navigation: ${name}\` to the \`${target}:\` section of config.yml`
    )
  }
  return { config: result, warnings }
}
