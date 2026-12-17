// electron-builder 27.0.0-alpha.6 treats a custom `mac.sign` function as a
// request for identity auto-discovery. For ReAgent's explicitly unsigned build,
// that lookup returns no identity before the custom signer can repair Electron's
// stale app signature. Supply ad-hoc identity only for that exact case. Keep this
// as an in-memory supplier adapter: never patch the prepared node_modules tree.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const packageEntry = require.resolve('app-builder-lib')
const packageDirectory = path.resolve(path.dirname(packageEntry), '..')
const entry = path.join(path.dirname(packageEntry), 'macPackager.js')
const packageFile = path.join(packageDirectory, 'package.json')
const version = JSON.parse(fs.readFileSync(packageFile, 'utf8')).version
if (version !== '27.0.0-alpha.6') {
  throw new Error(`Revalidate ReAgent ad-hoc signing adapter for app-builder-lib ${version}`)
}

const moduleUrl = pathToFileURL(entry).href
const needle = '        const qualifier = signOpts?.identity;'
const replacement = `        const qualifier = signOpts?.identity === undefined &&
            typeof config === "function" &&
            process.env.HERMES_DISTRIBUTION === "reagent" &&
            process.env.CSC_IDENTITY_AUTO_DISCOVERY === "false" &&
            !process.env.CSC_LINK && !process.env.CSC_NAME ? "-" : signOpts?.identity;`

registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context)
    if (url !== moduleUrl) return loaded
    const source = loaded.source.toString()
    if (!source.includes(needle)) {
      throw new Error('app-builder-lib MacPackager.sign qualifier shape changed; revalidate ad-hoc signing adapter')
    }
    return { ...loaded, source: source.replace(needle, replacement) }
  }
})
