import Ncx from '../src/Ncx'

const metadata = {
  json: () => [
    { term: 'identifier', value: 'urn:uuid:test-identifier' },
    { term: 'title', value: 'Test Book Title' },
    { term: 'creator', value: 'Test Author' },
  ],
}

const spine = { frontMatter: { get: () => null } }

describe('templates.Ncx', () => {
  test('head() renders dtb meta elements with identifier', () => {
    expect(Ncx.head(metadata)).toMatchSnapshot()
  })

  test('title() renders docTitle from metadata', () => {
    expect(Ncx.title(metadata)).toMatchSnapshot()
  })

  test('author() renders docAuthor from metadata', () => {
    expect(Ncx.author(metadata)).toMatchSnapshot()
  })

  test('document() returns a Vinyl file with full NCX structure', () => {
    const doc = Ncx.document(metadata)
    expect(doc.contents.toString()).toMatchSnapshot()
    expect(doc.path).toBe('ncx.document.tmpl')
  })

  test('navPoint() renders navLabel and content src', () => {
    const data = {
      relativePath: 'text/chapter-01',
      title: 'Chapter One',
      nodes: [],
    }
    expect(Ncx.navPoint(data, spine)).toMatchSnapshot()
  })

  test('navPoints() renders a flat list', () => {
    /* eslint-disable camelcase */
    const data = [
      {
        relativePath: 'text/ch-01',
        title: 'Chapter 1',
        in_toc: true,
        nodes: [],
      },
      {
        relativePath: 'text/ch-02',
        title: 'Chapter 2',
        in_toc: true,
        nodes: [],
      },
    ]
    /* eslint-enable camelcase */
    expect(Ncx.navPoints(data, spine)).toMatchSnapshot()
  })

  test('navPoints() skips entries where in_toc is false', () => {
    /* eslint-disable camelcase */
    const data = [
      { relativePath: 'text/ch-01', title: 'Visible', in_toc: true, nodes: [] },
      { relativePath: 'text/ch-02', title: 'Hidden', in_toc: false, nodes: [] },
    ]
    /* eslint-enable camelcase */
    const result = Ncx.navPoints(data, spine)
    expect(result).toContain('Visible')
    expect(result).not.toContain('Hidden')
  })

  test('navPoints() renders nested nodes recursively', () => {
    /* eslint-disable camelcase */
    const data = [
      {
        relativePath: 'text/ch-01',
        title: 'Chapter 1',
        in_toc: true,
        nodes: [
          {
            relativePath: 'text/ch-01-section-01',
            title: 'Section 1.1',
            in_toc: true,
            nodes: [],
          },
        ],
      },
    ]
    /* eslint-enable camelcase */
    const result = Ncx.navPoints(data, spine)
    expect(result).toMatchSnapshot()
  })

  test('navPoints() returns empty string for empty input', () => {
    expect(Ncx.navPoints([], spine)).toBe('')
  })

  test('navPoints() returns empty string for null input', () => {
    expect(Ncx.navPoints(null, spine)).toBe('')
  })
})
