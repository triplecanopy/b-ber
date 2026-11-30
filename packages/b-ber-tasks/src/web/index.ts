// Since the file structure for the `web` build is quite different from the
// other (ebook-style) builds, it's better for maintainability to rearrange
// the ebook-style directory structure rather than inserting a bunch of
// conditionals into the various build scripts.
//
// This script can also be modularized in the future as an `ebook-to-static-
// site` module for external use

import {
  type BuildContext,
  type Spine,
  type SpineItem,
  Url,
} from '@canopycanopycanopy/b-ber-lib'
import { generateWebpubManifest } from '@canopycanopycanopy/b-ber-lib/utils'
import log from '@canopycanopycanopy/b-ber-logger'
import Toc from '@canopycanopycanopy/b-ber-templates/Toc'
import { load as loadHtml } from 'cheerio'
import fs from 'fs-extra'
import find from 'lodash/find'
import findIndex from 'lodash/findIndex'
import has from 'lodash/has'
import path from 'path'
import rrdir from 'recursive-readdir'
import { bookMetadata, distDir } from '../context'
import Template from './Template'

// Class to manage pagination for web layout. when building an epub, figures are
// handled outside of the spine, mostly so that they can have hashed file names
// (since they're generated on the fly), and so that the individual figures
// pages are not listed in the YAML files. the `WebFlow` class creates a new
// spine by merging in the loi
class WebFlow {
  spine: any
  loi: any[]

  constructor({ spine, loi }: { spine: any; loi: any[] }) {
    this.spine = spine
    this.loi = loi

    this.prepareLoi()
    this.addFiguresToSpine()
    this.removeNonLinearEntriesFromSpine()
    this.removeTocFromSpine()
  }

  // TODO: the naming scheme for figures is slightly different for figures (the
  // `fileName` property has a file extension). @issue:
  // https://github.com/triplecanopy/b-ber/issues/208
  prepareLoi() {
    this.loi = this.loi.map((a) => {
      const b = { ...a }
      b.fileName = b.fileName.replace(/\.xhtml$/, '')
      b.relativePath = b.relativePath.replace(/\.xhtml$/, '')
      return b
    })
  }

  getFiguresPageIndex() {
    const fileName = 'figures-titlepage'
    return findIndex(this.spine.flattened, { fileName })
  }

  addFiguresToSpine() {
    if (!this.loi.length) return

    const figuresPageIndex = this.getFiguresPageIndex()
    if (figuresPageIndex < 0) return

    this.spine.flattened.splice(figuresPageIndex + 1, 0, ...this.loi)
  }

  removeNonLinearEntriesFromSpine() {
    this.spine = this.spine.flattened.filter((a: any) => a.linear)
  }

  removeTocFromSpine() {
    this.spine = this.spine.filter((a: any) => a.fileName !== 'toc')
  }
}

// What the web build's steps share: the build's context and what it read,
// its paths, and the reading order. One per build, passed down; these used to
// be module-level variables, shared by every build in the process
interface WebBuild {
  ctx: BuildContext
  spine: Spine
  toc: SpineItem[]
  DIST_PATH: string
  OPS_PATH: string
  BASE_URL: string
  ASSETS_TO_UNLINK: string[]
  // List of spine item entry `fileName`s
  OMIT_FROM_SEARCH: string[]
  flow: any // copy of spine for web task, see `WebFlow` above
}

function initialize(
  ctx: BuildContext,
  { spine, loi, toc }: { spine: Spine; loi: SpineItem[]; toc: SpineItem[] }
): WebBuild {
  const DIST_PATH = distDir(ctx)

  return {
    ctx,
    spine,
    toc,
    DIST_PATH,
    OPS_PATH: path.join(DIST_PATH, 'OPS'),
    BASE_URL: Url.addTrailingSlash(ctx.config.web.url),
    ASSETS_TO_UNLINK: [
      path.join(DIST_PATH, 'mimetype'),
      path.join(DIST_PATH, 'META-INF'),
      path.join(DIST_PATH, 'OPS/content.opf'),
      path.join(DIST_PATH, 'OPS/toc.ncx'),
    ],
    OMIT_FROM_SEARCH: ['toc'],
    flow: new WebFlow({ spine, loi }),
  }
}

