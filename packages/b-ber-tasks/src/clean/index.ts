import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { distDir } from '../context'

// Removes a target's output directory, `dir`, and outdated builds: the
// target's files beside it, `*.<target>`. A staged build calls it on its
// staging directory, where there is nothing yet, and again on the real
// output, once it has succeeded and its output replaces it (TASK-166)
export const removeOutput = (dir: string, target: string): Promise<void> => {
  const projectRoot = path.dirname(dir)
  const fileType = `.${target}`

  const promises = fs
    .readdirSync(projectRoot)
    .filter((a) => path.extname(a) === fileType)
    .map((b) =>
      fs
        .remove(path.join(projectRoot, b))
        .then(() => log.info('clean remove [%s]', b))
    )

  return Promise.all(promises).then(() =>
    fs.remove(dir).then(() => log.info('clean remove [%s]', dir))
  )
}

// Removes what the build is about to write: its output directory and the
// target's files beside it
const clean = (ctx: BuildContext) =>
  fs
    .mkdirp(path.dirname(distDir(ctx)))
    .then(() => removeOutput(distDir(ctx), ctx.target.name))

export default (ctx: BuildContext) =>
  clean(ctx).catch((err) => {
    throw log.error(err)
  })
