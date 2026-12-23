/**
 * @jest-environment node
 */

// Targets rendered at once render what each renders alone (TASK-166),
// modelled on TASK-160's spike. The kitchen-sink fixture's Markdown is
// rendered for every target, first one target at a time, each in a context
// of its own, then all seven at once in one process, and each target's
// output is compared with its serial one: every XHTML page, and the figures,
// footnotes, guide items and remote assets the render returns.
//
// The fixture numbers its footnotes across the book (`footnotes: numbering:
// book`), with notes in three documents, so a footnote counter one target
// shared with another would show: chapter three's notes would be numbered
// past 5. The negative control proves the comparison can see that. It
// injects one counter shared by every render, reset whenever a render starts,
// which is how b-ber-parser-footnotes' module-level `Counter` behaved before
// TASK-177: right one target at a time, wrong at once.

import path from 'node:path'
import { createBuildContext, loadProject } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import MarkdownRenderer, {
  createFootnoteNumbering,
} from '@canopycanopycanopy/b-ber-markdown'
import fs from 'fs-extra'
import render from '../src/render'
import { targetNames } from '../src/targets'
import { returnReportedErrors } from './helpers/log'

jest.mock('@canopycanopycanopy/b-ber-logger')

// The renderer as it is, but for the footnote numbering, which the negative
// control replaces
jest.mock('@canopycanopycanopy/b-ber-markdown', () => {
  const actual = jest.requireActual('@canopycanopycanopy/b-ber-markdown')
  return {
    ...actual,
    __esModule: true,
    default: actual.default,
    createFootnoteNumbering: jest.fn(actual.createFootnoteNumbering),
  }
})

const FIXTURE = path.resolve(
  __dirname,
  '../../b-ber-testing/fixtures/kitchen-sink'
)

// Footnote ids carry 8 random bytes each (parsers/footnotes/counter.ts)
const normalize = (text) =>
  text.replace(/\b(fn|fnref)-([\w-]+?)-[0-9a-f]{16}\b/g, '$1-$2-{id}')

const cwd = process.cwd()
let root
let project

beforeAll(async () => {
  root = await fs.realpath(
    await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'b-ber-at-once-'))
  )
  await fs.copy(FIXTURE, root, {
    // Only the source: not an earlier build's output
    filter: (file) =>
      !/_builds|\.epub$|\.xml$/.test(path.relative(FIXTURE, file)),
  })
  process.chdir(root)
})

afterAll(async () => {
  process.chdir(cwd)
  await fs.remove(root)
})

beforeEach(() => {
  returnReportedErrors(log)
  project = loadProject(root)
})

const removeBuilds = () =>
  Promise.all(
    targetNames.map((target) => fs.remove(path.join(root, `_builds-${target}`)))
  )

afterEach(async () => {
  jest.clearAllMocks()
  await removeBuilds()
})

// Renders `target` in a context of its own, and returns what it wrote and
// what it collected, normalized
const renderTarget = async (target) => {
  const ctx = createBuildContext(project, target)
  const collected = await render(ctx, { spine: ctx.settings.spine })
  const text = path.join(ctx.settings.dist, 'OPS', 'text')
  const names = (await fs.readdir(text)).sort()
  const texts = await Promise.all(
    names.map((name) => fs.readFile(path.join(text, name), 'utf8'))
  )
  const pages = Object.fromEntries(
    names.map((name, i) => [name, normalize(texts[i])])
  )
  return { pages, collected: normalize(JSON.stringify(collected, null, 1)) }
}

// One target after another, each finished before the next starts
const serially = async () => {
  const outputs = {}
  await targetNames.reduce(
    (previous, target) =>
      previous.then(async () => {
        outputs[target] = await renderTarget(target)
      }),
    Promise.resolve()
  )
  await removeBuilds()
  return outputs
}

// Every target at once. Which target's document renders next is recorded,
// to show that the renders really interleave
const atOnce = async () => {
  const order = []
  const renderDocument = MarkdownRenderer.renderDocument.bind(MarkdownRenderer)
  const spy = jest
    .spyOn(MarkdownRenderer, 'renderDocument')
    .mockImplementation((document, source) => {
      order.push(document.target.name)
      return renderDocument(document, source)
    })
  const results = await Promise.all(targetNames.map(renderTarget))
  spy.mockRestore()

  const switches = order.filter((name, i) => i && name !== order[i - 1])
  return {
    outputs: Object.fromEntries(targetNames.map((t, i) => [t, results[i]])),
    switches: switches.length,
  }
}

// The notes' numbers as each page shows them: `name: 1, 2`
const noteNumbers = ({ pages }) =>
  Object.entries(pages)
    .map(([name, xhtml]) => [
      name,
      [...xhtml.matchAll(/id="fnref-[^"]+">(\d+)</g)].map(([, n]) => n),
    ])
    .filter(([, numbers]) => numbers.length)
    .map(([name, numbers]) => `${name}: ${numbers.join(', ')}`)

// The pages and collections in which `a` and `b` differ, per target
const differences = (a, b) =>
  targetNames.flatMap((target) => [
    ...Object.keys({ ...a[target].pages, ...b[target].pages })
      .filter((name) => a[target].pages[name] !== b[target].pages[name])
      .map((name) => `${target}: ${name}`),
    ...(a[target].collected === b[target].collected
      ? []
      : [`${target}: what render returned`]),
  ])

const TIMEOUT = 60_000

describe('rendering every target at once', () => {
  test(
    'gives each target what it renders alone',
    async () => {
      const serial = await serially()
      const concurrent = await atOnce()

      // The renders interleaved, many times over: one target's document
      // rendered between two of another's
      expect(concurrent.switches).toBeGreaterThan(targetNames.length)
      expect(differences(serial, concurrent.outputs)).toEqual([])

      // The targets' outputs differ from each other, so matching means
      // something
      const distinct = new Set(
        targetNames.map((t) => JSON.stringify(serial[t].pages))
      )
      expect(distinct.size).toBeGreaterThan(1)

      // Numbered across the book, in every target
      for (const target of targetNames) {
        expect(noteNumbers(concurrent.outputs[target])).toEqual([
          'kitchen-sink-chapter-01.xhtml: 1',
          'kitchen-sink-chapter-02.xhtml: 2, 3',
          'kitchen-sink-chapter-03.xhtml: 4, 5',
        ])
      }
    },
    TIMEOUT
  )

  test(
    'negative control: a counter shared between targets is caught',
    async () => {
      const serial = await serially()

      // One counter for every render, reset when a render starts: the old
      // module-level counter
      const actual = jest.requireActual('@canopycanopycanopy/b-ber-markdown')
      const shared = actual.createFootnoteNumbering()
      createFootnoteNumbering.mockImplementation(() =>
        Object.assign(shared, actual.createFootnoteNumbering())
      )

      // One target at a time, it numbers as a counter per render does
      expect(differences(serial, await serially())).toEqual([])

      // At once, it does not, and the comparison says where
      const concurrent = await atOnce()
      const found = differences(serial, concurrent.outputs)
      expect(found).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/: kitchen-sink-chapter-0[23]\.xhtml$/),
        ])
      )
      expect(
        targetNames.some(
          (t) =>
            noteNumbers(concurrent.outputs[t]).join() !==
            noteNumbers(serial[t]).join()
        )
      ).toBe(true)
    },
    TIMEOUT
  )
})
