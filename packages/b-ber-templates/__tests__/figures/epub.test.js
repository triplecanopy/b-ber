import fs from 'fs-extra'
import { targets } from '../../../b-ber-lib/src/Target'
import epub from '../../src/figures/epub'

// What the templates read from the build. The poster's dimensions are read
// from a real 100x150 image
const ctx = {
  target: targets.epub,
  images: (file) =>
    require('node:path').join(__dirname, '../fixtures/images/portrait', file),
}

afterAll(() => fs.remove('_project'))

describe('templates.epub', () => {
  test('creates the markup', () => {
    const data = {
      inline: true,
      classes: 'test',
      id: 1,
      ref: 1,
      alt: 'test',
      source: 'test',
      caption: 'test',
      attrString: 'autoplay="false"',
      sourceElements: '<source />',
      mediaType: 'audio-or-video',
      poster: 'test.jpg',
      title: 'test-title',
      width: 'test-width',
      height: 'test-height',
    }

    const dataFiguresPage = { ...data, inline: false }
    const dataPagebreakBefore = { ...data, classes: 'break-before' }

    expect(epub.portrait(data, ctx)).toMatchSnapshot()
    expect(epub.landscape(data, ctx)).toMatchSnapshot()
    expect(epub['portrait-high'](data, ctx)).toMatchSnapshot()
    expect(epub.square(data, ctx)).toMatchSnapshot()
    expect(epub.audio(data, ctx)).toMatchSnapshot()
    expect(epub.video(data, ctx)).toMatchSnapshot()
    expect(epub.iframe(data, ctx)).toMatchSnapshot()

    expect(epub.portrait(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(epub.landscape(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(epub['portrait-high'](dataFiguresPage, ctx)).toMatchSnapshot()
    expect(epub.square(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(epub.audio(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(epub.video(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(epub.iframe(dataFiguresPage, ctx)).toMatchSnapshot()

    expect(epub.portrait(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(epub.landscape(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(epub['portrait-high'](dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(epub.square(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(epub.audio(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(epub.video(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(epub.iframe(dataPagebreakBefore, ctx)).toMatchSnapshot()
  })

  test('vimeo() renders unsupported figure markup using poster image', () => {
    const data = {
      inline: true,
      classes: 'test',
      id: 1,
      ref: 1,
      alt: 'test',
      source: '123456',
      caption: 'test',
      attrString: '',
      attrQuery: '',
      sourceElements: '',
      mediaType: 'vimeo',
      poster: 'test.jpg',
      title: 'test-title',
      aspectRatioClassName: 'aspect-ratio-16-9',
    }
    expect(epub.vimeo(data, ctx)).toMatchSnapshot()
  })
})
