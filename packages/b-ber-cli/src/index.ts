#!/usr/bin/env node
import log from '@canopycanopycanopy/b-ber-logger'
import pkg from '../package.json'
import bber from './app'
import { exitCodeOnFailure, exitOnUncaughtFailure } from './lib/exit'
import { loggerOptions } from './lib/logger-options'

const { argv } = process

if (argv.includes('--version') || argv.includes('-v')) {
  console.log(pkg.version)
} else {
  log.configure(loggerOptions(argv.slice(2)))
  exitOnUncaughtFailure()
  exitCodeOnFailure()

  // The commands are imported above, before the logger is configured: none of
  // them reads the project, or logs, until it runs (TASK-173)
  bber()
}
