import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import EbookConvert from '@canopycanopycanopy/b-ber-lib/EbookConvert'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { bookMetadata, dist, packageDir } from '../context'

// config.yml's `pdf.calibre`: ebook-convert's options, named in camelCase.
// Anything not listed here is ignored

const booleans = new Set([
  'pdfMarkLinks',
  'preserveCoverAspectRatio',
  'prettyPrint',
  'uncompressedPdf',
  'pdfPageNumbers',
  'pdfAddToc',
  'useProfileSize',
  'disableFontRescaling',
  'subsetEmbeddedFonts',
  'embedAllFonts',
  'linearizeTables',
  'expandCss',
  'smartenPunctuation',
  'unsmartenPunctuation',
  'insertBlankLine',
  'removeParagraphSpacing',
  'asciiize',
  'keepLigatures',
  'enableHeuristics',
  'disableMarkupChapterHeadings',
  'disableItalicizeCommonCases',
  'disableFixIndents',
  'disableUnwrapLines',
  'disableDeleteBlankParagraphs',
  'disableFormatSceneBreaks',
  'disableDehyphenate',
  'disableRenumberHeadings',
  'preferMetadataCover',
  'removeFirstImage',
  'insertMetadata',
  'disableRemoveFakeMargins',
  'noChaptersInToc',
  'useAutoToc',
  'duplicateLinksInToc',
])

const settings = new Set([
  'u',
  'unit',
  'm',
  'readMetadataFromOpf',
  'fromOpf',
  'customSize',
  'pdfStandardFont',
  'pdfPageMarginTop',
  'pdfPageMarginRight',
  'tocTitle',
  'pdfSerifFamily',
  'pdfMonoFontSize',
  'pdfPageMarginLeft',
  'pdfPageMarginBottom',
  'pdfFooterTemplate',
  'pdfDefaultFontSize',
  'pdfSansFamily',
  'pdfMonoFamily',
  'paperSize',
  'pdfHeaderTemplate',
  'baseFontSize',
  'fontSizeMapping',
  'embedFontFamily',
  'lineHeight',
  'minimumLineHeight',
  'extraCss',
  'filterCss',
  'transformCssRules',
  'marginTop',
  'marginLeft',
  'marginRight',
  'marginBottom',
  'changeJustification',
  'insertBlankLineSize',
  'removeParagraphSpacingIndentSize',
  'htmlUnwrapFactor',
  'replaceSceneBreaks',
  'sr1Search',
  'sr1Replace',
  'sr2Search',
  'sr2Replace',
  'sr3Search',
  'sr3Replace',
  'searchReplace',
  'chapter',
  'chapterMark',
  'pageBreaksBefore',
  'startReadingAt',
  'level1Toc',
  'level2Toc',
  'level3Toc',
  'tocThreshold',
  'maxTocLinks',
  'tocFilter',
  'title',
  'authors',
  'titleSort',
  'authorSort',
  'cover',
  'comments',
  'publisher',
  'series',
  'seriesIndex',
  'rating',
  'isbn',
  'tags',
  'bookProducer',
  'language',
  'pubdate',
  'timestamp',
])

// Single-quoted for the shell ebook-convert runs in, so that a value with a
// space or a shell character stays one argument (#801)
const quote = (val: string | boolean) =>
  `'${String(val).replace(/'/g, `'\\''`)}'`

// `paperSize` → `--paper-size`. Not lodash's kebabCase, which splits at
// digits too: `sr1Search` would be `--sr-1-search`, not Calibre's
// `--sr1-search`
const flagName = (key: string) =>
  `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`

const toArg = (key: string, val?: string | boolean) => {
  if (typeof val === 'undefined') return flagName(key)
  return `${flagName(key)}=${quote(val)}`
}

const getPDFFlags = (options: Record<string, string | number | boolean>) => {
  if (Object.keys(options).length < 1) return []

  const flags = Object.entries(options).reduce<string[]>((acc, [key, val]) => {
    // A switch is on when it is set to true. Any value used to turn it on,
    // `false` included (#801)
    if (booleans.has(key)) return val === true ? acc.concat(toArg(key)) : acc
    if (settings.has(key)) return acc.concat(toArg(key, String(val)))

    return acc
  }, [])

  return flags
}

const pdf = (ctx: BuildContext) => {
  const opsPath = dist(ctx).ops()
  const inputPath = path.join(opsPath, 'content.opf')

  const flags = getPDFFlags(ctx.config.pdf.calibre)

  // Remove TOC manually since there's no option in
  // ebook-convert to skip it.
  const tocPath = path.join(opsPath, 'toc.xhtml')

  return fs.remove(tocPath).then(() =>
    process.argv.includes('--no-compile')
      ? Promise.resolve()
      : EbookConvert.convert({
          inputPath,
          outputPath: packageDir(ctx),
          fileType: 'pdf',
          fileName: bookMetadata(ctx, 'identifier'),
          flags,
        }).catch((err) => {
          throw log.error(err)
        })
  )
}

export default pdf
