import { exec, execSync } from 'node:child_process'
import path from 'node:path'
import readline from 'node:readline'
import { readConfig, resolveConfig } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'

const cwd = process.cwd()
const defaultBuilds = ['epub', 'mobi', 'reader']
const args = new Map([
  ['epub', '--include "*.epub"'],
  ['mobi', '--include "*.mobi"'],
  ['pdf', '--include "*.pdf"'],
  ['xml', '--include "*.xml"'],
  ['reader', '--include "project-reader/*"'],
  ['web', '--include "project-web/*"'],
])

// Set far off cache for all files. Must not use `--metadata-directive REPLACE` or files
// will just download in the browser without being served
// https://stackoverflow.com/questions/10435334/set-cache-control-for-entire-s3-bucket-automatically-using-bucket-policies
const cacheArgsBucket = [
  '--recursive',
  '--acl public-read',
  // '--metadata-directive REPLACE',
  '--expires 2034-01-01T00:00:00Z',
  '--cache-control max-age=31536000,public',
]

// Set immediate re-fetch for XML, JSON and downloads
const cacheArgsFiles = [
  '--recursive',
  '--exclude "*"',
  '--include "*.ncx"',
  '--include "*.opf"',
  '--include "*.json"',
  '--include "*.epub"',
  '--include "*.mobi"',
  '--include "*.pdf"',
  '--include "*.xml"',
  '--metadata-directive REPLACE',
  '--acl public-read',
  '--expires 1970-01-01T00:00:00Z',
  '--cache-control max-age=0,public',
]

// Also invalidate cache for X/HTML, but requires settings
// `content-type` to prevent the browser from downloading them
// directly
const cacheArgsHTML = [
  '--recursive',
  '--exclude "*"',
  '--include "*.html"',
  '--include "*.xhtml"',
  '--acl public-read',
  '--metadata-directive REPLACE',
  '--content-type text/html',
  '--expires 1970-01-01T00:00:00Z',
  '--cache-control max-age=0,public',
]

async function ensureAwsCli() {
  try {
    execSync('aws --version > /dev/null 2>&1', { cwd })
  } catch (err) {
    console.log('AWS CLI must be installed to run deploy')
    console.log(
      'See installation instructions here: https://docs.aws.amazon.com/cli/latest/userguide/installing.html'
    )
    process.exit(0)
  }
}

function run(command: string, callback?: () => void) {
  const proc = exec(command, { cwd })

  proc.stdout?.on('data', (data: string) => console.log(String(data)))
  proc.stderr?.on('data', (data: string) => console.log(String(data)))

  proc.on('error', (err) => {
    console.log('')
    console.log('ERROR: aws encountered an error')
    console.log(err.message)
    console.log(err.stack)
  })

  proc.on('close', (code) => {
    if (code !== 0) {
      console.log('')
      console.log(`ERROR: aws exited with code ${code}`)
    }

    if (callback) callback()
  })
}

function deploy({
  bucketURL,
  awsRegion,
  builds,
}: {
  bucketURL: string
  awsRegion: string
  builds: string[]
}) {
  console.log('')
  console.log('Uploading project files...')
  return new Promise<void>((resolve) => {
    const sourceDir = path.resolve(cwd, './')
    const commandParts = [
      `aws s3 cp ${sourceDir} ${bucketURL}`,
      '--recursive',
      '--exclude "*"',
      `--region ${awsRegion}`,
    ]

    builds.forEach((arg: string) => {
      const val = args.get(arg)
      if (val) commandParts.push(val)
    })

    const command = commandParts.join(' ')

    return run(command, () => resolve())
  })
}

function ensureEnvVars() {
  const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, BBER_BUCKET_REGION } =
    process.env

  if (!AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY || !BBER_BUCKET_REGION) {
    throw log.error(
      '[AWS_ACCESS_KEY_ID], [AWS_SECRET_ACCESS_KEY] and [BBER_BUCKET_REGION] must be set to deploy the project'
    )
  }

  // config.yml's `deploy.bucket`, read like any build's config: checked,
  // with the old `bucket_url` migrated
  const { bucket: bucketURL } = resolveConfig(readConfig(cwd)).deploy

  if (!bucketURL) {
    throw log.error(
      '[deploy.bucket] must be set in config.yml to deploy the project'
    )
  }

  return { bucketURL, awsRegion: BBER_BUCKET_REGION }
}

function extractVars(config: {
  bucketURL: string
  awsRegion: string
  builds?: string[]
}) {
  const { bucketURL, awsRegion } = config

  let builds =
    config.builds && config.builds.length ? config.builds : defaultBuilds
  builds = builds
    .map((str: string) => str.toLowerCase())
    .filter((arg: string) => args.has(arg))

  return { bucketURL, awsRegion, builds }
}

function deployWithPrompt(config: {
  bucketURL: string
  awsRegion: string
  builds: string[]
}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface(process.stdin, process.stdout)
    const { bucketURL, awsRegion, builds } = config

    console.log('')
    console.log('Does the following look OK?')
    console.log('')
    console.log(` Bucket URL:    ${bucketURL}`)
    console.log(` AWS Region:    ${awsRegion}`)
    console.log(` Builds:        ${builds.join(', ')}`)
    console.log('')

    rl.setPrompt(' [yN] ')
    rl.prompt()

    rl.on('line', (data) => {
      if (data === 'y' || data === 'yes') {
        return deploy({ bucketURL, awsRegion, builds }).then(() => rl.close())
      }

      process.exit(0)
    }).on('close', resolve)
  })
}

function deployWithoutPrompt(config: {
  bucketURL: string
  awsRegion: string
  builds: string[]
}) {
  log.notice('Deploy command run with "--yes", skipping confirmation')
  return deploy(config)
}

function setCachePolicy(
  { bucketURL, awsRegion }: { bucketURL: string; awsRegion: string },
  cacheArgs: string[]
) {
  console.log('Setting cache policy...')
  const command = [
    `aws s3 cp ${bucketURL} ${bucketURL}`,
    `--region ${awsRegion}`,
  ]
    .concat(cacheArgs)
    .join(' ')
  return new Promise<void>((resolve) => run(command, () => resolve()))
}

function main({ builds, yes }: { builds?: string[]; yes?: boolean }) {
  // Assigned in the first `then`, before any later step reads it
  let config!: { bucketURL: string; awsRegion: string; builds: string[] }
  return ensureAwsCli()
    .then(ensureEnvVars)
    .then((response) => {
      config = extractVars({ ...response, builds })

      if (yes) return deployWithoutPrompt(config)
      return deployWithPrompt(config)
    })
    .then(() => setCachePolicy(config, cacheArgsBucket))
    .then(() => setCachePolicy(config, cacheArgsFiles))
    .then(() => setCachePolicy(config, cacheArgsHTML))
    .catch((err) => {
      throw log.error(err)
    })
}

export default main
