import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import zipper from 'epub-zipper'
import { bookMetadata, distDir, packageDir } from '../context'

// Zips the build's directory into `<identifier>.epub` in the build's package
// directory (`<dist>/epub/`, once in place, without the tree), unless
// `--no-compile` is given
const epub = (ctx: BuildContext): Promise<void> =>
  process.argv.includes('--no-compile')
    ? Promise.resolve()
    : zipper
        .create({
          input: distDir(ctx),
          output: packageDir(ctx),
          clean: true,
          fileName: bookMetadata(ctx, 'identifier'),
        })
        .catch((err) => {
          throw log.error(err)
        })

export default epub
