// How the figure grammar claims its line (`figure`, `figure-inline`): a
// separate module from the grammar's render, so that the parse (`/parse`)
// claims the line without loading the render half (TASK-179). The grammar's
// `renderer` returns this same `validate`

import type { DocumentEnv } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import isUndefined from 'lodash/isUndefined'

export const MARKER_OPEN_RE = /^(figure(?:-inline)?)(?::([^\s]+)(\s?.*)?)?$/

export const validate = (params: string, line: number, env: DocumentEnv) => {
  const match = params.trim().match(MARKER_OPEN_RE)
  if (!match) return false

  const [, , id, source] = match
  if (isUndefined(id) || isUndefined(source)) {
    // Images require `id` and `source`
    throw log.error(
      `Missing [id] or [source] attribute for [figure] directive${env.document.fileName}.md:${line}`
    )
  }

  return true
}
