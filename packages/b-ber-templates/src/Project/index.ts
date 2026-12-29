import crypto from 'node:crypto'
import path from 'node:path'
import {
  type Config,
  configDefaults,
  mergeConfig,
  YamlAdaptor,
} from '@canopycanopycanopy/b-ber-lib'
import applicationJs from './application.js'
import gitignoreTxt from './gitignore'
import metadataYml from './metadata.yml'
import chapterMd from './project-name-chapter-01.md'
import colophonMd from './project-name-colophon.md'
import titlePageMd from './project-name-title-page.md'
import readmeMd from './README.md'
import tocYml from './toc.yml'

class Project {
  static directories(src: string): string[] {
    return [
      `${src}/_images`,
      `${src}/_javascripts`,
      `${src}/_stylesheets`,
      `${src}/_markdown`,
      `${src}/_fonts`,
      `${src}/_media`,
      `${src}/.tmp`,
    ]
  }

  static relativePath(src: string, ...rest: string[]): string {
    return path.join(path.basename(src), ...rest)
  }

  static absolutePath(src: string, ...rest: string[]): string {
    return path.resolve(path.dirname(src), path.basename(src), ...rest)
  }

  // The resolved config with `web.url` and `reader.url` left out. Written
  // into config.yml they would stop following `url` (TASK-182)
  static withoutTargetURLs(config: object): Record<string, unknown> {
    const result: Record<string, unknown> = { ...config }
    for (const target of ['web', 'reader']) {
      const section = result[target]
      if (section && typeof section === 'object') {
        const { url: _url, ...rest } = section as Record<string, unknown>
        result[target] = rest
      }
    }
    return result
  }

  // `config` is written over `base`, a resolved config: the defaults unless
  // given
  static configYAML(
    src: string,
    config: Record<string, unknown> = {},
    base: Config = configDefaults()
  ): { relativePath: string; absolutePath: string; content: string } {
    return {
      relativePath: Project.relativePath(src, '..', 'config.yml'),
      absolutePath: Project.absolutePath(src, '..', 'config.yml'),
      // Through JSON, which leaves out the keys with no value (deploy's
      // bucket), which YAML cannot write
      content: YamlAdaptor.dump(
        JSON.parse(
          JSON.stringify(mergeConfig(Project.withoutTargetURLs(base), config))
        )
      ),
    }
  }

  static tocYAML(src: string): {
    relativePath: string
    absolutePath: string
    content: string
  } {
    return {
      relativePath: Project.relativePath(src, 'toc.yml'),
      absolutePath: Project.absolutePath(src, 'toc.yml'),
      content: tocYml,
    }
  }

  static metadataYAML(src: string): {
    relativePath: string
    absolutePath: string
    content: string
  } {
    return {
      relativePath: Project.relativePath(src, 'metadata.yml'),
      absolutePath: Project.absolutePath(src, 'metadata.yml'),
      content: (metadataYml as string).replace(
        /%IDENTIFIER%/,
        crypto.randomBytes(20).toString('hex')
      ),
    }
  }

  static javascripts(
    src: string
  ): Array<{ relativePath: string; absolutePath: string; content: string }> {
    return [
      {
        relativePath: Project.relativePath(
          src,
          '_javascripts',
          'application.js'
        ),
        absolutePath: Project.absolutePath(
          src,
          '_javascripts',
          'application.js'
        ),
        content: applicationJs,
      },
    ]
  }

  static markdown(
    src: string
  ): Array<{ relativePath: string; absolutePath: string; content: string }> {
    return [
      {
        relativePath: Project.relativePath(
          src,
          '_markdown',
          'project-name-title-page.md'
        ),
        absolutePath: Project.absolutePath(
          src,
          '_markdown',
          'project-name-title-page.md'
        ),
        content: titlePageMd,
      },
      {
        relativePath: Project.relativePath(
          src,
          '_markdown',
          'project-name-chapter-01.md'
        ),
        absolutePath: Project.absolutePath(
          src,
          '_markdown',
          'project-name-chapter-01.md'
        ),
        content: chapterMd,
      },
      {
        relativePath: Project.relativePath(
          src,
          '_markdown',
          'project-name-colophon.md'
        ),
        absolutePath: Project.absolutePath(
          src,
          '_markdown',
          'project-name-colophon.md'
        ),
        content: colophonMd,
      },
    ]
  }

  static stylesheets(): never[] {
    return []
  }

  static readme(src: string): {
    relativePath: string
    absolutePath: string
    content: string
  } {
    return {
      relativePath: Project.relativePath(src, '..', 'README.md'),
      absolutePath: Project.absolutePath(src, '..', 'README.md'),
      content: (readmeMd as string).replace(
        /%PROJECT_NAME%/,
        path.basename(process.cwd())
      ),
    }
  }

  // `dist` is the new project's, which its config.yml sets
  static gitignore(
    src: string,
    dist = configDefaults().dist
  ): {
    relativePath: string
    absolutePath: string
    content: string
  } {
    return {
      relativePath: Project.relativePath(src, '..', '.gitignore'),
      absolutePath: Project.absolutePath(src, '..', '.gitignore'),
      content: gitignoreTxt(dist),
    }
  }
}

export default Project
