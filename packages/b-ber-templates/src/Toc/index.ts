import { Html, type Spine, utils } from '@canopycanopycanopy/b-ber-lib'
import File from 'vinyl'
import type { TocEntry } from '../types'

const { getTitle } = utils

// The titles of the spine's entries come from their front matter
type Titles = Pick<Spine, 'frontMatter'>

class Toc {
  static body() {
    return new File({
      contents: Buffer.from(
        `<nav id="toc" epub:type="toc"><h2>Table of Contents</h2>{% body %}</nav>`
      ),
    })
  }

  static item(data: TocEntry, spine: Titles) {
    const url = `${data.relativePath}.xhtml`
    return `<a href="${url}">${Html.escape(getTitle(data, spine))}</a>`
  }

  static items(data: TocEntry[], spine: Titles): string {
    return `
      <ol>
        ${data.reduce((acc, curr) => {
          if (curr.in_toc === false) return acc

          return acc.concat(`
            <li>
              ${Toc.item(curr, spine)}
              ${curr.nodes && curr.nodes.length ? Toc.items(curr.nodes, spine) : ''}
            </li>
          `)
        }, '')}
      </ol>
  `
  }
}

export default Toc
