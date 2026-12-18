import { figure, media, unsupported } from './helpers'
import type { FigureTemplates } from './types'

const mobi: FigureTemplates = {
  portrait: (data) =>
    figure({ data, ratioName: 'portrait', linkImages: false }),
  landscape: (data) =>
    figure({ data, ratioName: 'landscape', linkImages: false }),
  'portrait-high': (data) =>
    figure({ data, ratioName: 'portrait-high', linkImages: false }),
  square: (data) => figure({ data, ratioName: 'square', linkImages: false }),
  audio: (data) => media({ ...data, applyInlineClasses: true }),
  video: (data) => media({ ...data, applyInlineClasses: true }),
  iframe: (data, ctx) => unsupported({ data, applyInlineClasses: true }, ctx),
  vimeo: (data, ctx) => unsupported({ data, applyInlineClasses: true }, ctx),
}

export default mobi
