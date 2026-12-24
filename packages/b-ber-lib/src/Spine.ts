import fs from 'node:fs'
import path from 'node:path'
import difference from 'lodash/difference'
import SpineItem from './SpineItem'
import YamlAdaptor from './YamlAdaptor'

// One entry of toc.yml as YAML parses it: a file name, a file name mapped to
// its attributes, or a `section` of nested entries
export type NavigationEntry =
  | string
  | { section: NavigationEntry[] }
  | { [fileName: string]: Record<string, unknown> }

// The project's Markdown pages: each `.md` file in `_markdown` that is not a
// dotfile, by name, without its extension, in `localeCompare` order. This is
// the order the spine adds the ones its navigation leaves out. Subdirectories
// are not read. `fs.globSync` returns directory order, so the sort is the one
// glob 7 applied, kept so the spine stays as it was (TASK-197)
export function markdownPages(src: string): string[] {
  return fs
    .globSync('*.md', { cwd: path.resolve(src, '_markdown') })
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((file) => path.basename(file, '.md'))
}

// Every page a build renders from `_markdown`: the Markdown pages, then any
// other file there that is not a dotfile, in name order. render renders every
// file it finds, whatever its extension, and names the page after the file
// less a `.md`, so `contributors` (no extension) is a page too, though the
// spine only adds the `.md` files. Two GitLab books list such a file
// (TASK-171). Empty when there is no `_markdown`
export function renderedPages(src: string): string[] {
  const dir = path.resolve(src, '_markdown')
  if (!fs.existsSync(dir)) return []
  const others = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        !entry.name.startsWith('.') &&
        path.extname(entry.name) !== '.md'
    )
    .map((entry) => entry.name)
    .sort()
  return [...markdownPages(src), ...others]
}

// The file names a navigation lists, at every level of nesting, in the order
// it lists them. A `section` holds the entries nested under the one before it
export function flattenNavigation(entries: NavigationEntry[] = []): string[] {
  return entries.reduce((acc: string[], curr) => {
    if (typeof curr === 'object' && curr !== null && !Array.isArray(curr)) {
      if (Object.keys(curr)[0] === 'section') {
        return acc.concat(
          flattenNavigation((curr as { section: NavigationEntry[] }).section)
        )
      }
      return acc.concat(Object.keys(curr)[0])
    }
    return acc.concat(curr)
  }, [])
}

// How a navigation and the pages that exist disagree. `missing` is the pages
// it lists nowhere, in the order given; `redundant` is the entries, at any
// depth, that name no page, in the order listed. The build's spine
// (`Spine.create`), its append to the navigation file (b-ber-tasks'
// `opf/Navigation.ts`) and `bber toc` all compare this way, so that what one
// calls missing the others do too (TASK-171)
export function compareNavigation(
  entries: NavigationEntry[] | null | undefined,
  pages: string[]
): { missing: string[]; redundant: string[] } {
  const listed = flattenNavigation(entries ?? [])
  return {
    missing: difference(pages, listed),
    redundant: difference(listed, pages),
  }
}

interface SpineOptions {
  src: string
  // The build's output directory, which the items' paths are in
  dist: string
  navigationConfigFile: string
}

class Spine {
  src: string
  dist: string
  frontMatter: Map<string, Record<string, unknown>>
  navigationConfigFile: string
  entries: NavigationEntry[]
  nested: SpineItem[]
  flattened: Omit<SpineItem, 'nodes'>[]

  constructor({ src, dist, navigationConfigFile }: SpineOptions) {
    this.src = src
    this.dist = dist
    this.frontMatter = new Map()
    this.navigationConfigFile = navigationConfigFile

    this.entries = this.create()
    this.nested = this.build(this.entries) // nested navigation
    this.flattened = this.flattenNodes(this.nested) // one-dimensional page flow
  }

  build(entries: NavigationEntry[] = []): SpineItem[] {
    const { dist } = this
    return entries.reduce((acc: SpineItem[], curr, index: number) => {
      // create new spine item
      let node: SpineItem
      // check if it either has nested entries or attributes that have
      // been assigned in the yaml file
      if (typeof curr === 'object' && curr !== null && !Array.isArray(curr)) {
        // we know that nested navigation is wrapped in a `section`
        // object so we check against that
        const { section } = curr as { section?: NavigationEntry[] }
        if (section) {
          // curr has nested navigation. attach the nodes to the
          // previous entry in the tree by querying the last index
          let _index = 0
          while (acc[index - _index] === undefined && _index !== acc.length) {
            _index += 1
          }

          // add the nodes recursively and return the tree
          acc[index - _index].nodes = this.build(section)
          return acc
        }

        // curr has attributes
        const [[fileName, options]] = Object.entries(curr) as [
          [string, Record<string, unknown>],
        ]
        // also set frontmatter for easy access later
        this.frontMatter.set(fileName, {})
        node = new SpineItem({ fileName, dist, ...options })
      } else {
        // just a plain file name
        const fileName = curr as string
        // also set frontmatter for easy access later
        this.frontMatter.set(fileName, {})
        node = new SpineItem({ fileName, dist })
      }

      return acc.concat(node)
    }, [])
  }

  flattenNodes(arr: SpineItem[]): Omit<SpineItem, 'nodes'>[] {
    return arr.reduce((acc: Omit<SpineItem, 'nodes'>[], curr: SpineItem) => {
      const { nodes, ...rest } = curr
      const acc_ = acc.concat(rest)
      return nodes && nodes.length
        ? acc_.concat(this.flattenNodes(nodes))
        : acc_
    }, [])
  }

  flattenYAML(data: NavigationEntry[] = []): string[] {
    return flattenNavigation(data)
  }

  create(): NavigationEntry[] {
    // toc.yml is author input and is not validated. A missing one reads as
    // empty: the spine is then every Markdown file
    const declaredFiles = (
      fs.existsSync(this.navigationConfigFile)
        ? YamlAdaptor.load(this.navigationConfigFile)
        : []
    ) as NavigationEntry[]
    const { missing } = compareNavigation(
      declaredFiles,
      markdownPages(this.src)
    )
    const entries = declaredFiles.concat(missing)

    return entries
  }
}

export default Spine
