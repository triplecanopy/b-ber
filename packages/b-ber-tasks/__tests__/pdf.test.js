import { exec } from 'node:child_process'
import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import exists from 'command-exists'
import fs from 'fs-extra'
import pdf from '../src/pdf'
import { returnReportedErrors } from './helpers/log'
import { createProject } from './helpers/project'

jest.mock('@canopycanopycanopy/b-ber-logger')

// The process boundary: calibre's ebook-convert, and the check that it is
// installed. Everything up to the command line is real.
jest.mock('node:child_process', () => ({ exec: jest.fn() }))
jest.mock('command-exists', () => jest.fn())

let project
const { argv } = process

beforeEach(() => {
  returnReportedErrors(log)
  exists.mockImplementation((_cmd, cb) => cb(null, true))
  exec.mockImplementation((_cmd, _opts, cb) => cb(null, '', ''))
})

afterEach(async () => {
  process.argv = argv
  jest.resetAllMocks()
  if (project) await project.cleanup()
  project = undefined
})

const METADATA = [{ term: 'identifier', value: 'book-id' }]
const command = () => exec.mock.calls[0][0]
const ops = (...args) => path.join(project.dist, 'OPS', ...args)

// A pdf build as far as this task, with `pdf.calibre` from config.yml
const setup = async (calibre) => {
  project = await createProject({
    build: 'pdf',
    metadata: METADATA,
    config: calibre ? { pdf: { calibre } } : {},
  })
  await fs.outputFile(ops('content.opf'), '')
  await fs.outputFile(ops('toc.xhtml'), '')
}

// The flags after the input and output paths
const flags = () => command().split('.pdf" ')[1]

describe('task: pdf', () => {
  test("converts content.opf to <identifier>.pdf in the build's package directory", async () => {
    await setup()

    await pdf(project.ctx)

    const book = path.resolve(project.ctx.settings.packages, 'book-id.pdf')
    expect(command()).toBe(`ebook-convert "${ops('content.opf')}" "${book}" `)
  })

  // ebook-convert has no option to leave the TOC page out
  test('removes toc.xhtml from the build first', async () => {
    await setup()

    await pdf(project.ctx)

    expect(fs.existsSync(ops('toc.xhtml'))).toBe(false)
    expect(fs.existsSync(ops('content.opf'))).toBe(true)
  })

  test('passes pdf.calibre as ebook-convert flags', async () => {
    await setup({
      pdfPageNumbers: true,
      paperSize: 'a5',
      pdfPageMarginTop: 36,
      notAnOption: 'x',
    })

    await pdf(project.ctx)

    // Switches by name, settings with their value, unknown keys dropped
    expect(flags()).toBe(
      "--pdf-page-numbers --paper-size='a5' --pdf-page-margin-top='36'"
    )
  })

  test('converts nothing with --no-compile, but still removes toc.xhtml', async () => {
    await setup()
    process.argv = [...argv, '--no-compile']

    await expect(pdf(project.ctx)).resolves.toBeUndefined()
    expect(exec).not.toHaveBeenCalled()
    expect(fs.existsSync(ops('toc.xhtml'))).toBe(false)
  })

  test('rejects, through log.error, when the conversion fails', async () => {
    await setup()
    const err = new Error('Command failed')
    exec.mockImplementation((_cmd, _opts, cb) => cb(err, '', ''))

    await expect(pdf(project.ctx)).rejects.toBe(err)
    expect(log.error).toHaveBeenCalledWith(err)
  })

  // #801: a switch was passed whatever its value, so `false` turned it on
  test('leaves a switch off when pdf.calibre sets it false (#801)', async () => {
    await setup({ pdfPageNumbers: false, pdfAddToc: true })

    await pdf(project.ctx)

    expect(flags()).toBe('--pdf-add-toc')
  })

  // #801: `embed_all_fonts` and `insert_metadata` were listed with a
  // trailing space, so they never matched and were dropped
  test('passes embedAllFonts and insertMetadata (#801)', async () => {
    await setup({ embedAllFonts: true, insertMetadata: true })

    await pdf(project.ctx)

    expect(flags()).toBe('--embed-all-fonts --insert-metadata')
  })

  // #801: setting values were not quoted for the shell, so one with a space
  // (a TOC title, a header template) split into several arguments
  test('quotes option values for the shell (#801)', async () => {
    await setup({ tocTitle: "The Book's Contents", marginTop: 72 })

    await pdf(project.ctx)

    expect(flags()).toBe(
      "--toc-title='The Book'\\''s Contents' --margin-top='72'"
    )
  })

  // lodash's kebabCase, which named the flags before TASK-180, splits at a
  // digit too, so these were `--sr-1-search` and `--level-1-toc`
  test('keeps a digit in the option name with the word before it', async () => {
    await setup({ sr1Search: 'a', sr1Replace: 'b', level1Toc: '//h:h1' })

    await pdf(project.ctx)

    expect(flags()).toBe(
      "--sr1-search='a' --sr1-replace='b' --level1-toc='//h:h1'"
    )
  })
})
