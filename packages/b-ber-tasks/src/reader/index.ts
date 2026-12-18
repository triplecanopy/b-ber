/* eslint-disable camelcase */

import crypto from 'node:crypto'
import path from 'node:path'
import {
  type BuildContext,
  type MetadataEntry,
  type Spine,
  Url,
} from '@canopycanopycanopy/b-ber-lib'
import { generateWebpubManifest } from '@canopycanopycanopy/b-ber-lib/utils'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import find from 'lodash/find'
import rrdir from 'recursive-readdir'
import { dist } from '../context'

const OUTPUT_DIR_NAME = 'epub'
const EPUB_ASSETS = ['META-INF', 'OPS', 'mimetype']
const READER_MODULE_NAME = '@canopycanopycanopy/b-ber-reader'
const READER_MODULE_DIST_DIR = 'dist'

// Where one reader build writes, and where it found the reader app
interface ReaderPaths {
  outputDir: string
  // The book's directory in `outputDir`, from its identifier. Everything that
  // names the directory uses this one name (#769)
  bookDir: string
  apiDir: string
  readerAppPath: string | null
}

// config.yml's `reader.url`, where the reader is published: `<url>/<dist>-reader`
// unless the reader's section sets it (TASK-182). It is also where the reader
// looks for `api/books.json`, so it has to be absolute in production.
// `remote_url` was that URL until TASK-181, and had to equal `reader_url` for
// the reader to find the file (TASK-162, audit bug 5)
const readerURL = (ctx: BuildContext) => {
  const { url } = ctx.config.reader
  if (process.env.NODE_ENV === 'production' && /^http/.test(url) === false) {
    throw new Error(
      'Task [build/reader] requires reader.url in config.yml to be an http URL'
    )
  }
  return url
}

const createDirname = (s: string) => {
  if (!s || typeof s !== 'string') {
    return crypto.randomBytes(20).toString('hex')
  }
  return s.replace(/[^0-9a-zA-Z-]/g, '-')
}

// All of metadata.yml, or the value of one term
function getBookMetadata(ctx: BuildContext): MetadataEntry[]
function getBookMetadata(ctx: BuildContext, term: string): string
function getBookMetadata(
  ctx: BuildContext,
  term?: string
): MetadataEntry[] | string {
  const metadata = ctx.project.metadata.json()
  if (!term) return metadata

  const entry = find(metadata, { term })
  if (entry && entry.value) return entry.value

  log.warn(`Could not find metadata value for ${term}`)

  return ''
}

// `reader.controls` as reader-react's `uiOptions` prop, which is its own
// public API and keeps the old nesting. The downloads button hides itself
// when there are no downloads, so it is always on here
const uiOptions = (ctx: BuildContext) => {
  const { home, toc, info, chapter, page } = ctx.config.reader.controls
  return {
    navigation: {
      header_icons: { info, home, downloads: true, toc },
      footer_icons: { chapter, page },
    },
  }
}

// Where the reader app is: the installed module, or a symlinked one
const findReaderApp = (): string => {
  try {
    return path.join(
      path.dirname(path.join(require.resolve(READER_MODULE_NAME))),
      READER_MODULE_DIST_DIR
    )
  } catch (err) {
    // module not found using require.resolve, so we check if there's a symlinked version available
    log.warn(`Could not find globally installed module ${READER_MODULE_NAME}`)
  }

  const { paths } = module
  let modulePath: string | undefined
  for (let i = 0; i < paths.length; i++) {
    const _path = path.resolve(paths[i], READER_MODULE_NAME)
    if (fs.existsSync(_path)) {
      modulePath = _path
      break
    }
  }

  if (!modulePath) {
    throw log.error(
      `Cannot find module ${READER_MODULE_NAME}. Try running npm i -S ${READER_MODULE_NAME}`
    )
  }

  try {
    const readerAppPath = fs.realpathSync(
      path.join(modulePath, READER_MODULE_DIST_DIR)
    )
    const pkg = fs.readJsonSync(
      path.join(modulePath, READER_MODULE_DIST_DIR, 'package.json')
    )
    log.warn(`Loaded ${READER_MODULE_NAME} v${pkg.version}`)

    return readerAppPath
  } catch (err) {
    throw log.error(`
                A symlinked version of ${READER_MODULE_NAME} was found but is inaccessible.
                Try running npm i -S ${READER_MODULE_NAME}, or rebuilding the reader package if running this command in a development environment
            `)
  }
}

const createOutputDirs = ({ outputDir, apiDir }: ReaderPaths) =>
  fs.ensureDir(outputDir).then(() => fs.ensureDir(apiDir))

const copyEpubToOutputDir = (
  ctx: BuildContext,
  { outputDir, bookDir }: ReaderPaths
) => {
  const promises = EPUB_ASSETS.map((item) =>
    fs.move(dist(ctx).root(item), path.join(outputDir, bookDir, item))
  )

  return Promise.all(promises)
}

