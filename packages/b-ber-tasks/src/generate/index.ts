import path from 'node:path'
import {
  type Config,
  readConfig,
  readNavigation,
  resolveConfig,
  targets,
} from '@canopycanopycanopy/b-ber-lib'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import uniq from 'lodash/uniq'
import { appendToNavigation } from '../toc/write'

// Generate new Markdown documents
// Front matter for the new page. Empty values are left out of it, so only
// the title, which names the file, is required
type PageMetadata = { title: string } & Record<string, string | undefined>

const createFile = ({
  markdownDir,
  metadata,
}: {
  markdownDir: string
  metadata: PageMetadata
}) => {
  const frontmatter = `---\n${Object.entries(metadata).reduce(
    (acc, [k, v]) => (v ? acc.concat(`${k}: ${v}\n`) : acc),
    ''
  )}---\n`

  const { title } = metadata
  const fileName = `${title.replace(/[^a-z0-9_-]/gi, '-')}.md`
  const filePath = path.join(markdownDir, fileName)

  if (fs.existsSync(filePath))
    throw log.error(`_markdown${path.sep}${fileName} already exists, aborting`)

  return fs.writeFile(filePath, frontmatter).then(() => ({ fileName }))
}

// The navigation files the page is listed in: the one the targets read
// unless config.yml names another, then each target's own, as config.yml
// names them (TASK-172). `toc.yml` and every `<target>.yml` until a project
// names them. `src` is the project's source directory
const navigationFiles = (src: string): string[] => {
  // The command reported config.yml's warnings when it read it
  const config = readNavigation(
    readConfig(process.cwd(), { warn: false }),
    {},
    src
  )
  return uniq(
    [
      resolveConfig(config).navigation,
      ...Object.keys(targets).map(
        (target) => resolveConfig(config, target).navigation
      ),
    ].map((file) => path.normalize(file))
  )
}

const writePageMeta = async (
  src: string,
  { fileName }: { fileName: string }
) => {
  const root = (...args: string[]) => path.join(src, ...args)
  const [shared, ...own] = navigationFiles(src)
  const tocFile = root(shared)
  const pageMeta = (YamlAdaptor.load(tocFile) as string[]) || []
  const index = pageMeta.indexOf(fileName)

  if (index > -1) {
    throw new Error(
      `${fileName} already exists in [${path.basename(tocFile)}]. Aborting`
    )
  }

  const name = path.basename(fileName, '.md')
  await Promise.all(
    [tocFile, ...own.map((file) => root(file))].map((file) =>
      appendToNavigation(file, [{ name }])
    )
  )
  return { fileName }
}

// `bber generate`: a new Markdown page, listed in the navigation. Not a build
// step: `config` is the project's resolved config, which names its source
// directory
const generate = (metadata: PageMetadata, { src }: Pick<Config, 'src'>) => {
  // TODO: ensure markdown dir
  const markdownDir = path.join(src, '_markdown')
  return fs
    .mkdirp(markdownDir)
    .then(() => createFile({ markdownDir, metadata }))
    .then((resp) => writePageMeta(src, resp))
    .then(({ fileName }) => log.notice(`Generated new page [${fileName}]`))
    .catch((err) => {
      throw log.error(err)
    })
}

export default generate
