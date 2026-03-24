import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the constants module before importing utils
vi.mock('@/lib/constants', () => ({
  NETWORK: 'devnet',
}))

import { getExplorerUrl } from '@/lib/utils'
import * as constants from '@/lib/constants'

describe('getExplorerUrl', () => {
  it('returns URL with ?cluster=devnet for devnet', () => {
    vi.mocked(constants).NETWORK = 'devnet'
    const url = getExplorerUrl('abc123')
    expect(url).toBe('https://explorer.solana.com/tx/abc123?cluster=devnet')
  })

  it('returns URL without cluster param for mainnet-beta', () => {
    vi.mocked(constants).NETWORK = 'mainnet-beta'
    const url = getExplorerUrl('abc123')
    expect(url).toBe('https://explorer.solana.com/tx/abc123')
  })

  it('returns URL with ?cluster=testnet for testnet', () => {
    vi.mocked(constants).NETWORK = 'testnet'
    const url = getExplorerUrl('xyz789')
    expect(url).toBe('https://explorer.solana.com/tx/xyz789?cluster=testnet')
  })
})
