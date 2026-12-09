import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'vitest'

const scriptDirectory = import.meta.dirname
const require = createRequire(import.meta.url)
const macPackager = path.join(path.dirname(require.resolve('app-builder-lib')), 'macPackager.js')
const adapter = path.join(scriptDirectory, 'patch-electron-builder-mac-adhoc.mjs')

const harness = `
import { MacPackager } from ${JSON.stringify(pathToFileURL(macPackager).href)}
const calls = []
const customSigner = async () => calls.push('custom-signer')
const mode = process.env.TEST_SIGN_MODE || 'custom'
const sign = mode === 'null' ? { identity: null }
  : mode === 'real' ? { identity: 'Developer ID Application: Fixture' }
    : customSigner
const fake = {
  helper: {
    findSigningIdentity: async (_target, qualifier) => {
      calls.push(['identity', qualifier === undefined ? '__undefined__' : qualifier])
      return qualifier === '-' || qualifier === 'Developer ID Application: Fixture' ? { name: qualifier } : null
    },
    handleNullIdentity: async () => { calls.push('null-identity'); return false },
    buildSignOptions: async () => ({}),
    notarizeIfProvided: async () => {}
  },
  codeSigningInfo: { value: Promise.resolve({ keychainFile: null }) },
  getPlatformConfig: () => ({ config: { sign } }),
  doSign: async (_options, configuredSigner, identity) => {
    calls.push(['do-sign', identity.name])
    if (typeof configuredSigner === 'function') await configuredSigner()
  }
}
const result = await MacPackager.prototype.sign.call(fake, '/fixture/ReAgent.app', null, 'arm64', 'mac')
console.log(JSON.stringify({ result, calls }))
`

function run({ useAdapter, distribution = 'reagent', mode = 'custom', credential } = {}) {
  const args = []
  if (useAdapter) args.push('--import', adapter)
  args.push('--input-type=module', '-e', harness)
  const env = { ...process.env, HERMES_DISTRIBUTION: distribution,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false', CSC_FOR_PULL_REQUEST: 'true', TEST_SIGN_MODE: mode }
  for (const name of ['GITHUB_BASE_REF', 'TRAVIS_PULL_REQUEST', 'CIRCLE_PULL_REQUEST',
    'BITRISE_PULL_REQUEST', 'APPVEYOR_PULL_REQUEST_NUMBER']) delete env[name]
  if (credential === 'name') env.CSC_NAME = 'configured signing identity'
  else delete env.CSC_NAME
  if (credential === 'link') env.CSC_LINK = '/fixture/certificate.p12'
  else delete env.CSC_LINK
  const child = spawnSync(process.execPath, args, { encoding: 'utf8', env })
  assert.equal(child.status, 0, child.stderr || child.stdout)
  return JSON.parse(child.stdout.trim().split('\n').at(-1))
}

test.skipIf(process.platform !== 'darwin')('pinned MacPackager.sign dispatches ReAgent ad-hoc signing only for its unsigned custom signer', () => {
  const baseline = run({ useAdapter: false })
  assert.equal(baseline.result, false)
  assert.deepEqual(baseline.calls, [['identity', '__undefined__']])

  const reagent = run({ useAdapter: true })
  assert.equal(reagent.result, true)
  assert.deepEqual(reagent.calls, [['identity', '-'], ['do-sign', '-'], 'custom-signer'])

  for (const options of [
    { distribution: 'hermes' },
    { credential: 'name' },
    { credential: 'link' }
  ]) {
    const unchanged = run({ useAdapter: true, ...options })
    assert.equal(unchanged.result, false)
    assert.deepEqual(unchanged.calls, [['identity', '__undefined__']])
  }

  const explicitNull = run({ useAdapter: true, mode: 'null' })
  assert.equal(explicitNull.result, false)
  assert.deepEqual(explicitNull.calls, ['null-identity'])

  const explicitIdentity = run({ useAdapter: true, mode: 'real' })
  assert.equal(explicitIdentity.result, true)
  assert.deepEqual(explicitIdentity.calls, [
    ['identity', 'Developer ID Application: Fixture'],
    ['do-sign', 'Developer ID Application: Fixture']
  ])
})
