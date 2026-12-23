import crypto from 'node:crypto'
import path from 'node:path'
import {
  type BuildContext,
  type Metadata,
  Template,
} from '@canopycanopycanopy/b-ber-lib'
import { getImageDimensions } from '@canopycanopycanopy/b-ber-lib/utils'
import log from '@canopycanopycanopy/b-ber-logger'
import Xhtml from '@canopycanopycanopy/b-ber-templates/Xhtml'
import fs from 'fs-extra'
import PureImage from 'pureimage'
import {
  bookMetadata,
  dist,
  libVersion,
  type ProjectContext,
  src,
} from '../context'

// The part of pureimage's 2D context that `wrapText` uses. Written out rather
// than imported because pureimage's types are an ambient stub, which tsdown's
// declaration build does not see
interface TextContext {
  measureText(text: string): { width: number }
  fillText(text: string, x: number, y: number): void
}

// A generated cover's file name begins with this. Before TASK-170 a build
// saved its generated cover into the project's `_images`, so many projects
// have one there, listed in metadata.yml or left over
const COVER_PREFIX = '__bber_cover__'

// Whether a file in `_images` is a cover b-ber generated
export const isGeneratedCover = (fileName: string): boolean =>
  path.basename(fileName).startsWith(COVER_PREFIX)

// The generated cover's design
const WIDTH = 1600
const HEIGHT = 2400
const FONT_SIZE = 45
const LINE_HEIGHT = FONT_SIZE * 1.35
const MARGIN_LEFT = FONT_SIZE * 2
const MARGIN_TOP = FONT_SIZE * 2
const COLOR_BACKGROUND = '#5050c5'
const COLOR_TEXT = '#ffffff'
const FONT_NAME = 'Free Universal'

// File name needs to be added to copy.sh
const FONT_FILE = 'freeuniversal-bold-webfont.ttf'

// The cover a build uses
export interface CoverImage {
  // Its file name, which is `images/<entry>` in the build
  entry: string
  // Where it is: in the project's `_images`, or where it was generated
  file: string
  // Drawn by b-ber from the book's metadata, because metadata.yml lists no
  // cover. A build lists it in its own metadata only (`metadataWithCover`)
  generated: boolean
}

// metadata.yml's terms and values. They were read when the module was
// imported, so `--src` drew the cover from `config.yml`'s source directory
const metadataObject = (ctx: ProjectContext) =>
  ctx.project.metadata.json().reduce<Record<string, string>>((acc, curr) => {
    if (curr.term && curr.value) {
      acc[curr.term] = curr.value
    }

    return acc
  }, {})

const wrapText = (
  ctx: TextContext,
  text: string,
  nextY: () => number
): void => {
  const maxWidth = WIDTH - MARGIN_LEFT * 2
  const words = text.split(' ')
  let line = ''

  for (let n = 0; n < words.length; n++) {
    const testLine = `${line}${words[n]} `
    const metrics = ctx.measureText(testLine)
    const testWidth = metrics.width

    if (testWidth > maxWidth && n > 0) {
      ctx.fillText(line, MARGIN_LEFT, nextY())
      line = `${words[n]} `
    } else {
      line = testLine
    }
  }

  ctx.fillText(line, MARGIN_LEFT, nextY())
}

// Draws a cover showing the book's metadata (title, b-ber's version, …) into
// `file`
const drawCover = (ctx: ProjectContext, file: string) =>
  new Promise<void>((resolve) => {
    const img = PureImage.make(WIDTH, HEIGHT)
    const canvas = img.getContext('2d')
    const font = PureImage.registerFont(
      path.join(__dirname, FONT_FILE),
      FONT_NAME
    )
    const metadata: Record<string, string> = {
      title: '',
      creator: '',
      'date-modified': String(new Date()),
      identifier: '',
      ...metadataObject(ctx),
    }

    // The next paragraph's Y position
    let posY = 0
    const nextY = () => {
      posY = posY ? posY + LINE_HEIGHT : MARGIN_TOP + FONT_SIZE
      return posY
    }

    return font.load(() => {
      canvas.fillStyle = COLOR_BACKGROUND
      canvas.fillRect(0, 0, WIDTH, HEIGHT)

      canvas.font = `${FONT_SIZE}px '${FONT_NAME}'`
      canvas.fillStyle = COLOR_TEXT

      // add text
      canvas.fillText('Title', MARGIN_LEFT, nextY())
      canvas.fillText(metadata.title, MARGIN_LEFT, nextY())
      canvas.fillText('', MARGIN_LEFT, nextY())

      canvas.fillText('Creator', MARGIN_LEFT, nextY())
      canvas.fillText(metadata.creator, MARGIN_LEFT, nextY())
      canvas.fillText('', MARGIN_LEFT, nextY())

      canvas.fillText('Publisher', MARGIN_LEFT, nextY())
      canvas.fillText(metadata.publisher, MARGIN_LEFT, nextY())
      canvas.fillText('', MARGIN_LEFT, nextY())

      canvas.fillText('Description', MARGIN_LEFT, nextY())
      wrapText(canvas, metadata.description, nextY)
      canvas.fillText('', MARGIN_LEFT, nextY())

      canvas.fillText('b-ber version', MARGIN_LEFT, nextY())
      canvas.fillText(libVersion(), MARGIN_LEFT, nextY())

      return PureImage.encodeJPEGToStream(img, fs.createWriteStream(file))
        .then(() => {
          log.info('cover generated image [%s]', file)
          resolve()
        })
        .catch((err) => {
          throw log.error(err)
        })
    })
  })

