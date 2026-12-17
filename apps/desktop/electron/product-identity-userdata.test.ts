import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { applyDesktopIdentity } from './product-identity'

// The fields applyDesktopIdentity reads; the rest of ProductIdentity is irrelevant here.
const reagentIdentity = {
  appNamePascal: 'ReQurvOne',
  artifactNamePascal: 'ReQurvOne',
  displayName: 'ReQurv One',
  token: undefined
} as never

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('applyDesktopIdentity', () => {
  it('moves userData when the packaged app still calls itself Hermes', () => {
    const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'identity-'))
    dirs.push(appData)

    let userData = ''
    let name = ''

    const applied = applyDesktopIdentity(
      {
        getPath: () => appData,
        getName: () => 'Hermes',
        setPath: (_key, value) => {
          userData = value
        },
        setName: (value) => {
          name = value
        }
      },
      reagentIdentity
    )

    expect(applied).toBe('ReQurv One')
    expect(userData).toBe(path.join(appData, 'ReQurvOne'))
    expect(name).toBe('ReQurv One')
  })

  it('leaves a stable identity alone when Electron already picked that folder', () => {
    const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'identity-'))
    dirs.push(appData)

    const applied = applyDesktopIdentity(
      {
        getPath: () => appData,
        getName: () => 'ReQurvOne',
        setPath: () => {
          throw new Error('stable userData must not be relocated')
        },
        setName: () => {
          throw new Error('stable name must not change')
        }
      },
      reagentIdentity
    )

    expect(applied).toBeNull()
  })
})
