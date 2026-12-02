import File from 'vinyl'

class Xhtml {
  // `noindex` is config.yml's, for a page served on the web. A book's pages
  // get no robots meta, which means nothing in an EPUB (TASK-162, bug 8)
  static head(noindex?: boolean) {
    const prefix = noindex ? 'no' : ''
    const robots =
      noindex === undefined
        ? ''
        : `<meta name="robots" content="${prefix}index,${prefix}follow"/>
          `

    return new File({
      contents:
        Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>
        <html xmlns="http://www.w3.org/1999/xhtml"
          xmlns:epub="http://www.idpf.org/2007/ops"
          xmlns:ibooks="http://vocabulary.itunes.apple.com/rdf/ibooks/vocabulary-extensions-1.0"
          epub:prefix="ibooks: http://vocabulary.itunes.apple.com/rdf/ibooks/vocabulary-extensions-1.0">
        <head>
          <title></title>
          <meta http-equiv="default-style" content="text/html charset=utf-8"/>
          ${robots}{% body %}
        </head>
        <body>
      `),
    })
  }

  static body() {
    return new File({ contents: Buffer.from('{% body %}') })
  }

  static tail() {
    return new File({ contents: Buffer.from('{% body %}</body></html>') })
  }

  static cover({
    width,
    height,
    href,
  }: {
    // Pixel dimensions of the cover image
    width: number
    height: number
    href: string
  }) {
    return `
      <section class="cover" style="text-align: center; padding: 0; margin: 0;">
        <svg xmlns="http://www.w3.org/2000/svg" height="100%" preserveAspectRatio="xMidYMid meet" version="1.1" viewBox="0 0 ${width} ${height}" width="100%" xmlns:xlink="http://www.w3.org/1999/xlink">
          <image width="${width}" height="${height}" xlink:href="../${href}"/>
        </svg>
      </section>
    `
  }

  static stylesheet(inline = false) {
    return inline
      ? new File({ contents: Buffer.from('<style>{% body %}</style>') })
      : new File({
          contents: Buffer.from(
            '<link rel="stylesheet" type="text/css" href="{% body %}"/>'
          ),
        })
  }

  static javascript(inline = false) {
    return inline
      ? new File({
          contents: Buffer.from(
            '<script type="application/javascript">{% body %}</script>'
          ),
        })
      : new File({
          contents: Buffer.from(
            '<script type="application/javascript" src="{% body %}"></script>'
          ),
        })
  }

  static jsonLD() {
    return new File({
      contents: Buffer.from(
        '<script type="application/ld+json">{% body %}</script>'
      ),
    })
  }

  static loi() {
    return `
      <section epub:type="loi" class="chapter figures">
        <header>
          <h1>Figures</h1>
        </header>
      </section>
    `
  }
}

export default Xhtml