// The cover a build uses: the image metadata.yml lists, in the project's
// `_images`, or one generated from the book's metadata into `dir`. It reads
// the project and writes only to `dir`.
//
// It depends on nothing a target sets, so a run prepares it once, before
// any target builds, into the run's working directory (b-ber-tasks' `run`,
// TASK-166), and every target's `cover` step uses that one
export async function coverImage(
  ctx: ProjectContext,
  dir: string
): Promise<CoverImage> {
  const listed = bookMetadata(ctx, 'cover')

  if (listed) {
    // TODO: fixme, for generated covers
    // @issue: https://github.com/triplecanopy/b-ber/issues/208
    const entry = listed.replace(/_jpg$/, '.jpg')
    log.info('cover verify image [%s]', entry)

    const file = src(ctx).images(entry)
    if (!fs.existsSync(file)) {
      throw log.error('Cover image listed in metadata.yml cannot be found')
    }

    return { entry, file, generated: false }
  }

  const entry = `${COVER_PREFIX}${crypto.randomBytes(20).toString('hex')}.jpg`
  const file = path.join(dir, entry)
  log.info('cover generated image [%s]', entry)

  await fs.mkdirp(dir)
  await drawCover(ctx, file)

  return { entry, file, generated: true }
}

// The project's metadata with a generated cover listed, as the cover, for
// one build: the OPF, web and reader read the cover from the metadata.
// metadata.yml is not written (TASK-170)
export const metadataWithCover = (
  metadata: Metadata,
  image: CoverImage
): Metadata => {
  if (!image.generated) return metadata
  const entries = [...metadata.json(), { term: 'cover', value: image.entry }]
  return { ...metadata, json: () => entries }
}

// cover.xhtml: the image, at its size, in an SVG
const coverXHTML = (image: CoverImage) => {
  const { width, height } = getImageDimensions(image.file)
  const href = `images/${encodeURIComponent(image.entry)}`
  const svg = Xhtml.cover({ width, height, href })

  log.info('cover build [cover.xhtml]')
  return Template.render(svg, Xhtml.body())
}

const writeCoverXHTML = async (ctx: BuildContext, content: string) => {
  // Omit cover.xhtml where the target has no cover page (pdf), so that
  // users can define special treatment for the cover in config.yml
  if (!ctx.target.features.coverPage) return

  await fs.mkdirp(dist(ctx).text())
  await fs.writeFile(dist(ctx).text('cover.xhtml'), content)

  log.info('cover wrote XML [cover.xhtml]')
}

// The build's cover step: `cover.xhtml`, for the image the run prepared
// (`coverImage`): the one metadata.yml lists, or one generated from the
// book's metadata, which is copied into the build's images. The build's
// metadata lists a generated one already (`metadataWithCover`). Writes
// nothing to the project
const cover = async (
  ctx: BuildContext,
  image: CoverImage
): Promise<CoverImage> => {
  try {
    if (image.generated) {
      await fs.mkdirp(dist(ctx).images())
      await fs.copy(image.file, dist(ctx).images(image.entry))
    }
    await writeCoverXHTML(ctx, coverXHTML(image))
    return image
  } catch (err) {
    throw log.error(err)
  }
}

// `bber cover`: keeps a generated cover in the project, which a build never
// writes to. Where metadata.yml lists no cover, generates one into `_images`,
// lists it in metadata.yml, and removes the covers b-ber generated there
// before. Not a build step
export async function saveCover(ctx: BuildContext): Promise<CoverImage> {
  try {
    const metadataYAML = src(ctx).root('metadata.yml')
    if (!fs.existsSync(metadataYAML)) {
      throw log.error(
        `cover [${metadataYAML}] does not exist, so the cover cannot be listed in it`
      )
    }

    const image = await coverImage(ctx, src(ctx).images())
    if (!image.generated) return image

    const outdated = (await fs.readdir(src(ctx).images())).filter(
      (file) => isGeneratedCover(file) && file !== image.entry
    )
    await Promise.all(
      outdated.map(async (file) => {
        await fs.remove(src(ctx).images(file))
        log.info('cover remove outdated cover image [%s]', file)
      })
    )

    ctx.project.metadata.add({ term: 'cover', value: image.entry })
    await fs.writeFile(metadataYAML, ctx.project.metadata.yaml())
    log.notice(`cover added [${image.entry}] to [${metadataYAML}]`)

    return image
  } catch (err) {
    throw log.error(err)
  }
}

export default cover
