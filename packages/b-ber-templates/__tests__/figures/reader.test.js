import fs from 'fs-extra'
import { targets } from '../../../b-ber-lib/src/Target'
import reader from '../../src/figures/reader'

// What the templates read from the build: epub, which these have always
// rendered with. They rendered with no build before, which acted as epub
const ctx = { target: targets.epub, images: (file) => file }

afterAll(() => fs.remove('_project'))

describe('templates.reader', () => {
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

    expect(reader.portrait(data, ctx)).toMatchSnapshot()
    expect(reader.landscape(data, ctx)).toMatchSnapshot()
    expect(reader['portrait-high'](data, ctx)).toMatchSnapshot()
    expect(reader.square(data, ctx)).toMatchSnapshot()
    expect(reader.audio(data, ctx)).toMatchSnapshot()
    expect(reader.video(data, ctx)).toMatchSnapshot()
    expect(reader.iframe(data, ctx)).toMatchSnapshot()
    expect(reader.vimeo(data, ctx)).toMatchSnapshot()

    expect(reader.portrait(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(reader.landscape(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(reader['portrait-high'](dataFiguresPage, ctx)).toMatchSnapshot()
    expect(reader.square(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(reader.audio(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(reader.video(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(reader.iframe(dataFiguresPage, ctx)).toMatchSnapshot()

    expect(reader.portrait(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(reader.landscape(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(reader['portrait-high'](dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(reader.square(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(reader.audio(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(reader.video(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(reader.iframe(dataPagebreakBefore, ctx)).toMatchSnapshot()
  })
})
