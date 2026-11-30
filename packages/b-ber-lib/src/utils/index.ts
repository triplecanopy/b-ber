import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { imageSize } from 'image-size'
import find from 'lodash/find'
import findIndex from 'lodash/findIndex'
import uniq from 'lodash/uniq'
import mime from 'mime-types'
import state from '../State'
import Url from '../Url'

interface EnsureOptions {
  files?: Array<{ absolutePath: string; content: string }>
  dirs?: string[]
  prefix?: string
  src?: string
}

interface UnsupportedInlineOptions {
  id: string
  commentStart: string
  commentEnd: string
  attrString: string
  mediaType: string
  poster: string
}

// Get a file's relative path to the OPS
export const opsPath = (fpath: string, base: string): string =>
  fpath.replace(new RegExp(`^${base}${path.sep}OPS${path.sep}?`), '')

// https://www.w3.org/TR/xml-names/#Conformance
export const fileId = (str: string): string =>
  `_${str.replace(/[^a-zA-Z0-9_-]/g, '_')}`

// Read an image's pixel dimensions. The whole file is read, rather than the
// fixed 512KB prefix image-size's own file readers take, so a JPEG whose
// metadata pushes its frame header past that point still measures. image-size's
// errors do not name the file, so it is added here: a bad image in a book is
// otherwise impossible to find.
export const getImageDimensions = (
  filePath: string
): { width: number; height: number } => {
  try {
    const { width, height } = imageSize(fs.readFileSync(filePath))
    return { width, height }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`Could not read image dimensions [${filePath}]: ${message}`)
  }
}

// Determine an image's orientation
export const getImageOrientation = (w: number, h: number): string | null => {
  // assign image class based on w:h ratio
  const widthToHeight = w / h
  let imageType: string | null = null

  if (widthToHeight < 0.61) imageType = 'portrait-high'
  if (widthToHeight >= 0.61 && widthToHeight < 1) imageType = 'portrait'
  if (widthToHeight === 1) imageType = 'square'
  if (widthToHeight > 1) imageType = 'landscape'
  return imageType
}

// TODO: the whole figures/generated pages/user-configurable YAML thing should
// be worked out better. one reason is below, where we need the title of a
// generated page, but since metadata is attached in the frontmatter YAML of an
// MD file, there is no reference for the metadata.
// @issue: https://github.com/triplecanopy/b-ber/issues/208
//
// this is provisional, will just cause more confusion in the future
export const getTitle = (page: { name: string; title?: string }): string => {
  if (page.name === 'figures-titlepage') return 'Figures'
  const meta = state.spine.frontMatter.get(page.name) as
    | Record<string, unknown>
    | undefined
  return meta && meta.title ? (meta.title as string) : page.title || page.name
}

export const getBookMetadata = (term: string): string => {
  const entry = find(state.metadata.json() as unknown[], { term }) as
    | Record<string, unknown>
    | undefined
  if (entry && entry.value) return entry.value as string
  log.warn(`Could not find metadata value for ${term}`)
  return ''
}

export const safeWrite = (dest: string, data: string): Promise<void> =>
  fs.existsSync(dest) ? Promise.resolve() : fs.writeFile(dest, data)

// `yargs` is the yargs instance whose `fail` handler this is
/**
 * @deprecated b-ber-cli no longer uses this: it exits 0, which hides a usage
 * error from a script. The CLI's own handler is `fail` in b-ber-cli's
 * src/lib/exit.ts.
 */
export const fail = (
  _msg: unknown,
  _err: unknown,
  yargs: { showHelp(): unknown }
): void => {
  yargs.showHelp()
  process.exit(0)
}

const ensureDirs = (
  dirs: string[],
  prefix: string,
  src: string
): Promise<unknown[]> => {
  const cwd = process.cwd()
  const dirs_ = uniq(
    [
      `${prefix}/${src}`,
      `${prefix}/${src}/_fonts`,
      `${prefix}/${src}/_images`,
      `${prefix}/${src}/_javascripts`,
      `${prefix}/${src}/_markdown`,
      `${prefix}/${src}/_media`,
      `${prefix}/${src}/_stylesheets`,
      `${prefix}/themes`,
    ].concat(dirs)
  ).map((a) => fs.ensureDir(path.join(cwd, a)))

  return Promise.all(dirs_)
}

const ensureFiles = (
  files: Array<{ absolutePath: string; content: string }>,
  prefix: string,
  src: string
): Promise<unknown[]> => {
  const files_ = [
    {
      absolutePath: path.resolve(prefix, src, 'toc.yml'),
      content: '',
    },
  ]
    .filter(({ absolutePath }) => findIndex(files, { absolutePath }) < 0)
    .concat(files)
    .reduce(
      (acc: Promise<void>[], curr) =>
        fs.existsSync(curr.absolutePath)
          ? acc
          : acc.concat(fs.writeFile(curr.absolutePath, curr.content)),
      []
    )
  return Promise.all(files_)
}

// make sure all necessary files and directories exist. `src` is the project's
// source directory, relative to `prefix`; it was always `_project` before
// TASK-163, whatever the project's `src` was
export const ensure = ({
  files = [],
  dirs = [],
  prefix = '',
  src = '_project',
}: EnsureOptions = {}): Promise<unknown> =>
  ensureDirs(dirs, prefix, src)
    .then(() => ensureFiles(files, prefix, src))
    .catch((err) => {
      throw log.error(err)
    })