const writeBookManifest = (
  ctx: BuildContext,
  { apiDir, bookDir }: ReaderPaths
) => {
  // Get metadata for books.json
  const id = getBookMetadata(ctx, 'identifier')
  const title = getBookMetadata(ctx, 'title')

  // Only the trailing slash: `Url.trimSlashes` took a relative URL's leading
  // one, so the reader resolved the book against the page's directory
  const url = `${Url.removeTrailingSlash(readerURL(ctx))}/${OUTPUT_DIR_NAME}/${bookDir}`

  const cover = `${url}/OPS/images/${getBookMetadata(ctx, 'cover')}`

  // Get config required by reader for books.json
  const { downloads, layout } = ctx.config.reader
  const ui_options = uiOptions(ctx)

  const manifest = [{ title, url, cover, id, downloads, ui_options, layout }]

  // Write to an `api` dir in case the app is being deployed statically
  return fs.writeJson(path.join(apiDir, 'books.json'), manifest)
}

// The book's directory was read here by its raw identifier, which is not
// its name when the identifier has a character outside [0-9a-zA-Z-] (#769)
const writeWebpubManifest = (
  ctx: BuildContext,
  spine: Spine,
  { outputDir, bookDir }: ReaderPaths
) => {
  const assetsDir = path.join(process.cwd(), outputDir, bookDir, 'OPS')
  return rrdir(assetsDir).then((files) => {
    const manifest = generateWebpubManifest(
      files,
      readerURL(ctx),
      dist(ctx).root(),
      { spine, metadata: ctx.project.metadata }
    )
    // Returned, so that the task waits for it (#770)
    return fs.writeJson(dist(ctx).root('manifest.json'), manifest)
  })
}

const injectWebpubManifestLink = (ctx: BuildContext) => {
  const indexHTML = dist(ctx).root('index.html')
  const readerURL = Url.addTrailingSlash(ctx.config.reader.url)

  let contents: string
  contents = fs.readFileSync(indexHTML, 'utf8')
  contents = contents.replace(
    /<\/head>/,
    `<link rel="manifest" type="application/webpub+json" href="${readerURL}manifest.json"></head>`
  )

  return fs.writeFile(indexHTML, contents)
}

const copyReaderAppToOutputDir = (
  ctx: BuildContext,
  { readerAppPath }: ReaderPaths
) => {
  const promises = fs
    .readdirSync(readerAppPath as string)
    .map((file) =>
      fs.copy(
        path.join(readerAppPath as string, file),
        path.resolve(dist(ctx).root(file))
      )
    )

  return Promise.all(promises)
}

const injectServerDataIntoTemplate = (
  ctx: BuildContext,
  { bookDir }: ReaderPaths
) => {
  const indexHTML = dist(ctx).root('index.html')
  const readerURL = Url.addTrailingSlash(ctx.config.reader.url)
  // The book's directory, as for its manifest (#769)
  const bookURL = `${readerURL}${OUTPUT_DIR_NAME}/${bookDir}`
  const serverData = {
    books: [
      {
        title: getBookMetadata(ctx, 'title'),
        url: bookURL,
        cover: getBookMetadata(ctx, 'cover'),
      },
    ],
    bookURL,
    projectURL: Url.addTrailingSlash(ctx.config.reader.url),
    downloads: ctx.config.reader.downloads,
    loadRemoteLibrary: false,
    uiOptions: uiOptions(ctx),
    layout: ctx.config.reader.layout,
  }

  let contents: string
  contents = fs.readFileSync(indexHTML, 'utf8')
  contents = contents.replace(
    /__SERVER_DATA__ = {}/,
    `__SERVER_DATA__ = ${JSON.stringify(serverData)}`
  )

  return fs.writeFile(indexHTML, contents)
}

const updateAssetURLsWithAbsolutePaths = (ctx: BuildContext) => {
  const indexHTML = dist(ctx).root('index.html')
  const readerURL = Url.removeTrailingSlash(ctx.config.reader.url)

  let contents: string
  contents = fs.readFileSync(indexHTML, 'utf8')
  contents = contents.replace(/(src|href)="(\/[^"]+?)"/g, `$1="${readerURL}$2"`)

  return fs.writeFile(indexHTML, contents)
}

// Moves the epub's directory into `epub/<identifier>/`, beside the reader app
// and the manifests it loads the book from. The webpub manifest's reading
// order is the spine's
const reader = (
  ctx: BuildContext,
  { spine }: { spine: Spine }
): Promise<void> => {
  const paths: ReaderPaths = {
    outputDir: dist(ctx).root(OUTPUT_DIR_NAME),
    // Once: with no identifier it is a random hash
    bookDir: createDirname(getBookMetadata(ctx, 'identifier')),
    apiDir: dist(ctx).root('api'),
    readerAppPath: null,
  }

  return createOutputDirs(paths)
    .then(() => {
      paths.readerAppPath = findReaderApp()
    })
    .then(() => copyEpubToOutputDir(ctx, paths))
    .then(() => writeBookManifest(ctx, paths))
    .then(() => writeWebpubManifest(ctx, spine, paths))
    .then(() => copyReaderAppToOutputDir(ctx, paths))
    .then(() => injectServerDataIntoTemplate(ctx, paths))
    .then(() => updateAssetURLsWithAbsolutePaths(ctx))
    .then(() => injectWebpubManifestLink(ctx))
    .catch((err) => {
      throw log.error(err)
    })
}

export default reader
