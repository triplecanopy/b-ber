import path from 'node:path'
import {
  readConfig,
  readNavigation,
  resolveConfig,
  targets,
} from '@canopycanopycanopy/b-ber-lib'
import state from '@canopycanopycanopy/b-ber-lib/State'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import uniq from 'lodash/uniq'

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
// names them
const navigationFiles = (): string[] => {
  // config.yml was reported when State read it
  const config = readNavigation(
    readConfig(process.cwd(), { warn: false }),
    {},
    state.config.src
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

const writePageMeta = ({ fileName }: { fileName: string }) => {
  const [shared, ...own] = navigationFiles()
  const tocFile = state.src.root(shared)
  const pageMeta = (YamlAdaptor.load(tocFile) as string[]) || []
  const index = pageMeta.indexOf(fileName)
  const content = `\n- ${path.basename(fileName, '.md')}`

  if (index > -1) {
    throw new Error(
      `${fileName} already exists in [${path.basename(tocFile)}]. Aborting`
    )
  }

  return Promise.all(
    [tocFile, ...own.map((file) => state.src.root(file))].map((file) =>
      fs.appendFile(file, content)
    )
  ).then(() => ({ fileName }))
}

// `bber generate`: a new Markdown page, listed in the navigation. Not a build
// step, so it reads the project through State. A plain function: it was a
// method of an instance created when the module was imported
const generate = (metadata: PageMetadata) => {
  // TODO: ensure markdown dir
  const markdownDir = state.src.markdown()
  return fs
    .mkdirp(markdownDir)
    .then(() => createFile({ markdownDir, metadata }))
    .then((resp) => writePageMeta(resp))
    .then(({ fileName }) => log.notice(`Generated new page [${fileName}]`))
    .catch((err) => {
      throw log.error(err)
    })
}

export default generate
