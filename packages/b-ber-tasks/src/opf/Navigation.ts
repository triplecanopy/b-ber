import { globSync } from 'node:fs'
import path from 'node:path'
import type {
  BuildContext,
  GuideItem,
  NavigationEntry,
  SpineItem,
  Spine as SpineModel,
} from '@canopycanopycanopy/b-ber-lib'
import {
  compareNavigation,
  renderedPages,
  Template,
  YamlAdaptor,
} from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import Ncx from '@canopycanopycanopy/b-ber-templates/Ncx'
import Guide from '@canopycanopycanopy/b-ber-templates/Opf/Guide'
import Spine from '@canopycanopycanopy/b-ber-templates/Opf/Spine'
import Toc from '@canopycanopycanopy/b-ber-templates/Toc'
import fs from 'fs-extra'
import find from 'lodash/find'
import remove from 'lodash/remove'
import File from 'vinyl'
import { dist, src } from '../context'
import { getFileObjects } from '../inject'

// What the navigation documents and the OPF's spine and guide are made from
export interface NavigationInputs {
  spine: SpineModel
  // The nested navigation, as the build read it, before any step added to it
  toc: SpineItem[]
  guide: GuideItem[]
  // The figure pages, which follow the figures titlepage in the spine
  loi: SpineItem[]
}

class Navigation {
  // Remove the `toc.xhtml` and `toc.ncx` from the output directory
  static createEmptyNavDocuments(ctx: BuildContext) {
    const navDocs = ['toc.ncx', 'toc.xhtml']

    log.info(`opf build navigation documents [${navDocs.join(', ')}]`)

    const promises = navDocs.map((doc) => fs.writeFile(dist(ctx).ops(doc), ''))
    return Promise.all(promises)
  }

  // Compare the navigation file with the pages. Markdown files it leaves out
  // are a warning: the spine puts them at the end, and `bber toc` adds them
  // to the file. The build used to append them itself, which TASK-170
  // stopped: a build never writes to the project. Entries that name no page
  // fail the build: only the author can say what they should be. The
  // comparison is b-ber-lib's `compareNavigation`, which `bber toc` uses too
  // (TASK-171)
  static async compareXhtmlWithYaml(ctx: BuildContext) {
    // The XHTML file names, at any depth, in the `localeCompare` order glob 7
    // gave them (TASK-197)
    const files = globSync('**/*.xhtml', { cwd: dist(ctx).ops() })
      .sort((a, b) => a.localeCompare(b, 'en'))
      .map((file) => path.basename(file, '.xhtml'))

    // The target's navigation file, which its spine was read from
    // (TASK-172). A missing `toc.yml` reads as empty, as the spine reads it
    const tocFile = src(ctx).root(ctx.config.navigation)
    const entries = fs.existsSync(tocFile)
      ? (YamlAdaptor.load(tocFile) as NavigationEntry[])
      : []
    // As the author knows it: relative to the project, unless it is outside
    const relative = path.relative(process.cwd(), tocFile)
    const tocName =
      relative.startsWith('..') || path.isAbsolute(relative)
        ? path.resolve(tocFile)
        : relative

    // What `bber toc` would add: the Markdown files only. The pages the
    // build writes (toc, cover, the figures titlepage, notes) reach the
    // spine without being listed, and the build used to append them to the
    // end of the file, where the next build's spine then put them
    const { missing } = compareNavigation(
      entries,
      renderedPages(src(ctx).root())
    )
    if (missing.length) {
      log.warn(
        `opf [${tocName}] does not list ${missing.length} Markdown ${missing.length === 1 ? 'file' : 'files'}, which this build puts at the end of the spine. Run \`bber toc\` to add ${missing.length === 1 ? 'it' : 'them'} to [${tocName}]:\n${missing.map((name) => `  - ${name}`).join('\n')}`
      )
    }

    // Strip out the `cover` entry where the target has no cover page (pdf),
    // since the project's config.yml handles it
    const { redundant: redundantEntries } = compareNavigation(entries, files)
    const redundant = ctx.target.features.coverPage
      ? redundantEntries
      : redundantEntries.filter((name) => name !== 'cover')

    // Notify the user of any entries that are listed in the YAML file but
    // not present on the system. The user has to resolve these conflicts
    // manually because deeply nested structures can't be reliably
    // processed.
    if (redundant.length) {
      let message =
        'Files declared in the TOC do not exist in the _markdown directory'
      message += `\nThe following entries must be removed manually from [${path.basename(
        tocFile
      )}]:`
      message += `\n${redundant.map((name) => `[${name}]`).join('\n')}`

      throw log.error(message)
    }
  }

