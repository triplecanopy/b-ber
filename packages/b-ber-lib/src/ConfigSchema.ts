// config.yml, declared once (TASK-162, TASK-180). The schema below is the
// only declaration of the keys: the TypeScript type, the defaults, the
// validation and its messages, and the CLI's flags all come from it.
//
// Hand-written rather than a schema library's. What it needs is small (six
// kinds of value, three placements), and a library would be a new runtime
// dependency of every b-ber package for it.
//
// A key has one of three placements:
// - **project**: the top level only. The project is read once for every
//   target, so a target's section cannot change it;
// - **shared**: the top level, or any `<target>:` section, which overrides
//   it for that target;
// - **target-only**: in its target's section only, e.g. `reader.layout`.
// And `deploy:`, the one group that is not a target: deploy is a command.

import { type TargetName, targets } from './Target'

type Scalar = string | number | boolean

interface Described {
  // A key with a description is also a CLI flag, named by its path
  // (`--reader.url`)
  describe?: string
}

export interface StringField extends Described {
  kind: 'string'
  default: string | undefined
  // Worked out from other keys when the config is resolved, unless it is set:
  // a target's URL (`deriveURLs`)
  derived?: true
}

export interface BooleanField extends Described {
  kind: 'boolean'
  default: boolean
}

export interface EnumField<V extends string = string> extends Described {
  kind: 'enum'
  values: readonly V[]
  default: V
}

// A list whose items `item` checks: it returns what is wrong with one, or
// nothing
export interface ListField<I = unknown> extends Described {
  kind: 'list'
  default: I[]
  item: (value: unknown) => string | undefined
  // What an item is, for the message when one is wrong
  itemName: string
}

// A map of names to scalars, passed on to a tool as they are
export interface MapField extends Described {
  kind: 'map'
  default: Record<string, Scalar>
}

export interface GroupField<F extends Fields = Fields> extends Described {
  kind: 'group'
  fields: F
}

export type Field =
  | StringField
  | BooleanField
  | EnumField
  | ListField
  | MapField
  | GroupField

export type Fields = { [key: string]: Field }

// The value a field holds once it is resolved
export type ValueOf<F> = F extends { kind: 'string'; derived: true }
  ? string
  : F extends { kind: 'string'; default: infer D }
    ? undefined extends D
      ? string | undefined
      : string
    : F extends { kind: 'boolean' }
      ? boolean
      : F extends { kind: 'enum'; values: readonly (infer V)[] }
        ? V
        : F extends { kind: 'list'; default: (infer I)[] }
          ? I[]
          : F extends { kind: 'map' }
            ? Record<string, Scalar>
            : F extends { kind: 'group'; fields: infer G }
              ? { [K in keyof G]: ValueOf<G[K]> }
              : never

const string = <D extends string | undefined>(
  value: D,
  describe?: string
): { kind: 'string'; default: D; describe?: string } => ({
  kind: 'string',
  default: value,
  describe,
})

// A string with no default of its own: `resolveConfig` works it out
const derived = (
  describe: string
): { kind: 'string'; default: undefined; derived: true; describe: string } => ({
  kind: 'string',
  default: undefined,
  derived: true,
  describe,
})

const boolean = (value: boolean, describe?: string): BooleanField => ({
  kind: 'boolean',
  default: value,
  describe,
})

const oneOf = <V extends string>(
  values: readonly V[],
  value: V,
  describe?: string
): EnumField<V> => ({ kind: 'enum', values, default: value, describe })

const group = <F extends Fields>(fields: F): GroupField<F> => ({
  kind: 'group',
  fields,
})

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype

// One entry of the reader's downloads sidebar
export interface Download {
  url: string
  label: string
  description?: string
}

const download = (value: unknown): string | undefined => {
  if (!isPlainObject(value)) return 'is not a mapping'
  for (const key of ['url', 'label']) {
    if (typeof value[key] !== 'string') return `has no ${key}`
  }
  return undefined
}

