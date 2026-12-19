// A build writes nothing to the project (TASK-170). Only `bber new` and the
// commands that exist to edit a project (`generate`, `cover`, `theme set`,
// `toc`) do. Builds used to generate a cover into `_images` and rewrite
// metadata.yml, append to toc.yml, copy the theme's fonts and images into
// `_fonts` and `_images`, and create the source directories, the themes
// directory, toc.yml and `_javascripts/application.js` wherever they were
// missing.
//
// Each build runs in a fresh copy of the kitchen-sink fixture, which is
// hashed before and after: every directory and every file's bytes. The only
// paths a build may add are its output, `_builds-<target>/`, and its packaged
// file in the project root (`<identifier>.epub`, `<uuid>.xml`, …), which
// TASK-169 moves under the output directory. mobi and pdf fail without
// Calibre, after they have written everything else, so the check covers them
// too: a failed build must not touch the project either.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { expect, runBber, test } from './helpers'

const TARGETS = ['epub', 'mobi', 'pdf', 'web', 'reader', 'sample', 'xml']

// Every directory (`dir/`) and file (`file  sha256`) under `root`, sorted
const snapshot = (root: string, prefix = ''): string[] =>
  fs
    .readdirSync(path.join(root, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) return [`${rel}/`, ...snapshot(root, rel)]
      const hash = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(root, rel)))
        .digest('hex')
      return [`${rel}  ${hash}`]
    })
    .sort()

// What a build of `target` writes: its output directory, and its packaged
// file in the project root. The fixture may hold an earlier build's, which
// the build replaces (globalSetup builds the reader in the fixture itself)
const isOutput = (target: string, line: string) =>
  line.startsWith(`_builds-${target}/`) ||
  /^[^/]+\.(epub|mobi|pdf|xml) {2}/.test(line)

// The project less what a build of `target` writes
const source = (root: string, target: string) =>
  snapshot(root).filter((line) => !isOutput(target, line))

// The fixture as committed. A checkout's fixture directory can hold what
// earlier builds left there, which .gitignore hides: their output, and the
// themes directory and `_project/_javascripts/` that builds created before
// TASK-170. Copied along, they would hide a build creating them again
const asCommitted = (dir: string) => {
  for (const name of fs.readdirSync(dir)) {
    if (/^_builds-|\.(epub|mobi|pdf|xml)$/.test(name) || name === 'themes') {
      fs.rmSync(path.join(dir, name), { recursive: true, force: true })
    }
  }
  fs.rmSync(path.join(dir, '_project', '_javascripts'), {
    recursive: true,
    force: true,
  })
}

// The fixture with nothing a build used to fill in: no cover listed in
// metadata.yml (so the build generates one), no toc.yml (so the targets that
// read it build every Markdown file, which the build used to append to it),
// and none of `_fonts`, `_javascripts` or `_stylesheets` (which kitchen-sink
// never had)
const bare = (dir: string) => {
  const metadata = path.join(dir, '_project', 'metadata.yml')
  fs.writeFileSync(
    metadata,
    fs
      .readFileSync(metadata, 'utf8')
      .replace(/^- term: cover\n {2}value: .*\n/m, '')
  )
  fs.rmSync(path.join(dir, '_project', 'toc.yml'))
}

for (const variant of ['as it is', 'bare'] as const) {
  test.describe(`a build of the kitchen-sink fixture, ${variant}`, () => {
    for (const target of TARGETS) {
      test(`bber build ${target} leaves the project unchanged`, ({
        fixtureCopy,
      }) => {
        asCommitted(fixtureCopy)
        if (variant === 'bare') bare(fixtureCopy)
        const before = source(fixtureCopy, target)

        const result = runBber(['build', target], fixtureCopy)
        // It ran to the end, or failed only in packaging (EPUBCheck on
        // kitchen-sink's iframe figure, TASK-056; no Calibre for mobi and pdf)
        expect(
          fs.existsSync(path.join(fixtureCopy, `_builds-${target}`)),
          result.stdout + result.stderr
        ).toBe(true)

        expect(source(fixtureCopy, target)).toEqual(before)
      })
    }
  })
}

test('the bare fixture has no cover listed and no toc.yml', ({
  fixtureCopy,
}) => {
  bare(fixtureCopy)
  expect(
    fs.readFileSync(path.join(fixtureCopy, '_project', 'metadata.yml'), 'utf8')
  ).not.toContain('term: cover')
  expect(fs.existsSync(path.join(fixtureCopy, '_project', 'toc.yml'))).toBe(
    false
  )
})
