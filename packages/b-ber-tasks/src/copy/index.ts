import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { dist, src } from '../context'
import { type CoverImage, isGeneratedCover } from '../cover'

const FILE_SIZE_WARNING_LIMIT = 1500000 // 1.5Mb

// What the copy reads from the earlier steps
export interface CopyInputs {
  // The build's cover. When the build generated it, the covers earlier
  // versions of b-ber generated into `_images` are left out: a build used to
  // delete them from the project before it generated a new one (TASK-170)
  cover?: CoverImage
}

// Copy directories of assets into the output directory. config.yml's
// `ignore` could leave some out until TASK-183; its one use matched nothing
const copy = (ctx: BuildContext, { cover }: CopyInputs = {}) => {
  const from = src(ctx)
  const to = dist(ctx)
  const staleCover = (file: string) =>
    Boolean(cover?.generated) && isGeneratedCover(file)
  const dirs = [
    {
      from: path.resolve(from.images()),
      to: path.resolve(to.images()),
      skip: staleCover,
    },
    {
      from: path.resolve(from.fonts()),
      to: path.resolve(to.fonts()),
    },
    {
      from: path.resolve(from.media()),
      to: path.resolve(to.media()),
    },
  ]

  const promises = dirs.map((dir) =>
    fs
      .mkdirp(dir.to)
      // A project without the directory has nothing to copy. A build created
      // it in the project until TASK-170
      .then(() => fs.pathExists(dir.from))
      .then((exists) =>
        exists
          ? fs.copy(dir.from, dir.to, {
              overwrite: false,
              filter: (file: string) =>
                path.basename(file).charAt(0) !== '.' && !dir.skip?.(file),
            })
          : undefined
      )
      .then(() => fs.readdir(dir.to))
      .then((files) => {
        const baseTo = `${path.basename(dir.to)}`
        files.forEach((file) => {
          const { size } = fs.statSync(path.join(dir.to, file))

          log.info('copy [%s - {%d}]', `${baseTo}/${file}`, size)

          if (size > FILE_SIZE_WARNING_LIMIT) {
            log.warn(
              'copy [%s - {%d}] Large file sizes may cause performance issues in some output formats',
              file,
              size
            )
          }
        })
      })
  )

  return Promise.all(promises).catch((err) => {
    throw log.error(err)
  })
}

export default copy