async function moveAssetsToRootDirctory({ DIST_PATH, OPS_PATH }: WebBuild) {
  const files = fs.readdirSync(OPS_PATH)
  const dirs = files.filter(
    (file) =>
      file.charAt(0) !== '.' &&
      fs.statSync(path.join(OPS_PATH, file)).isDirectory()
  )

  const promises = dirs.map((dir) => {
    const from = path.join(OPS_PATH, dir)
    const to = path.join(DIST_PATH, dir)

    log.info('Moving [%s]', dir)
    return fs.move(from, to)
  })

  // Remove the OPS dir once all the moving assets have been moved
  await Promise.all(promises)
  return fs.remove(OPS_PATH)
}

function unlinkRedundantAssets({ ASSETS_TO_UNLINK }: WebBuild) {
  const promises = ASSETS_TO_UNLINK.map((file) => {
    log.info('Removing [%s]', path.basename(file))
    return fs.remove(file)
  })

  return Promise.all(promises)
}

function getProjectTitle(w: WebBuild) {
  let title = ''
  const titleEntry = bookMetadata(w.ctx, 'title')

  if (titleEntry) {
    title = titleEntry
  }

  return title
}

function getChapterTitle(w: WebBuild, fileName: string | undefined) {
  if (typeof fileName !== 'string') return getProjectTitle(w)

  const meta = w.spine.frontMatter.get(fileName)
  if (!meta?.title) return getProjectTitle(w)

  return (meta as any).title as string
}

function getProjectMetadataHTML(w: WebBuild) {
  return Template.metadata(w.ctx.project.metadata.json())
}

function getHeaderElement(w: WebBuild, fileName?: string) {
  const title = getChapterTitle(w, fileName) ?? ''
  return Template.header(title)
}

