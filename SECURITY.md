# Security policy

## Reporting a vulnerability

**Report vulnerabilities privately, through GitHub:** open the repository's
[Security tab](https://github.com/triplecanopy/b-ber/security) and click
**Report a vulnerability**, or go straight to
<https://github.com/triplecanopy/b-ber/security/advisories/new>.

Only the maintainers can see the report. Please do not open a public issue,
pull request or discussion for a vulnerability.

Include in the report itself:

- the package and version affected (e.g. `@canopycanopycanopy/b-ber-reader-react@4.0.3`);
- what an attacker controls, and what they gain;
- steps to reproduce: a minimal project, a URL or a command;
- any fix or mitigation you have in mind.

**We act only on reports filed this way.** A link to a third-party dashboard,
scanner report or service that asks us to sign in to see the details will not
be followed. Put the details in the advisory.

We will acknowledge the report in the advisory, keep you updated there, and
credit you in the published advisory unless you would rather not be named.

## Supported versions

Fixes go into the latest release of the `4.x` line, which every
`@canopycanopycanopy/b-ber-*` package shares. Earlier versions are not
patched: upgrade to the latest release to get a fix.

## What counts as a vulnerability

b-ber builds publications from a project directory, and **a project is
trusted code**. A build `require`s the theme the project names, from its
`themes/` directory or `node_modules`, and bundles the scripts in its
`_javascripts/` directory. Building a project means running it, the same as
running `npm install` or a Makefile from it.

So the following are **not** vulnerabilities on their own:

- a path in Markdown, `config.yml`, `metadata.yml` or another project file
  that reaches outside the project directory (e.g. an image `source` of
  `../../etc/passwd`);
- a value in `config.yml` that reaches a shell command (e.g. `bber deploy`'s
  bucket);
- anything a theme, script or plugin the project chose to load can do.

These **are** in scope:

- **b-ber-reader-react**, which runs in readers' browsers: script injection
  through a reader URL or query string, or the reader loading content from
  somewhere other than the endpoints its host page configured;
- **`bber serve`**, the development server: serving files from outside the
  build directory;
- anything in a published package that harms a user without their own
  project, configuration or command being the cause, including a
  compromised or malicious dependency.

If you are unsure whether something is in scope, report it privately anyway.
