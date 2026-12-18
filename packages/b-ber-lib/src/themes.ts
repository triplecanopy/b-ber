/* eslint-disable global-require */

// What a theme package exports, whether built in or a user's theme loaded with
// `require`
export interface ThemeModule {
  name: string
  // Path of the theme's SCSS entry point
  entry: string
  // File names in the theme's `fonts` and `images` directories
  fonts: string[]
  images: string[]
  npmPackage?: unknown
}

let cache: Record<string, ThemeModule> | undefined

// A project's own themes, in `themes/` beside config.yml. config.yml's
// `themes_directory` named it until TASK-183
export const THEMES_DIRECTORY = 'themes'

// The themes that ship with b-ber, by name. Required on first use rather than
// when b-ber-lib is imported: each theme package lists its fonts and images
// directories as it loads
export function builtInThemes(): Record<string, ThemeModule> {
  cache ||= {
    'b-ber-theme-serif': require('@canopycanopycanopy/b-ber-theme-serif'),
    'b-ber-theme-sans': require('@canopycanopycanopy/b-ber-theme-sans'),
  }
  return cache
}