// The keys valid only at the top level
export const projectFields = {
  src: string('_project', 'The source directory'),
  theme: string('b-ber-theme-serif', 'The theme'),
  // Where the project's output is published: what `bber deploy` uploads to
  // `deploy.bucket` is served from here. It was `remote_url` (TASK-182).
  // TASK-162 decided `/` as the default; it stays the old `remote_url`
  // default in 4.x, which keeps the target URLs' old defaults
  url: string(
    'http://localhost:4000/',
    'The URL the project is published at. Each target with a URL defaults to <url>/<dist>-<target>'
  ),
}

// The keys valid at the top level and in any target's section
export const sharedFields = {
  dist: string(
    'project',
    "The stem of each target's output directory, <dist>-<target>"
  ),
  noindex: boolean(
    false,
    'Ask search engines not to index the web and reader pages'
  ),
  // The YAML file, in the source directory, that lists the documents in
  // reading order and builds the table of contents. A target's section names
  // its own (`reader: { navigation: reader.yml }`), which replaced finding
  // `<target>.yml` by its name (TASK-172)
  navigation: string(
    'toc.yml',
    'The navigation file, in the source directory: the reading order and the table of contents'
  ),
  footnotes: group({
    numbering: oneOf(
      ['document', 'book'] as const,
      'document',
      "Number each document's footnotes from 1 (document), or the whole book's in one sequence (book)"
    ),
  }),
}

// The keys valid only in one target's section
export const targetFields = {
  reader: {
    url: derived(
      'The URL the reader build is published at, if not <url>/<dist>-reader'
    ),
    layout: oneOf(
      ['columns', 'scroll'] as const,
      'columns',
      "The reader's layout"
    ),
    downloads: {
      kind: 'list',
      default: [] as Download[],
      item: download,
      itemName: 'download',
    } as ListField<Download>,
    // The reader's buttons. reader-react takes them as its `uiOptions`
    // prop, which the reader build writes
    controls: group({
      home: boolean(true),
      toc: boolean(true),
      info: boolean(true),
      chapter: boolean(true),
      page: boolean(true),
    }),
  },
  web: {
    url: derived(
      'The URL the web build is published at, if not <url>/<dist>-web'
    ),
  },
  pdf: {
    // Calibre's ebook-convert options, in camelCase (`paperSize`)
    calibre: { kind: 'map', default: {} } as MapField,
  },
} satisfies Partial<Record<TargetName, Fields>>

// Settings for a command rather than a target
export const commandFields = {
  deploy: {
    bucket: string(
      undefined,
      'The S3 bucket `bber deploy` uploads to, e.g. s3://bucket/my-book'
    ),
  },
}

type TargetFields = typeof targetFields
type CommandFields = typeof commandFields
type Group<F> = { [K in keyof F]: ValueOf<F[K]> }

// The config one target builds with: the project and shared keys, resolved
// for that target, and every target's own keys and the commands', each from
// its own section
export type Config = Group<typeof projectFields> &
  Group<typeof sharedFields> & {
    [T in keyof TargetFields]: Group<TargetFields[T]>
  } & { [C in keyof CommandFields]: Group<CommandFields[C]> }

type DeepPartial<T> = T extends unknown[]
  ? T
  : T extends Record<string, unknown>
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T

type Shared = Group<typeof sharedFields>
type SectionOf<T extends TargetName> = DeepPartial<
  Shared & (T extends keyof TargetFields ? Group<TargetFields[T]> : unknown)
>

// What config.yml, a --config file or the command line holds, once checked:
// any of the keys, each where it may be
export type ConfigFile = DeepPartial<
  Group<typeof projectFields> &
    Shared & { [C in keyof CommandFields]: Group<CommandFields[C]> }
> & { [T in TargetName]?: SectionOf<T> }

const targetNames = Object.keys(targets) as TargetName[]

