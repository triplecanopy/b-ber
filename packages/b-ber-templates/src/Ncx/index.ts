import {
  Html,
  type Metadata,
  type Spine,
  utils,
} from '@canopycanopycanopy/b-ber-lib'
import find from 'lodash/find'
import has from 'lodash/has'
import File from 'vinyl' // eslint-disable-line import/no-unresolved
import type { TocEntry } from '../types'

const { getTitle } = utils

// The titles of the spine's entries come from their front matter
type Titles = Pick<Spine, 'frontMatter'>

class Ncx {
  static head(metadata: Metadata) {
    const entry = find(metadata.json(), { term: 'identifier' })
    const identifier = entry && has(entry, 'value') ? entry.value : ''
    return `
      <head>
        <meta name="dtb:uid" content="${identifier}"/>
        <meta name="dtb:depth" content="1"/>
        <meta name="dtb:totalPageCount" content="1"/>
        <meta name="dtb:maxPageNumber" content="1"/>
      </head>
    `
  }

  static title(metadata: Metadata) {
    const entry = find(metadata.json(), { term: 'title' })
    const title = entry && has(entry, 'value') ? entry.value : ''
    return `
      <docTitle>
        <text>${Html.escape(title)}</text>
      </docTitle>
    `
  }

  static author(metadata: Metadata) {
    const entry = find(metadata.json(), { term: 'creator' })
    const creator = entry && has(entry, 'value') ? entry.value : ''
    return `
      <docAuthor>
        <text>${Html.escape(creator)}</text>
      </docAuthor>
    `
  }

  static document(metadata: Metadata) {
    return new File({
      path: 'ncx.document.tmpl',
      contents: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
        <ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
          ${Ncx.head(metadata)}
          ${Ncx.title(metadata)}
          ${Ncx.author(metadata)}
          <navMap>
            {% body %}
          </navMap>
        </ncx>
      `),
    })
  }

  static navPoint(data: TocEntry, spine: Titles) {
    return `
      <navLabel>
        <text>${Html.escape(getTitle(data, spine))}</text>
      </navLabel>
      <content src="${data.relativePath}.xhtml" />
    `
  }

  static navPoints(data: TocEntry[], spine: Titles) {
    let index = 0

    function render(nodes: TocEntry[] | undefined): string {
      if (!nodes || !nodes.length) return ''
      return nodes.reduce((acc, curr) => {
        if (curr.in_toc === false) return acc
        index += 1
        return acc.concat(`
          <navPoint id="navPoint-${index}" playOrder="${index}">
            ${Ncx.navPoint(curr, spine)}
            ${render(curr.nodes)}
          </navPoint>
        `)
      }, '')
    }

    const xml = render(data)
    return xml
  }
}

export default Ncx
