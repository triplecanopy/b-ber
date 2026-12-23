# AGENTS.md — b-ber-cli

## What This Is

`b-ber-cli` is the command-line entry point for the b-ber build framework. It
installs a `bber` binary that parses user commands via yargs and delegates all
substantive work to `@canopycanopycanopy/b-ber-tasks`. Each command is a thin
yargs handler: it validates and normalises CLI flags (including an optional
`--config` YAML/JSON override file), reads the project, and calls the
appropriate task from `b-ber-tasks`, in a build context.

## Key Files

| File                        | Purpose                                                           |
| --------------------------- | ----------------------------------------------------------------- |
| `src/index.ts`              | Binary entry point: `--version`, configures the logger, installs the exit handlers, then loads `app.ts` |
| `src/app.ts`                | Wires yargs commands and defines the custom help message          |
| `src/commands/index.ts`     | Re-exports all command modules                                    |
| `src/commands/build.ts`     | `bber build` — runs b-ber-tasks' `buildTargets`: the formats named, each once, built at once (`--concurrency=N` to limit), each in its own staged context. Creates nothing in the project (TASK-170, TASK-166) |
| `src/commands/new.ts`       | `bber new` — scaffolds a new project via `b-ber-tasks/init`       |
| `src/commands/generate.ts`  | `bber generate` — creates a chapter file                          |
| `src/commands/serve.ts`     | `bber serve` — starts a local preview server                      |
| `src/commands/check.ts`     | `bber check` — validates project Markdown                         |
| `src/commands/cover.ts`     | `bber cover` — generates a cover into the project's `_images` and lists it in metadata.yml, where none is listed (a build generates its own, and writes nothing to the project) |
| `src/commands/theme.ts`     | `bber theme` — sets or lists themes                               |
| `src/commands/deploy.ts`    | `bber deploy` — uploads builds to Amazon S3                       |
| `src/commands/opf.ts`       | `bber opf` — generates the OPF package document                   |
| `src/lib/arguments.ts`      | yargs checks that reject words no command, format or positional takes |
| `src/lib/context.ts`        | `inBuildContext`: runs one build task in a context, for `bber opf` and `bber cover` |
| `src/lib/config-options.ts` | The config flags (`withConfigFlags`, from b-ber-lib's schema), the `--config` file parser, and `configOverrides` |
| `src/lib/exit.ts`           | The one place a failure becomes exit status 1; the yargs `fail` handler |
| `src/lib/logger-options.ts` | Reads the logger's flags, and takes them out of what yargs parses |
| `__tests__/commands/`       | Jest unit tests for each command                                  |
| `__stubs__/`                | Minimal stub modules for Jest `moduleNameMapper`                  |

## Errors and exit status

The CLI decides when the process exits; nothing below it does.
`b-ber-logger`'s `log.error` reports an error and returns it, without throwing
or exiting. Every call site in the tasks, grammars and libraries stops itself
by throwing what it returns (`throw log.error(...)`), or rethrowing it from a
promise chain's catch. What they throw ends up in `src/lib/exit.ts`:

- **`exitOnFailure(handler)`** wraps every command's handler. A rejection or
  throw from the handler exits 1. A handler must therefore **return or await
  its whole chain**: work that is started and not returned fails outside the
  wrapper.
- **`exitOnUncaughtFailure()`**, installed by `index.ts`, exits 1 on an
  uncaught exception or unhandled rejection, which is where a failure in a
  callback the chain does not see (a stream, a timer) ends up.
- **`fail`** is every command's yargs fail handler. A usage error shows the
  command's help and the error, and exits 1.
- All three go through **`exitWithFailure(err)`**: it reports `err` through
  `log.error`, which prints nothing for an error the logger has already
  reported, has the reporter end its output (`log.printFailure(1)`: the
  `✗ Build failed …` line during a build, `error exited with code 1`
  otherwise), and calls `process.exit(1)` at once, so that nothing queued behind the failure keeps
  running.
- **`exitCodeOnFailure()`**, also installed by `index.ts`, listens for the
  logger's `failure` event and sets `process.exitCode = 1`. It is a backstop
  for a call site that reports an error and fails to stop: the run then goes
  on, but still ends non-zero. It deliberately does **not** call
  `process.exit`. If it did, the sites would stop only when the CLI is
  listening, and a site that forgot its `throw` would look correct here and
  carry on anywhere else. Do not rely on it to stop anything.

`bber` with no command prints the usage text and exits 0, as does
`bber --help`, which is the same thing because help is off at the top level.

## Unknown words

yargs 13 ignores a word on the command line that nothing takes. `.strict()`
would report it, but would also reject the config overrides, which are not
declared to yargs; and yargs 13 has no strict mode
for words alone (`strictCommands` arrived in 15.2, and would also reject
`bber build epub web`, calling `web` an unknown command). So each level
registers a `.check`
from `src/lib/arguments.ts` (issue 741, TASK-159):

- **`app.ts`: `knownCommand`**, not global, so it runs only when no command
  matched: `bber frobnicate` shows the usage text, `Unknown command:
  frobnicate`, and exits 1.
- **Every command but build: `noExtraArguments`.** Checks run after yargs has
  moved the words the command's positionals took out of `argv._`, so anything
  after the command's name is left over: `bber new My Project` is `Unknown
  argument: Project`.
- **`build`: `knownFormats`**, global, so that it also runs in the format
  sub-command that matched (`bber build epub ebup`). Several known formats
  are allowed and build at once; one named twice builds once. `build`'s
  command string has **no
  positional** for this reason: a positional would take the first unknown
  word out of `argv._`, and the handler would build every format. Its usage
  line lists the formats from b-ber-tasks' `targetNames` instead.
- **`build`: `positiveConcurrency`**: `--concurrency` is a whole number of 1 or
  more. It is a flag only, never a config key, and is kept out of the config
  overrides, as `--no-compile` is.

A check that returns a message is a usage error. yargs passes that message to
the fail handler as the error too, so `fail` treats only an `Error` as a
failure in code. A new command registers `noExtraArguments` in its builder;
`__tests__/commands/index.test.js` holds every command to that.

## Logger configuration

`index.ts` reads `--quiet`, `--verbose`, `--debug`, `--log-level=N` (or
`--log-level N`), `--no-color` and `--summary` with `loggerOptions` and calls
`log.configure` **before** it runs `app.ts`. The commands are imported
statically: nothing they import reads the project or logs until a command
runs. The import was dynamic until TASK-173, to delay b-ber-lib's `State`,
which read `config.yml` when a module first asked it for an option.

`loggerOptions` also chooses the reporter (b-ber-logger's AGENTS.md describes
each): `progress` when stdout is a terminal and the level is the default or
lower, `plain` when it is not (or `TERM=dumb`), and `lines` from
`--log-level=3` up and at `--quiet`. `build` calls `log.registerSequence` with
each format it runs and that format's steps (b-ber-tasks' `targetSteps`),
which is what the progress line counts.

yargs never sees these flags. `splitLoggerFlags` separates them from the
rest of the command line, `loggerOptions` reads the first part, and `app.ts`
gives yargs only the second (`withoutLoggerFlags`). Undeclared, they used to
reach yargs, which took the word after one as its value: `bber build --quiet
epub` parsed as `quiet: 'epub'` and built every format (TASK-158).
`--log-level` takes the next word only when it is a number, and nothing after
`--` is a flag. The top-level usage text lists them; a command's own `--help`
does not.

## Dev Commands

```bash
npm test           # jest unit tests
npm run build      # compile src/ → dist/ with tsdown (CJS)
npm run typecheck  # tsc --noEmit type check without building
```

## Code Standards

This package follows the monorepo-wide standards in the root AGENTS.md.
Additional standards for this package:

- **`bber build` reads the project with `loadProject` and builds it with
  b-ber-tasks' `buildTargets`** (TASK-163, TASK-166), which prepares the run
  once and builds every target in its own `BuildContext`, through b-ber-lib's
  `runBuild`: at once by default, `--concurrency=N` at most N at a time. A
  failing target stops none of the others; the handler gets the first failure
  once every target has finished, already reported, so the exit is 1 and
  nothing prints twice. The `--config` file and the flags are migrated and
  checked against b-ber-lib's config schema (`configOverrides`), each value
  announced once, and passed to `loadProject` as overrides, so they apply
  before anything reads the project. Each target's build is b-ber-tasks'
  `build(ctx, shared)` (TASK-165).
- **A command that runs one build task on its own** (`bber opf`, `bber
  cover`) runs it with `inBuildContext(target, fn)` from `src/lib/context.ts`:
  every build task takes the context as its first argument.
- All command handlers must remain thin: validate input, call into
  `b-ber-tasks`. Avoid adding build logic directly in a command file.
- Wrap every handler in `exitOnFailure`, and register `fail` from
  `src/lib/exit.ts` in every builder. Never call `process.exit` from a command
  or catch an error to print it: let it reach the wrapper. A failure the CLI
  finds itself (`parseConfigFile`) is `throw log.error(...)`, as everywhere
  else.
- **The config flags come from b-ber-lib's schema** (`ConfigSchema.ts`,
  TASK-180): every key with a description is a flag named by its path
  (`--reader.url`), which yargs parses into `{ reader: { url } }`. Do not
  declare a config flag here. A command that takes config overrides passes
  what yargs parsed, less its own arguments, to `configOverrides`, which
  migrates old keys (`--base_url` → `web.url`) and checks them as config.yml
  is checked: an unknown key is a warning, a wrong value fails the command.
  `--no-compile` is `build`'s own flag, not a config key.
