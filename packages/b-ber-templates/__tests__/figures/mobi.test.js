import fs from 'fs-extra'
import { targets } from '../../../b-ber-lib/src/Target'
import mobi from '../../src/figures/mobi'

// What the templates read from the build. The poster's dimensions are read
// from a real 10x10 image
const ctx = {
  target: targets.mobi,
  images: (file) =>
    require('node:path').join(__dirname, '../fixtures/images/square', file),
}

afterAll(() => fs.remove('_project'))

describe('templates.mobi', () => {
  test('creates the markup', () => {
    const data = {
      inline: true,
      classes: 'test',
      id: 1,
      ref: 1,
      alt: 'test',
      source: 'test.jpg',
      caption: 'test',
      attrString: 'autoplay="false"',
      sourceElements: '<source />',
      mediaType: 'audio-or-video',
      poster: 'test.jpg',
    }

    const dataFiguresPage = { ...data, inline: false }
    const dataPagebreakBefore = { ...data, classes: 'break-before' }

    expect(mobi.portrait(data, ctx)).toMatchSnapshot()
    expect(mobi.landscape(data, ctx)).toMatchSnapshot()
    expect(mobi['portrait-high'](data, ctx)).toMatchSnapshot()
    expect(mobi.square(data, ctx)).toMatchSnapshot()
    expect(mobi.audio(data, ctx)).toMatchSnapshot()
    expect(mobi.video(data, ctx)).toMatchSnapshot()
    expect(mobi.iframe(data, ctx)).toMatchSnapshot()
    expect(mobi.vimeo(data, ctx)).toMatchSnapshot()

    expect(mobi.portrait(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi.landscape(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi['portrait-high'](dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi.square(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi.audio(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi.video(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi.iframe(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(mobi.vimeo(dataFiguresPage, ctx)).toMatchSnapshot()

    expect(mobi.portrait(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi.landscape(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi['portrait-high'](dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi.square(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi.audio(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi.video(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi.iframe(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(mobi.vimeo(dataPagebreakBefore, ctx)).toMatchSnapshot()
  })
})
