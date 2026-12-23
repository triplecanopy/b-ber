// A build of several formats at once (TASK-166): a failing format stops none
// of the others, every result is reported, the exit status is 1 when any
// failed, and a failed format leaves its previous output where it was. Each
// format builds in its own staging directory under `<dist>/.work/` and is
// moved into place only when it succeeds.
//
// pdf is the format made to fail: without Calibre it fails at its last step,
// after writing everything but the PDF. golden.spec.ts checks that the
// formats that succeed come out as they do alone.

import fs from 'node:fs'
import path from 'node:path'
import { expect, FIXTURE_SLUG, isInPath, runBber, test } from './helpers'

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

test.describe('bber build of several formats at once', () => {
  test.beforeEach(() => {
    test.skip(isInPath('ebook-convert'), 'Calibre is installed: pdf builds')
  })

  test('a failing format stops none of the others, and keeps its last good output', ({
    fixtureCopy,
  }) => {
    // What an earlier build left: pdf's, which the failed build must keep,
    // and web's, which the new build replaces
    const pdfDir = path.join(fixtureCopy, '_builds-pdf')
    const pdfFile = path.join(fixtureCopy, `${FIXTURE_SLUG}.pdf`)
    write(path.join(pdfDir, 'earlier.txt'), 'the last good pdf build')
    write(pdfFile, 'the last good pdf')
    write(path.join(fixtureCopy, '_builds-web', 'earlier.txt'), 'old web')

    const result = runBber(
      ['build', 'pdf', 'web', 'sample', '--no-color'],
      fixtureCopy
    )
    const output = result.stdout + result.stderr

    expect(result.status, output).toBe(1)
    // Every result is reported
    expect(output).toMatch(/✗ pdf +failed at pdf/)
    expect(output).toMatch(/✓ web /)
    expect(output).toMatch(/✓ sample /)
    expect(output).toContain('1 of 3 formats failed (pdf)')

    // The formats after the failing one were built, and replaced their
    // earlier output
    const web = path.join(fixtureCopy, '_builds-web')
    expect(fs.existsSync(path.join(web, 'index.html'))).toBe(true)
    expect(fs.existsSync(path.join(web, 'earlier.txt'))).toBe(false)
    expect(
      fs.existsSync(
        path.join(fixtureCopy, '_builds-sample', 'OPS', 'content.opf')
      )
    ).toBe(true)

    // pdf's earlier output is as it was
    expect(fs.readdirSync(pdfDir)).toEqual(['earlier.txt'])
    expect(fs.readFileSync(pdfFile, 'utf8')).toBe('the last good pdf')

    // What the failed build made is kept, for a look, and named in the log
    const work = path.join(fixtureCopy, '_builds', '.work')
    const [kept, ...others] = fs.readdirSync(work)
    expect(others).toEqual([])
    expect(kept).toMatch(/^pdf-\w+$/)
    expect(
      fs.existsSync(path.join(work, kept, '_builds-pdf', 'OPS', 'content.opf'))
    ).toBe(true)
    expect(output).toContain(`_builds/.work/${kept}`)
  })

  test('the next good build of the format replaces what a failed one kept', ({
    fixtureCopy,
  }) => {
    runBber(['build', 'pdf'], fixtureCopy)
    const work = path.join(fixtureCopy, '_builds', '.work')
    expect(fs.readdirSync(work)).toHaveLength(1)

    // `--no-compile` stops before Calibre, so pdf builds
    const result = runBber(['build', 'pdf', '--no-compile'], fixtureCopy)

    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(fs.existsSync(path.join(fixtureCopy, '_builds'))).toBe(false)
    expect(
      fs.existsSync(path.join(fixtureCopy, '_builds-pdf', 'OPS', 'content.opf'))
    ).toBe(true)
  })

  test('a format named twice builds once', ({ fixtureCopy }) => {
    const result = runBber(['build', 'web', 'web', '--no-color'], fixtureCopy)
    const output = result.stdout + result.stderr

    expect(result.status, output).toBe(0)
    // One format: the single-format result line
    expect(output).toMatch(/✓ Built web in /)
  })
})