function createNavigationElement(w: WebBuild) {
  const { toc: prevToc, BASE_URL } = w

  // Filter out toc entry if it exists
  const toc = (prevToc as any[]).filter((item: any) => item.fileName !== 'toc')
  const tocHTML = Toc.items(toc).replace(/a href="/g, `a href="${BASE_URL}`)
  const metadataHTML = getProjectMetadataHTML(w)
  const title = getProjectTitle(w)

  const tocElement = Template.toc(BASE_URL, title, tocHTML)
  const infoElement = Template.info(metadataHTML)

  return { tocElement, infoElement }
}

function buttonPrev({ flow, BASE_URL }: WebBuild, filePath: string) {
  const fileName = path.basename(filePath, '.xhtml')
  const index = findIndex(flow.spine, { fileName })
  const prevIndex = index - 1

  let html = ''

  if (index > -1 && flow.spine[prevIndex]) {
    const href = `${flow.spine[prevIndex].fileName}.xhtml`
    html = Template.prev(BASE_URL, href)
  }

  return html
}

function buttonNext({ flow, BASE_URL }: WebBuild, filePath: string) {
  const fileName = path.basename(filePath, '.xhtml')
  const index = findIndex(flow.spine, { fileName })
  const nextIndex = index + 1

  let html = ''

  if (index > -1 && flow.spine[nextIndex]) {
    const href = `${flow.spine[nextIndex].fileName}.xhtml`
    html = Template.next(BASE_URL, href)
  }

  return html
}

function paginate(w: WebBuild, filePath: string) {
  return {
    prev: buttonPrev(w, filePath),
    next: buttonNext(w, filePath),
  }
}

function paginationNavigation(w: WebBuild, filePath: string) {
  const { prev, next } = paginate(w, filePath)
  return Template.pagination(prev, next)
}

function injectBaseURL({ BASE_URL }: WebBuild, script: any) {
  const script_ = typeof script === 'string' ? script : String(script)
  return Buffer.from(script_.replace(/%BASE_URL%/g, BASE_URL))
}

function getStyleBlock() {
  return Template.styles()
}

function getNavigationToggleScript(w: WebBuild) {
  const content = injectBaseURL(
    w,
    fs.readFileSync(path.join(__dirname, 'navigation.js'))
  )
  return Template.scripts(content)
}

function getWebWorkerScript(w: WebBuild) {
  const content = injectBaseURL(
    w,
    fs.readFileSync(path.join(__dirname, 'search.js'))
  )
  return Template.scripts(content)
}

function getEventHandlerScript(w: WebBuild) {
  const content = injectBaseURL(
    w,
    fs.readFileSync(path.join(__dirname, 'event-handlers.js'))
  )
  return Template.scripts(content)
}

function injectPageElementsIntoFile(w: WebBuild, filePath: string) {
  const { tocElement, infoElement } = createNavigationElement(w)
  const pageNavigation = paginationNavigation(w, filePath)
  const styleBlock = getStyleBlock()
  const navigationToggleScript = getNavigationToggleScript(w)
  const webWorkerScript = getWebWorkerScript(w)
  const evenHandlerScript = getEventHandlerScript(w)
  const headerElement = getHeaderElement(
    w,
    path.basename(filePath, path.extname(filePath))
  )

  log.info(`Adding pagination to ${path.basename(filePath)}`)

  const data = fs.readFileSync(filePath, 'utf8')

  // Prepare to modify publication content
  let contents

  // Prepend the dynamically generated elements to body, adding a
  // wrapper around the main publication content. this allows us to
  // create a sliding nav, fixed header, etc.
  contents = data.replace(
    /(<body[^>]*?>)/,
    Template.body(styleBlock, headerElement)
  )

  // Close the wrapper element, adding a little javascript for the
  // navigation toggle. should be moved to core when stable
  contents = contents.replace(
    /(<\/body>)/,
    Template.footer(
      pageNavigation,
      tocElement,
      infoElement,
      navigationToggleScript,
      webWorkerScript,
      evenHandlerScript
    )
  )

  log.info(`web writing ${path.basename(filePath)}`)

  return fs.writeFile(filePath, contents)
}

function injectPageElementsIntoFiles(w: WebBuild) {
  const textPath = path.join(w.DIST_PATH, 'text')
  const files = fs
    .readdirSync(textPath)
    .filter((file) => path.extname(file) === '.xhtml')
  const promises = files.map((file) => {
    const filePath = path.resolve(textPath, file)
    return injectPageElementsIntoFile(w, filePath)
  })

  return Promise.all(promises)
}

function indexPageContent({ flow, OMIT_FROM_SEARCH, OPS_PATH, BASE_URL }: WebBuild) {
  const { spine } = flow
  const records: any[] = []

  let fileIndex = -1
  const promises = spine
    .filter((a: any) => OMIT_FROM_SEARCH.indexOf(a.fileName) < 0)
    .map((entry: any) =>
      fs
        .readFile(path.join(OPS_PATH, `${entry.relativePath}.xhtml`), 'utf8')
        .then((data) => {
          const $ = loadHtml(data)
          const title = $('h1,h2,h3,h4,h5,h6').first().text()

          const body = $('body').text()
          const url = `${BASE_URL}text/${entry.fileName}.xhtml`

          fileIndex += 1
          records.push({ id: fileIndex, title, body, url })
        })
    )

  return Promise.all(promises).then(() => JSON.stringify(records))
}

function writeJSONPageData({ DIST_PATH }: WebBuild, json: string) {
  return fs.writeFile(path.join(DIST_PATH, 'search-index.json'), json)
}

function importVendorScripts({ DIST_PATH }: WebBuild) {
  const lunrPath = require.resolve('lunr')
  const outputPath = path.join(DIST_PATH, 'lunr.js')
  return fs.copy(lunrPath, outputPath)
}

function writeWebWorker(w: WebBuild) {
  const { DIST_PATH } = w
  const worker = injectBaseURL(
    w,
    fs.readFileSync(path.join(__dirname, 'worker.js'))
  )
  return fs.writeFile(path.join(DIST_PATH, 'worker.js'), worker)
}

function writeWebpubManifest({ ctx, DIST_PATH }: WebBuild) {
  return new Promise((resolve, reject) => {
    rrdir(DIST_PATH, (err1, files) => {
      // Returned: it used to go on to read `files`, which is undefined after
      // an error, and throw in the callback, where nothing caught it (#770)
      if (err1) return reject(err1)

      // Based on reader.url, which took over `remote_url`, the base it had
      // (TASK-181). The web build's own URL is TASK-182's: the manifest's
      // links work only from an absolute URL, and `web.url` is often `/`
      const manifest = generateWebpubManifest(files, ctx.config.reader.url)

      fs.writeJson(path.join(DIST_PATH, 'manifest.json'), manifest).then(
        resolve
      )
    })
  })
}

// subtracts 1 from `n` argument since `getPage` refrerences the spine,
// which is 0-indexed
function getPage({ flow, BASE_URL }: WebBuild, _n = -1) {
  const n = _n - 1
  const url = `${BASE_URL}text/${flow.spine[n].fileName}.xhtml`
  return url
}

function getFirstPage(w: WebBuild) {
  return getPage(w, 1)
}

function getCoverImage(w: WebBuild) {
  const metadata = w.ctx.project.metadata.json()
  const coverEntry = find(metadata, { term: 'cover' })
  const firstPage = getFirstPage(w)

  let coverImageSrc = 'images/'
  if (coverEntry && has(coverEntry, 'value')) {
    coverImageSrc += coverEntry.value
  }

  return Template.cover(firstPage, coverImageSrc)
}

function createIndexHTML(w: WebBuild) {
  const { BASE_URL, DIST_PATH } = w
  const { tocElement, infoElement } = createNavigationElement(w)
  const title = getProjectTitle(w)
  const coverImage = getCoverImage(w)
  const navigationToggleScript = getNavigationToggleScript(w)
  const webWorkerScript = getWebWorkerScript(w)
  const headerElement = getHeaderElement(w)
  const styleBlock = getStyleBlock()
  const robotsMeta = Template.robots(w.ctx.config.noindex)

  // TODO: should get dynamic page template here to ensure asset hash on production build
  // @issue: https://github.com/triplecanopy/b-ber/issues/232
  const indexHTML = Template.index(
    BASE_URL,
    robotsMeta,
    title,
    styleBlock,
    tocElement,
    infoElement,
    headerElement,
    coverImage,
    navigationToggleScript,
    webWorkerScript
  )

  return fs.writeFile(path.resolve(DIST_PATH, 'index.html'), indexHTML)
}

// Rearranges the epub's directory into a static site: the pages at the root,
// each with the site's navigation, an index page and a search index
const web = (
  ctx: BuildContext,
  inputs: { spine: Spine; loi: SpineItem[]; toc: SpineItem[] }
): Promise<unknown> => {
  let w: WebBuild

  return (
    Promise.resolve()
      .then(() => {
        w = initialize(ctx, inputs)
      })
      .then(() => unlinkRedundantAssets(w))

      // Create search index
      .then(() => indexPageContent(w))
      .then((json) => writeJSONPageData(w, json))

      // move files to root directory and create an index.html
      .then(() => moveAssetsToRootDirctory(w))
      .then(() => injectPageElementsIntoFiles(w))
      .then(() => createIndexHTML(w))

      // write scripts into HTML files
      .then(() => importVendorScripts(w))
      .then(() => writeWebpubManifest(w))
      .then(() => writeWebWorker(w))

      .catch((err) => {
        throw log.error(err)
      })
  )
}

export default web
