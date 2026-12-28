import fs from 'node:fs'
import path from 'node:path'
import { load } from 'js-yaml'
import {
  EPUB_FILENAME,
  expect,
  outputDir,
  runBber,
  test,
  unzip,
} from './helpers'

// toc.yml entry → OPF spine idref, e.g. "kitchen-sink-ch-01" → "_kitchen-sink-ch-01_xhtml"
function tocEntryToIdref(entry: string): string {
  return `_${entry}_xhtml`
}

function parseTocNames(tocPath: string): string[] {
  const raw = load(fs.readFileSync(tocPath, 'utf8')) as Array<
    string | Record<string, unknown>
  >
  return raw.map((entry) =>
    typeof entry === 'string' ? entry : Object.keys(entry)[0]
  )
}

function parseSpineIdrefs(opfPath: string): string[] {
  const content = fs.readFileSync(opfPath, 'utf8')
  const spineMatch = content.match(/<spine[^>]*>(.*?)<\/spine>/s)
  if (!spineMatch) return []
  return [...spineMatch[1].matchAll(/idref="([^"]+)"/g)].map((m) => m[1])
}

// The epub's contents. Its tree is kept only with `--no-compile` (TASK-169)
const extracted = (root: string) =>
  unzip(path.join(outputDir(root, 'epub'), EPUB_FILENAME))

test.describe('bber build epub', () => {
  test('creates epub zip archive', ({ fixtureCopy }) => {
    runBber(['build', 'epub'], fixtureCopy)

    const epubPath = path.join(outputDir(fixtureCopy, 'epub'), EPUB_FILENAME)
    expect(fs.existsSync(epubPath), `${EPUB_FILENAME} not found`).toBe(true)

    // Verify ZIP magic bytes (PK\x03\x04)
    const header = Buffer.allocUnsafe(4)
    const fd = fs.openSync(epubPath, 'r')
    fs.readSync(fd, header, 0, 4, 0)
    fs.closeSync(fd)
    expect(header[0]).toBe(0x50) // P
    expect(header[1]).toBe(0x4b) // K
  })

  // TASK-169: the target owns `<dist>/epub/`, and the tree the epub is made
  // from is not output
  test('writes the epub alone into its output directory', ({ fixtureCopy }) => {
    runBber(['build', 'epub'], fixtureCopy)

    expect(fs.readdirSync(outputDir(fixtureCopy, 'epub'))).toEqual([
      EPUB_FILENAME,
    ])
    expect(fs.readdirSync(fixtureCopy)).not.toContain(EPUB_FILENAME)
  })

  test('writes the tree instead with --no-compile', ({ fixtureCopy }) => {
    const result = runBber(['build', 'epub', '--no-compile'], fixtureCopy)
    expect(result.status, result.stderr).toBe(0)

    expect(fs.readdirSync(outputDir(fixtureCopy, 'epub')).sort()).toEqual([
      'META-INF',
      'OPS',
      'mimetype',
    ])
  })

  test('extracted content has required EPUB structure', ({ fixtureCopy }) => {
    runBber(['build', 'epub'], fixtureCopy)

    const builtDir = extracted(fixtureCopy)
    expect(
      fs.existsSync(path.join(builtDir, 'META-INF', 'container.xml'))
    ).toBe(true)
    expect(fs.existsSync(path.join(builtDir, 'OPS', 'content.opf'))).toBe(true)
  })

  test('OPS contains an XHTML file for each epub.yml spine entry', ({
    fixtureCopy,
  }) => {
    runBber(['build', 'epub'], fixtureCopy)

    const tocPath = path.join(fixtureCopy, '_project', 'epub.yml')
    const names = parseTocNames(tocPath)
    const opsDir = path.join(extracted(fixtureCopy), 'OPS')
    const textDir = path.join(opsDir, 'text')

    for (const name of names) {
      // The toc entry generates OPS/toc.xhtml; all others go under OPS/text/
      const xhtmlPath =
        name === 'toc'
          ? path.join(opsDir, 'toc.xhtml')
          : path.join(textDir, `${name}.xhtml`)
      expect(
        fs.existsSync(xhtmlPath),
        `missing XHTML for spine entry "${name}"`
      ).toBe(true)
    }
  })

  test('OPF spine order matches epub.yml', ({ fixtureCopy }) => {
    runBber(['build', 'epub'], fixtureCopy)

    const tocPath = path.join(fixtureCopy, '_project', 'epub.yml')
    const opfPath = path.join(extracted(fixtureCopy), 'OPS', 'content.opf')

    const tocNames = parseTocNames(tocPath)
    const spineIdrefs = parseSpineIdrefs(opfPath)

    // Verify each toc entry appears in the spine in the same relative order
    let lastIndex = -1
    for (const name of tocNames) {
      const idref = tocEntryToIdref(name)
      const idx = spineIdrefs.indexOf(idref)
      expect(idx, `"${name}" not found in OPF spine`).toBeGreaterThan(-1)
      expect(
        idx,
        `"${name}" appears out of order in OPF spine`
      ).toBeGreaterThan(lastIndex)
      lastIndex = idx
    }
  })

  // EPUBCheck compliance is tracked in TASK-056. The current build produces
  // validation errors from the iframe figure template (deprecated HTML
  // attributes, remote src). This test is expected to fail until TASK-056 is
  // resolved.
  test('exits with code 0', ({ fixtureCopy }) => {
    test.fail(true, 'EPUBCheck errors from iframe template (see TASK-056)')
    const result = runBber(['build', 'epub'], fixtureCopy)
    expect(result.status).toBe(0)
  })
})
