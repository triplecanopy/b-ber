// The one way anything adds to a navigation file: `bber generate`, `bber toc`
// and the build's opf step (TASK-171)

import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import fs from 'fs-extra'

// An entry to add to a navigation file: a page, and the attributes it is
// listed with where they differ from the defaults (`linear: false`)
export interface NavigationAddition {
  name: string
  attributes?: Record<string, boolean>
}

// A page's name as YAML that reads back as that name: quoted where a plain
// scalar would read as something else. A book's pages named `1.md`, `2.md`
// were appended as `- 1`, which reads as the number 1, matches no file, and
// was appended again by every build
const yamlName = (name: string): string => {
  try {
    const [parsed] = YamlAdaptor.parse(`- ${name}`) as unknown[]
    if (parsed === name) return name
  } catch {
    // Not a plain scalar either
  }
  return `'${name.replace(/'/g, "''")}'`
}

// The YAML for entries appended to a navigation file, one top-level list
// item each, as b-ber has always written them
export const navigationYaml = (additions: NavigationAddition[]): string =>
  additions
    .map(({ name, attributes = {} }) => {
      const lines = Object.entries(attributes).map(
        ([key, value]) => `\n    ${key}: ${value}`
      )
      const item = `\n- ${yamlName(name)}`
      return lines.length ? `${item}:${lines.join('')}` : item
    })
    .join('')

// Appends entries to the end of a navigation file, in one write, so that they
// land in the order given. `bber generate`, `bber toc` and the build's opf
// step all write this way (TASK-171). The append starts on a new line and
// leaves the file's last line as it was, so nothing the author wrote,
// comments and nesting included, is rewritten
export async function appendToNavigation(
  file: string,
  additions: NavigationAddition[]
): Promise<void> {
  if (!additions.length) return
  await fs.appendFile(file, navigationYaml(additions))
}