const clone = <T>(value: T): T =>
  Array.isArray(value)
    ? (value.map(clone) as T)
    : isPlainObject(value)
      ? (Object.fromEntries(
          Object.entries(value).map(([k, v]) => [k, clone(v)])
        ) as T)
      : value

function defaultsOf(fields: Fields): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [
      key,
      field.kind === 'group' ? defaultsOf(field.fields) : clone(field.default),
    ])
  )
}

// Every key at its own default, the derived ones left out
const ownDefaults = (): Record<string, unknown> => ({
  ...defaultsOf(projectFields),
  ...defaultsOf(sharedFields),
  ...Object.fromEntries(
    Object.entries({ ...targetFields, ...commandFields }).map(
      ([name, fields]) => [name, defaultsOf(fields)]
    )
  ),
})

// Layers `override` onto `base`. Objects merge key by key; anything else,
// arrays included, replaces. lodash's `merge` and `defaultsDeep` merge arrays
// by index, so a short list would be padded with the base's entries
// (TASK-162, audit bug 3). An `undefined` in `override` leaves `base` as it is.
export function mergeConfig<T extends object>(
  base: T,
  override: object = {}
): T {
  const result = { ...base } as Record<string, unknown>
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue
    const current = result[key]
    result[key] =
      isPlainObject(value) && isPlainObject(current)
        ? mergeConfig(current, value)
        : clone(value)
  }
  return result as T
}

const pick = (
  from: unknown,
  keys: readonly string[]
): Record<string, unknown> => {
  if (!isPlainObject(from)) return {}
  return Object.fromEntries(
    Object.entries(from).filter(([key]) => keys.includes(key))
  )
}

const PROJECT_KEYS = Object.keys(projectFields)
const SHARED_KEYS = Object.keys(sharedFields)

const sectionOf = (layer: ConfigFile, name?: string): unknown =>
  name ? (layer as Record<string, unknown>)[name] : undefined

// The project and shared keys for one target: config.yml ← its `<target>:`
// section ← the overrides ← their section
function layerShared(
  file: ConfigFile,
  target: string | undefined,
  overrides: ConfigFile
): Record<string, unknown> {
  let result = ownDefaults()
  for (const layer of [file, overrides]) {
    result = mergeConfig(result, pick(layer, [...PROJECT_KEYS, ...SHARED_KEYS]))
    result = mergeConfig(result, pick(sectionOf(layer, target), SHARED_KEYS))
  }
  return result
}

// The directory a target's output is published in, under `url`. `bber
// deploy` uploads `<dist>-<target>/` from the project's root, so it is that
// path; a `dist` outside the project can only be its last name
const publishedDir = (dist: string, target: string): string => {
  const p = dist.replace(/\\/g, '/')
  const relative =
    p.startsWith('/') || /^[A-Za-z]:/.test(p) || /(^|\/)\.\.(\/|$)/.test(p)
      ? (p.replace(/\/+$/, '').split('/').pop() ?? p)
      : p.replace(/^(\.\/)+/, '').replace(/\/+$/, '')
  return `${relative}-${target}`
}

// A target's public URL when its section does not set one: `url`, and the
// directory the target is published in (TASK-182). TASK-169 moves the
// output to `<dist>/<target>/`, and this to `<url>/<target>`
export const targetURL = (url: string, dist: string, target: string): string =>
  `${url.replace(/\/+$/, '')}/${publishedDir(dist, target)}`

// The targets whose URL `resolveConfig` derives
const URL_TARGETS = Object.entries(targetFields)
  .filter(([, fields]) => {
    const url = (fields as Fields).url
    return url?.kind === 'string' && url.derived === true
  })
  .map(([name]) => name)

// Fills each target URL that no layer set. Each target's from its own `dist`,
// which a `<target>:` section may change
function deriveURLs(
  config: Record<string, unknown>,
  file: ConfigFile,
  target: string | undefined,
  overrides: ConfigFile
): Record<string, unknown> {
  for (const name of URL_TARGETS) {
    const section = config[name] as Record<string, unknown>
    if (section.url !== undefined) continue
    const shared = name === target ? config : layerShared(file, name, overrides)
    config[name] = {
      ...section,
      url: targetURL(config.url as string, shared.dist as string, name),
    }
  }
  return config
}

