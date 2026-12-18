import { figure, iframe, media, vimeo } from './helpers'
import type { FigureTemplates } from './types'

const web: FigureTemplates = {
  portrait: (data) => figure({ data, ratioName: 'portrait' }),
  landscape: (data) => figure({ data, ratioName: 'landscape' }),
  'portrait-high': (data) => figure({ data, ratioName: 'portrait-high' }),
  square: (data) => figure({ data, ratioName: 'square' }),
  audio: (data) => media({ ...data, applyInlineClasses: true }),
  video: (data) => media({ ...data, applyInlineClasses: true }),
  iframe: (data) => iframe({ ...data, applyInlineClasses: true }),
  vimeo: (data, ctx) => vimeo({ ...data, applyInlineClasses: true }, ctx),
}

export default web
