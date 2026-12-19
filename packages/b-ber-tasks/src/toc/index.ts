import path from 'node:path'
import {
  type ConfigFile,
  compareNavigation,
  type NavigationEntry,
  renderedPages,
  resolveConfig,
  type TargetName,
  targets,
} from '@canopycanopycanopy/b-ber-lib'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { appendToNavigation } from './write'

export {
  appendToNavigation,
  type NavigationAddition,
  navigationYaml,
} from './write'

// The navigation file b-ber reads when config.yml names none. A build reads
// it as empty when it is missing; `bber toc` creates it
const DEFAULT_NAVIGATION = 'toc.yml'

// The pages a build writes itself, which a navigation may list though no
// Markdown file makes them: the table of contents (opf), the cover (cover),
// the notes page (footnotes), and the figures titlepage and each figure's page
// (loi). A figure's page is named after its id, `figure<id>` or
// `figure-<id>`, which only a render of the Markdown finds, so any name with
// that prefix is taken to be one
const GENERATED_PAGES = ['toc', 'cover', 'notes']
const isGeneratedPage = (name: string): boolean =>
  GENERATED_PAGES.includes(name) || name.startsWith('figure')

// A navigation file and the targets that read it. `file` is as the config
// names it, relative to the source directory
export interface NavigationFile {
  file: string
  targets: TargetName[]
}

// The navigation files a build reads: each target's resolved `navigation`
// (TASK-172), once each, in the order of the targets that read them. `config`
// is config.yml as `readNavigation` returns it, so a `<target>.yml` that is
// still read by its name is here as the build would read it; `overrides` are
// the command line's, as `bber build` applies them
export function navigationFiles(
  config: ConfigFile,
  overrides: ConfigFile = {}
): NavigationFile[] {
  const files = new Map<string, TargetName[]>()
  for (const target of Object.keys(targets) as TargetName[]) {
    const file = path.normalize(
      resolveConfig(config, target, overrides).navigation
    )
    files.set(file, [...(files.get(file) ?? []), target])
  }
  return [...files].map(([file, names]) => ({ file, targets: names }))
}

// What `bber toc` found in one navigation file
export interface TocFileResult extends NavigationFile {
  // The pages in `_markdown` it did not list, which were (or, with `dryRun`,
  // would be) appended to it: b-ber-lib's `renderedPages`, in its order, which
  // puts the `.md` files where a build's spine puts them
  added: string[]
  // Its entries that name neither a Markdown file nor a page the build
  // writes. Never removed: a nested structure can't be rewritten safely
  unmatched: string[]
  // The file does not exist, and is not the default `toc.yml`, which `bber
  // toc` creates (a build reads it as empty). Neither read nor written
  absent: boolean
}

// Whether every `section` holds a list. An empty one (`- section:`) reads as
// null, which a build fails on with a TypeError from the spine; one GitLab book
// has one
const sectionsAreLists = (entries: unknown[]): boolean =>
  entries.every((entry) => {
    if (typeof entry !== 'object' || entry === null || !('section' in entry)) {
      return true
    }
    const { section } = entry as { section: unknown }
    return Array.isArray(section) && sectionsAreLists(section)
  })

// Reads a navigation file's entries. A missing default file reads as empty,
// as a build reads it; anything but a list can't be appended to
const readEntries = (file: string): NavigationEntry[] => {
  const entries = YamlAdaptor.load(file) ?? []
  if (!Array.isArray(entries)) {
    throw log.error(
      `toc [${file}] is not a list of pages, so nothing can be added to it`
    )
  }
  if (!sectionsAreLists(entries)) {
    throw log.error(
      `toc [${file}] has a \`section\` that is not a list of pages. A build fails on it too`
    )
  }
  return entries as NavigationEntry[]
}

const report = (src: string, result: TocFileResult, dryRun: boolean) => {
  const name = path.join(src, result.file)
  const read = `read by ${result.targets.join(', ')}`

  if (result.absent) {
    log.warn(
      `toc [${name}] does not exist. config.yml names it for ${result.targets.join(', ')}`
    )
    return
  }

  if (result.added.length) {
    log.notice(
      `toc ${dryRun ? 'would add' : 'added'} ${result.added.length} to [${name}] (${read}):\n${result.added.map((page) => `  - ${page}`).join('\n')}`
    )
  } else {
    log.notice(`toc [${name}] (${read}) lists every Markdown file`)
  }

  if (result.unmatched.length) {
    log.warn(
      `toc [${name}] lists pages with no Markdown file. Remove them by hand:\n${result.unmatched.map((page) => `  - ${page}`).join('\n')}`
    )
  }
}

// `bber toc`: adds the Markdown files missing from every navigation file a
// build reads, and reports the entries that name no file. Not a build step:
// `src` is the project's source directory and `files` its navigation files
// (`navigationFiles`). With `dryRun` it writes nothing. Resolves to what it
// found in each file; deciding whether that is a failure is the caller's
export async function toc({
  src,
  files,
  dryRun = false,
}: {
  src: string
  files: NavigationFile[]
  dryRun?: boolean
}): Promise<TocFileResult[]> {
  const pages = renderedPages(src)

  // Every file is read before any is written, so that one that can't be
  // read leaves them all as they were
  const results = files.map((navigation): TocFileResult => {
    const file = path.join(src, navigation.file)
    const exists = fs.existsSync(file)

    if (!exists && navigation.file !== DEFAULT_NAVIGATION) {
      return { ...navigation, added: [], unmatched: [], absent: true }
    }

    const { missing, redundant } = compareNavigation(
      exists ? readEntries(file) : [],
      pages
    )
    return {
      ...navigation,
      added: missing,
      unmatched: redundant.filter((name) => !isGeneratedPage(String(name))),
      absent: false,
    }
  })

  // Each file once (`navigationFiles`), so the writes are independent
  if (!dryRun) {
    await Promise.all(
      results.map(({ file, added }) =>
        appendToNavigation(
          path.join(src, file),
          added.map((name) => ({ name }))
        )
      )
    )
  }

  for (const result of results) report(src, result, dryRun)

  return results
}

export default toc
