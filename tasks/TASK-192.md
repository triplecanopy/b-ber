# TASK-192: Bind the dev server to localhost unless `--external`

**Epic:** Security
**GitHub Issue:** #881 — https://github.com/triplecanopy/b-ber/issues/881
**Scope:** b-ber-tasks

## Description

`bber serve` starts browser-sync with no `listen` host, and browser-sync then
binds to every interface. The build directory on port 4000, and browser-sync's
control panel on port 3001, were reachable from anyone on the same network,
whether or not `--external` was passed. `--external` only chose which of the two
URLs to build against and open.

Found in TASK-191's path-handling audit. The server itself is not a file-read
risk: serve-static keeps requests inside the build directory. But a
work-in-progress book, and a panel that can drive every connected browser,
should not be on a café's Wi-Fi by default.

## Subtasks

- [x] Pass `listen: 'localhost'` to browser-sync unless `external` is set
- [x] Test both cases in `__tests__/serve.test.js`
- [x] Say in `--external`'s help text, and the CLI README, that it is what
      opens the server to the network
- [x] Check the bound addresses against the real browser-sync (Findings)

## Findings

### What `listen` does in browser-sync 2.29

Measured with `lsof` against a real browser-sync instance, without and with
`listen: 'localhost'`:

| `listen`    | server         | control panel  | `urls`                    |
| ----------- | -------------- | -------------- | ------------------------- |
| unset       | `*:4000`       | `*:3001`       | `local`, `external`, `ui` |
| `localhost` | `127.0.0.1:4000` | `127.0.0.1:3001` | `local`, `ui`           |

- The control panel binds with the same option
  (`browser-sync-ui/lib/async.js` reads `listen`), so one setting covers both.
- `urls.local` stays `http://localhost:<port>`, so the reader build's URL and
  the opened browser tab are unchanged.
- With `listen` set, browser-sync computes no `external` URL at all
  (`dist/utils.js`, `getUrlOptions`). That is why the option is left unset
  under `--external`, which needs that URL, rather than set to `0.0.0.0`.