// Every key at its default, the target URLs derived from `url`'s, fresh
// each time
export const configDefaults = (): Config => resolveConfig({})

// The config one target builds with: defaults ← config.yml ← its `<target>:`
// section ← the overrides (a --config file, then CLI flags) ← their section
// for the target. With no target, the sections are left out. Each target's
// own keys come from its section, whichever target is building, so that any
// task can read them. Then the target URLs no layer set, from `url`
export function resolveConfig(
  file: ConfigFile,
  target?: string,
  overrides: ConfigFile = {}
): Config {
  let config = layerShared(file, target, overrides)
  for (const layer of [file, overrides]) {
    for (const [name, fields] of Object.entries(targetFields)) {
      config = mergeConfig(config, {
        [name]: pick(sectionOf(layer, name), Object.keys(fields)),
      })
    }
    for (const [name, fields] of Object.entries(commandFields)) {
      config = mergeConfig(config, {
        [name]: pick(sectionOf(layer, name), Object.keys(fields)),
      })
    }
  }
  return deriveURLs(config, file, target, overrides) as unknown as Config
}

export interface ConfigIssue {
  // A warning leaves the key out and carries on; an error stops the build
  level: 'warning' | 'error'
  message: string
}

const show = (value: unknown): string =>
  typeof value === 'string' ? `"${value}"` : JSON.stringify(value)

const describeKind = (field: Field): string => {
  switch (field.kind) {
    case 'string':
      return 'a string'
    case 'boolean':
      return 'true or false'
    case 'enum':
      return `one of ${field.values.join(', ')}`
    case 'list':
      return `a list of ${field.itemName}s`
    case 'map':
      return 'a mapping of names to values'
    default:
      return 'a mapping'
  }
}

// Where a key that is not valid where it was found belongs, if anywhere
function placementOf(key: string): string | undefined {
  const owners = Object.entries({ ...targetFields, ...commandFields })
    .filter(([, fields]) => Object.hasOwn(fields, key))
    .map(([name]) => `\`${name}:\``)
  if (owners.length) {
    return `belongs in the ${owners.join(' or ')} section`
  }
  if (PROJECT_KEYS.includes(key)) {
    return 'applies to the whole project; set it at the top level'
  }
  return undefined
}

// Checks one value against its field, and returns it as it should be kept,
// or nothing
function checkValue(
  field: Field,
  value: unknown,
  at: string,
  issues: ConfigIssue[]
): unknown {
  const wrong = () => {
    issues.push({
      level: 'error',
      message: `\`${at}\` must be ${describeKind(field)}; it is ${show(value)}`,
    })
    return undefined
  }

  switch (field.kind) {
    case 'string':
      return typeof value === 'string' ? value : wrong()
    case 'boolean':
      return typeof value === 'boolean' ? value : wrong()
    case 'enum':
      return field.values.includes(value as string) ? value : wrong()
    case 'list': {
      if (!Array.isArray(value)) return wrong()
      for (const [i, item] of value.entries()) {
        const problem = field.item(item)
        if (problem) {
          issues.push({
            level: 'error',
            message: `\`${at}[${i}]\` ${problem}: ${show(item)}`,
          })
        }
      }
      return value
    }
    case 'map':
      if (!isPlainObject(value)) return wrong()
      for (const [k, v] of Object.entries(value)) {
        if (!['string', 'number', 'boolean'].includes(typeof v)) {
          issues.push({
            level: 'error',
            message: `\`${at}.${k}\` must be a string, number or true or false; it is ${show(v)}`,
          })
        }
      }
      return value
    default:
      if (!isPlainObject(value)) return wrong()
      return checkFields(field.fields, value, at, issues)
  }
}

