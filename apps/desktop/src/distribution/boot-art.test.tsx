// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loadReagentBootArt() {
  vi.resetModules()
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')

  return import('./boot-art')
}

describe('ProductBootArt', () => {
  it('renders the ReQurv mark inside the ring', async () => {
    const { ProductBootArt } = await loadReagentBootArt()
    const { container } = render(<ProductBootArt leaving={false} />)
    const art = container.querySelector('.requrv-boot-art')

    expect(art?.getAttribute('data-leaving')).toBe('false')
    expect(container.querySelector('.requrv-boot-ring-arc')).toBeTruthy()
    expect(container.querySelector('.requrv-boot-ring-pulse')).toBeTruthy()
    expect(container.querySelector('img.requrv-boot-mark')?.getAttribute('src')).toContain('reagent/mark.png')
  })

  it('marks the art as leaving when the overlay exits', async () => {
    const { ProductBootArt } = await loadReagentBootArt()
    const { container } = render(<ProductBootArt leaving />)

    expect(container.querySelector('.requrv-boot-art')?.getAttribute('data-leaving')).toBe('true')
  })
})