const trimLeadingSlash = (s: string): string => s.replace(/^\//, '')

export const resolveIntersectingUrl = (u: string, p: string): string => {
  let url: URL

  try {
    url = new URL(u)
  } catch (err) {
    log.warn(`${(err as Error).message}: "${u}"`)
    return u
  }

  const { pathname } = url

  let urlParts = pathname.split('/').filter(Boolean)
  let pathParts = p.split('/').filter(Boolean)

  // Remove filename if there is one
  if (/\./.test(urlParts[urlParts.length - 1])) {
    urlParts.pop()
  }

  // Find indices where to slice arrays
  let intersectionIndices: number[] = []
  for (let i = 0; i < urlParts.length; i++) {
    for (let j = 0; j < pathParts.length; j++) {
      if (urlParts[i] === pathParts[j]) {
        intersectionIndices = [i, j]
        break
      }
    }
  }

  const [uIdx, pIdx] = intersectionIndices

  urlParts = urlParts.slice(0, uIdx)
  pathParts = pathParts.slice(pIdx)

  const intersection = urlParts.concat(pathParts)

  url.pathname = intersection.join('/')

  return url.href
}

const webpubManifestResource =
  (base: string) =>
  (file: string): { href: string; type: string | false } => {
    const href = resolveIntersectingUrl(base, file)

    return {
      href,
      type: mime.lookup(file),
    }
  }

const webpubManifestReadingOrderItem =
  (base: string) =>
  ({
    title,
    file,
  }: {
    title: string
    file: string
  }): { href: string; title: string; type: string } => {
    const href = resolveIntersectingUrl(base, file)

    return {
      href,
      title,
      type: 'text/xhtml',
    }
  }

// https://github.com/readium/webpub-manifest. `url` is the absolute URL its
// links are based on, config.yml's `reader.url`
export const generateWebpubManifest = (
  files: string[],
  url: string
): Record<string, unknown> => {
  const remoteURL = Url.trimSlashes(url)

  // Build a map to sort the files according to the position in the spine
  const fileMap = new Map(files.map((f) => [path.basename(f), f]))

  // Create the items for the manifest's reading order
  const readingOrderItems = state.spine.flattened.reduce(
    (acc: Array<{ file: string; title: string }>, curr) => {
      const file = fileMap.get(
        `${(curr as { fileName: string }).fileName}.xhtml`
      )
      return !file
        ? acc
        : acc.concat({ file, title: (curr as { title: string }).title })
    },
    []
  )

  const readingOrder = readingOrderItems.map(
    webpubManifestReadingOrderItem(remoteURL)
  )

  const resources = files
    .filter((file) => path.basename(file).charAt(0) !== '.')
    .map(webpubManifestResource(remoteURL))

  const manifest = {
    '@context': 'https://readium.org/webpub-manifest/context.jsonld',

    metadata: {
      '@type': 'http://schema.org/Book',
      title: getBookMetadata('title'),
      author: getBookMetadata('creator'),
      identifier: getBookMetadata('identifier'),
      language: getBookMetadata('language'),
      publisher: getBookMetadata('publisher'),
      modified: new Date().toISOString(),
    },

    links: [
      {
        rel: 'self',
        href: `${remoteURL}/${trimLeadingSlash(state.distDir)}/manifest.json`,
        type: 'application/webpub+json',
      },
    ],

    readingOrder,
    resources,
  }

  return manifest
}

// b-ber-grammar-* utilities
export const validatePosterImage = (asset: string, type: string): string => {
  const assetPath = state.src.images(asset)

  if (!fs.existsSync(assetPath)) {
    throw log.error(
      `bber-directives: Poster image for [${type}] does not exist`
    )
  }

  return asset
}

export const renderPosterImage = (poster: string): string =>
  poster ? `<img src="${poster}" alt="Poster Image"/>` : ''

export const renderCaption = (caption: string, mediaType: string): string =>
  caption ? `<p class="caption caption__${mediaType}">${caption}</p>` : ''

export const getMediaType = (type: string): string => {
  const index = type.indexOf('-')
  return index > -1 ? type.substring(0, index) : type
}

// Only render unsupported HTML for inline embeds since the unsupported figure
// in the LOI is handled by b-ber-templates. Not great UI to have to click to
// the LOI to see that something is unsupported, but vimeo directives should
// mostly be managed by media.yml which supports fallbacks.
export function createUnsupportedInline({
  id,
  commentStart,
  commentEnd,
  attrString,
  mediaType,
  poster,
}: UnsupportedInlineOptions): string {
  return `
    ${commentStart}
    <section class="${mediaType} figure__large figure__inline">
      <div id="${id}" ${attrString}>
        <div class="media__fallback media__fallback__${mediaType} media__fallback--image">
          <figure>
            ${renderPosterImage(poster)}
          </figure>
        </div>
        <p class="media__fallback media__fallback__${mediaType} media__fallback--text">Your device does not support embedded media.</p>
      </div>
    </section>
    ${commentEnd}`
}

// `lineNumber` is only interpolated into the message, and is null when
// markdown-it gives the token no source map
export function ensureSource(
  obj: { source?: string },
  type: string,
  fileName: string,
  lineNumber: number | null
): void {
  if (!obj.source) {
    throw log.error(
      `Directive [${type}] requires a [source] attribute at [${fileName}:${lineNumber}]`
    )
  }
}

export function ensurePoster(obj: { poster?: string }, type: string): void {
  if (!obj.poster) return

  validatePosterImage(obj.poster, type)
  // eslint-disable-next-line no-param-reassign
  obj.poster = `../images/${encodeURIComponent(path.basename(obj.poster))}`
}

// Marks an embed as live or not in the target being built
export function ensureSupportedClassNames(obj: { classes?: string }): void {
  const { liveEmbeds } = state.target.features
  // eslint-disable-next-line no-param-reassign
  obj.classes += ` embed ${liveEmbeds ? '' : 'un'}supported`
}
