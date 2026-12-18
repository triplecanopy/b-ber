import { figure, iframe, media, vimeo } from './helpers'
import type { FigureTemplates } from './types'

const reader: FigureTemplates = {
  landscape: (data) =>
    figure({ data, ratioName: 'landscape', applyInlineClasses: true }),
  portrait: (data) =>
    figure({ data, ratioName: 'portrait', applyInlineClasses: true }),
  'portrait-high': (data) =>
    figure({ data, ratioName: 'portrait-high', applyInlineClasses: true }),
  square: (data) =>
    figure({ data, ratioName: 'square', applyInlineClasses: true }),
  audio: (data) => media({ ...data, applyInlineClasses: true }),
  video: (data) => media({ ...data, applyInlineClasses: true }),
  iframe: (data) => iframe({ ...data, applyInlineClasses: true }),
  vimeo: (data, ctx) => vimeo({ ...data, applyInlineClasses: true }, ctx),
}

export default reader
