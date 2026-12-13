// The parse entry (`/parse`) loads none of the render half (TASK-179): each
// render module is replaced by one that records that it was loaded

const mockLoaded = []
const mockRecord = (name) => {
  mockLoaded.push(name)
  return {}
}

jest.mock('../src/index', () => mockRecord('index'))
jest.mock('../src/directives/render', () => mockRecord('directives/render'))
jest.mock('../src/xhtml', () => mockRecord('xhtml'))
jest.mock('../src/grammars/image', () => mockRecord('grammars/image'))
jest.mock('../src/grammars/section', () => mockRecord('grammars/section'))
jest.mock('../src/grammars/gallery', () => mockRecord('grammars/gallery'))
jest.mock('../src/grammars/footnotes', () => mockRecord('grammars/footnotes'))
jest.mock('@canopycanopycanopy/b-ber-templates/figures', () =>
  mockRecord('b-ber-templates/figures')
)
jest.mock('highlight.js', () => mockRecord('highlight.js'))

const source = [
  '---',
  'title: A chapter',
  '---',
  '',
  '::: chapter:one',
  '',
  'Text with a note.[^1]',
  '',
  '::: figure:fig source:image.jpg',
  '',
  '::: gallery:g',
  '',
  ':: type:image source:a.jpg ::',
  '',
  '::: exit:g',
  '',
  '::: exit:one',
  '',
  '[^1]: The note.',
  '',
].join('\n')

describe('the parse entry', () => {
  test('parses a document without loading the render half', () => {
    const { parse } = require('../src/parse')
    const { diagnostics, tree } = parse(source, '_markdown/one.md')

    expect(diagnostics).toEqual([])
    expect(tree.children.length).toBeGreaterThan(0)
    expect(mockLoaded).toEqual([])
  })
})
