// The dispatcher renders with the table the target names (TASK-164). pdf,
// sample and xml name epub's; there is no fallback for an unlisted target.

import { targets } from '../../../b-ber-lib/src/Target'
import figure from '../../src/figures'
import epub from '../../src/figures/epub'
import mobi from '../../src/figures/mobi'

// An image's template reads nothing from the build's context
const images = (file) => file
const ctx = { target: targets.epub, images }

// A landscape image: epub links it to its chapter, mobi does not
const image = {
  id: 'f1',
  ref: 'one',
  source: 'a.jpg',
  alt: 'An image',
  caption: 'A caption',
  classes: '',
  mime: 'image/jpeg',
  width: 400,
  height: 300,
}

describe('figure', () => {
  test("renders with the target's own table", () => {
    expect(figure(image, { target: targets.mobi, images })).toBe(
      mobi.landscape(image, ctx)
    )
    expect(figure(image, { target: targets.mobi, images })).not.toBe(
      epub.landscape(image, ctx)
    )
  })

  test.each(['pdf', 'sample', 'xml'])(
    "%s renders with epub's table",
    (name) => {
      expect(figure(image, { target: targets[name], images })).toBe(
        epub.landscape(image, ctx)
      )
    }
  )
})