  static async createTocStringsFromTemplate(
    ctx: BuildContext,
    { toc, spine }: Pick<NavigationInputs, 'toc' | 'spine'>
  ) {
    log.info('opf build [toc.xhtml]')

    const data = new File({
      contents: Buffer.from(Template.render(Toc.items(toc, spine), Toc.body())),
    })
    const file = [{ name: 'toc.xhtml', data }]
    const [{ contents }] = await getFileObjects(ctx, file)

    return contents
  }

  static createNcxStringsFromTemplate(
    ctx: BuildContext,
    { toc, spine }: Pick<NavigationInputs, 'toc' | 'spine'>
  ) {
    log.info('opf build [toc.ncx]')

    const ncxXML = Ncx.navPoints(toc, spine)

    return Template.render(ncxXML, Ncx.document(ctx.project.metadata))
  }

  static createGuideStringsFromTemplate(guide: GuideItem[]) {
    log.info('opf build [guide]')

    const guideXML = Guide.items(guide)

    return Template.render(guideXML, Guide.body())
  }

  static createSpineStringsFromTemplate(
    ctx: BuildContext,
    { spine, loi }: Pick<NavigationInputs, 'spine' | 'loi'>
  ) {
    log.info('opf build [spine]')

    // In place: the steps after opf read the spine in this order
    const { flattened } = spine

    // We add entries to the spine programatically, but then they're
    // also found on the system, so we dedupe them here
    // TODO: but also, this is super confusing ...
    const generatedFiles = remove(flattened, (file) => file.generated === true)

    generatedFiles.forEach((file) => {
      if (!find(flattened, { fileName: file.fileName })) {
        flattened.push(file)
      }
    })

    const spineXML = Spine.items(flattened, loi, ctx.target)

    return Template.render(spineXML, Spine.body())
  }

  static writeTocXhtmlFile(ctx: BuildContext, toc: string) {
    const filepath = dist(ctx).ops('toc.xhtml')

    log.info(`opf emit toc.xhtml [${filepath}]`)

    return fs.writeFile(filepath, toc)
  }

  static writeTocNcxFile(ctx: BuildContext, ncx: string) {
    const filepath = dist(ctx).ops('toc.ncx')

    log.info(`opf emit toc.ncx [${filepath}]`)

    return fs.writeFile(filepath, ncx)
  }

  static async writeFiles(
    ctx: BuildContext,
    [toc, ncx, guide, spine]: [string, string, string, string]
  ) {
    await Promise.all([
      Navigation.writeTocXhtmlFile(ctx, toc),
      Navigation.writeTocNcxFile(ctx, ncx),
    ])
    return { spine, guide }
  }

  static init(ctx: BuildContext, { spine, toc, guide, loi }: NavigationInputs) {
    return Navigation.createEmptyNavDocuments(ctx)
      .then(() => Navigation.compareXhtmlWithYaml(ctx))
      .then(() =>
        Promise.all([
          Navigation.createTocStringsFromTemplate(ctx, { toc, spine }),
          Navigation.createNcxStringsFromTemplate(ctx, { toc, spine }),
          Navigation.createGuideStringsFromTemplate(guide),
          Navigation.createSpineStringsFromTemplate(ctx, { spine, loi }),
        ])
      )
      .then((resp) =>
        Navigation.writeFiles(ctx, resp as [string, string, string, string])
      )
      .catch((err) => {
        throw log.error(err)
      })
  }
}

export default Navigation
