import fs from 'fs-extra'
import { targets } from '../../../b-ber-lib/src/Target'
import web from '../../src/figures/web'

// What the templates read from the build: epub, which these have always
// rendered with. They rendered with no build before, which acted as epub
const ctx = { target: targets.epub, images: (file) => file }

afterAll(() => fs.remove('_project'))

describe('templates.web', () => {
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

    expect(web.portrait(data, ctx)).toMatchSnapshot()
    expect(web.landscape(data, ctx)).toMatchSnapshot()
    expect(web['portrait-high'](data, ctx)).toMatchSnapshot()
    expect(web.square(data, ctx)).toMatchSnapshot()
    expect(web.audio(data, ctx)).toMatchSnapshot()
    expect(web.video(data, ctx)).toMatchSnapshot()
    expect(web.iframe(data, ctx)).toMatchSnapshot()
    expect(web.vimeo(data, ctx)).toMatchSnapshot()

    expect(web.portrait(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(web.landscape(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(web['portrait-high'](dataFiguresPage, ctx)).toMatchSnapshot()
    expect(web.square(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(web.audio(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(web.video(dataFiguresPage, ctx)).toMatchSnapshot()
    expect(web.iframe(dataFiguresPage, ctx)).toMatchSnapshot()

    expect(web.portrait(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(web.landscape(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(web['portrait-high'](dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(web.square(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(web.audio(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(web.video(dataPagebreakBefore, ctx)).toMatchSnapshot()
    expect(web.iframe(dataPagebreakBefore, ctx)).toMatchSnapshot()
  })
})