// Checks the keys of one mapping against `fields`. A key it does not know is
// a warning, and is left out; `misplaced` explains a key that belongs
// somewhere else
function checkFields(
  fields: Fields,
  values: Record<string, unknown>,
  at: string,
  issues: ConfigIssue[],
  misplaced: (key: string) => string | undefined = () => undefined
): Record<string, unknown> {
  const kept: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(values)) {
    const path = at ? `${at}.${key}` : key
    // An empty value (`key:` with nothing after it) is the same as leaving
    // the key out
    if (value === null || value === undefined) continue

    const field = fields[key]
    if (!field) {
      const where = misplaced(key)
      issues.push({
        level: 'warning',
        message: where
          ? `\`${path}\` ${where}. It is ignored`
          : `\`${path}\` is not a config key. It is ignored`,
      })
      continue
    }
    const checked = checkValue(field, value, path, issues)
    if (checked !== undefined) kept[key] = checked
  }
  return kept
}

// Checks a config file's contents: config.yml, a --config file, or the
// command line's options. Returns what is valid, and what is not
export function checkConfig(raw: unknown): {
  config: ConfigFile
  issues: ConfigIssue[]
} {
  const issues: ConfigIssue[] = []
  if (raw === null || raw === undefined) return { config: {}, issues }
  if (!isPlainObject(raw)) {
    issues.push({
      level: 'error',
      message: `must be a mapping of keys to values; it is ${show(raw)}`,
    })
    return { config: {}, issues }
  }

  const sections = Object.fromEntries(
    targetNames.map((name): [string, GroupField] => [
      name,
      group({
        ...sharedFields,
        ...((targetFields as Partial<Record<TargetName, Fields>>)[name] ?? {}),
      }),
    ])
  )
  const commands = Object.fromEntries(
    Object.entries(commandFields).map(([name, fields]) => [name, group(fields)])
  )

  const top = { ...projectFields, ...sharedFields, ...commands }
  const config: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (value === null || value === undefined) continue
    const section = sections[key]
    if (section) {
      if (!isPlainObject(value)) {
        issues.push({
          level: 'error',
          message: `\`${key}\` is the ${key} target's section, and must be a mapping; it is ${show(value)}`,
        })
        continue
      }
      config[key] = checkFields(section.fields, value, key, issues, (k) =>
        placementOf(k)
      )
      continue
    }
    Object.assign(
      config,
      checkFields(top, { [key]: value }, '', issues, placementOf)
    )
  }
  return { config: config as ConfigFile, issues }
}

export interface ConfigFlag {
  // The key's path, `reader.url`, which yargs nests as it parses
  name: string
  type: 'string' | 'boolean'
  describe: string
  choices?: readonly string[]
}

// The CLI's flags: every key with a description
export function configFlags(): ConfigFlag[] {
  const flags: ConfigFlag[] = []
  const walk = (fields: Fields, prefix: string) => {
    for (const [key, field] of Object.entries(fields)) {
      const name = `${prefix}${key}`
      if (field.kind === 'group') walk(field.fields, `${name}.`)
      else if (
        field.describe &&
        (field.kind === 'string' ||
          field.kind === 'boolean' ||
          field.kind === 'enum')
      )
        flags.push({
          name,
          type: field.kind === 'boolean' ? 'boolean' : 'string',
          describe: field.describe,
          ...(field.kind === 'enum' ? { choices: field.values } : {}),
        })
    }
  }
  walk({ ...projectFields, ...sharedFields }, '')
  for (const [name, fields] of Object.entries({
    ...targetFields,
    ...commandFields,
  })) {
    walk(fields, `${name}.`)
  }
  return flags
}

// Each value in a checked config, by its path: `reader.layout: scroll`
export function configEntries(
  config: object,
  prefix = ''
): [string, unknown][] {
  return Object.entries(config).flatMap(([key, value]) =>
    isPlainObject(value)
      ? configEntries(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value] as [string, unknown]]
  )
}
