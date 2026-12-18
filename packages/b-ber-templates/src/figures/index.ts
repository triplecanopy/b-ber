import { type FigureTemplateSet, utils } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import epub from './epub'
import mobi from './mobi'
import reader from './reader'
import type { FigureContext, FigureData, FigureTemplates } from './types'
import web from './web'

const { getImageOrientation } = utils

const figures: Record<FigureTemplateSet, FigureTemplates> = {
  epub,
  mobi,
  reader,
  web,
}

type Mime = FigureData['mime']

// `test` converts its argument with ToString, which is what `String` does, so
// `false`, null and undefined become strings that do not match, as before
const isImage = (mime: Mime) => /^image/.test(String(mime))
const isAudio = (mime: Mime) => /^audio/.test(String(mime))
const isVideo = (mime: Mime) => /^video/.test(String(mime))
const isIframe = (type: string | undefined) => type === 'iframe'
const isVimeo = (type: string | undefined) => type === 'vimeo'

// Renders a figure with the target's own table. pdf, sample and xml name
// epub's, where they used to fall back on it silently
const figure = (data: FigureData, ctx: FigureContext): string => {
  const { width, height, mime, type } = data

  let format: string | null = null

  if (isIframe(type) || isVimeo(type)) {
    format = type
  } else if (isImage(mime)) {
    // Only the image grammar sets an image MIME type, and it always sets the
    // pixel dimensions
    format = getImageOrientation(width as number, height as number)
  } else if (isAudio(mime)) {
    format = 'audio'
  } else if (isVideo(mime)) {
    format = 'video'
  }

  if (!format) {
    throw log.error(
      `bber-templates: [${data.source}] is of unsupported media type [${mime}]`
    )
  }

  // `format` is derived from the data's own MIME type or directive, so the
  // template it selects is the one that accepts this data
  return (
    figures[ctx.target.figureTemplates][format as keyof FigureTemplates] as (
      data: FigureData,
      ctx: FigureContext
    ) => string
  )(data, ctx)
}

export type { FigureContext, FigureData }
export default figure
