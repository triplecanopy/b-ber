import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { distDir } from '../context'

// Removes the target's output directory, the only thing a target owns,
// `<dist>/<target>`: nothing beside it is touched (TASK-169). It used to
// remove the target's `*.<target>` files in the project's root too. A staged
// build removes its staging copy, where there is nothing yet, and `publish`
// replaces the real one once the build has succeeded (TASK-166)
const clean = async (ctx: BuildContext) => {
  await fs.mkdirp(path.dirname(distDir(ctx)))
  await fs.remove(distDir(ctx))
  log.info('clean remove [%s]', distDir(ctx))
}

export default (ctx: BuildContext) =>
  clean(ctx).catch((err) => {
    throw log.error(err)
  })
