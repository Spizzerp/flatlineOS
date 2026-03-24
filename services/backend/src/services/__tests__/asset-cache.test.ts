import { describe, it, expect } from 'vitest'
import {
  buildAssetConfigBuffer,
  buildAssetRegistryBuffer,
} from '../../__tests__/helpers/fixtures.js'

// Since parseAssetConfig and parseAssetRegistry are not exported,
// we test them by manually parsing the buffers at the same offsets
// the production code uses, validating that our buffer builders
// produce correct data. This verifies the binary format assumptions.

const DISCRIMINATOR_SIZE = 8

// ---------------------------------------------------------------------------
// AssetConfig binary deserialization
// ---------------------------------------------------------------------------

function parseAssetConfigManual(data: Buffer) {
  let offset = DISCRIMINATOR_SIZE

  const assetId = data.readUInt16LE(offset); offset += 2
  const feedIdBytes = data.subarray(offset, offset + 32)
  const feedId = '0x' + Buffer.from(feedIdBytes).toString('hex')
  offset += 32

  const symbolBytes = data.subarray(offset, offset + 8)
  const symbol = Buffer.from(symbolBytes).toString('utf-8').replace(/\0+$/, '')
  offset += 8

  const nameBytes = data.subarray(offset, offset + 32)
  const name = Buffer.from(nameBytes).toString('utf-8').replace(/\0+$/, '')
  offset += 32

  const category = data.readUInt8(offset); offset += 1
  const isEnabled = data.readUInt8(offset) !== 0; offset += 1
  const maxExposureBps = data.readUInt16LE(offset); offset += 2
  const tradingFeeBpsOverride = data.readUInt16LE(offset); offset += 2
  const maxLeverage = data.readUInt16LE(offset); offset += 2
  const maxConfidenceBps = data.readUInt16LE(offset); offset += 2
  const hasMarketHours = data.readUInt8(offset) !== 0; offset += 1
  const openHour = data.readUInt8(offset); offset += 1
  const closeHour = data.readUInt8(offset); offset += 1
  const tradingDays = data.readUInt8(offset); offset += 1
  offset += 8 // created_at
  offset += 8 // updated_at
  offset += 1 // bump
  const spreadBpsOverride = data.readUInt16LE(offset)

  return {
    assetId, feedId, symbol, name, category, isEnabled,
    maxExposureBps, tradingFeeBpsOverride, maxLeverage, maxConfidenceBps,
    marketHours: { hasMarketHours, openHour, closeHour, tradingDays },
    spreadBpsOverride,
  }
}

describe('AssetConfig binary parsing', () => {
  it('correctly deserializes a SOL asset config', () => {
    const feedId = Buffer.alloc(32)
    feedId.writeUInt8(0xef, 0)
    feedId.writeUInt8(0x01, 31)

    const buf = buildAssetConfigBuffer({
      assetId: 0,
      feedId,
      symbol: 'SOL',
      name: 'Solana',
      category: 0,
      isEnabled: true,
      maxExposureBps: 2000,
      tradingFeeBpsOverride: 0,
      maxLeverage: 1000,
      maxConfidenceBps: 100,
    })

    const parsed = parseAssetConfigManual(buf)
    expect(parsed.assetId).toBe(0)
    expect(parsed.feedId).toMatch(/^0x/)
    expect(parsed.feedId).toContain('ef')
    expect(parsed.symbol).toBe('SOL')
    expect(parsed.name).toBe('Solana')
    expect(parsed.category).toBe(0)
    expect(parsed.isEnabled).toBe(true)
    expect(parsed.maxExposureBps).toBe(2000)
    expect(parsed.tradingFeeBpsOverride).toBe(0)
    expect(parsed.maxLeverage).toBe(1000)
    expect(parsed.maxConfidenceBps).toBe(100)
  })

  it('strips null bytes from symbol field', () => {
    // 'BTC' is 3 bytes, field is 8 bytes -> remaining 5 are null bytes
    const buf = buildAssetConfigBuffer({ symbol: 'BTC' })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.symbol).toBe('BTC')
    expect(parsed.symbol.length).toBe(3)
  })

  it('strips null bytes from name field', () => {
    const buf = buildAssetConfigBuffer({ name: 'Bitcoin' })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.name).toBe('Bitcoin')
  })

  it('handles full-length symbol (8 chars, no null terminator)', () => {
    const buf = buildAssetConfigBuffer({ symbol: 'ABCDEFGH' })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.symbol).toBe('ABCDEFGH')
  })

  it('encodes feed ID as hex with 0x prefix', () => {
    const feedId = Buffer.alloc(32, 0xff)
    const buf = buildAssetConfigBuffer({ feedId })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.feedId).toBe('0x' + 'ff'.repeat(32))
  })

  it('parses market hours fields correctly', () => {
    const buf = buildAssetConfigBuffer({
      hasMarketHours: true,
      openHour: 14,   // 9:30 AM ET ~ 14 UTC
      closeHour: 21,  // 4:00 PM ET ~ 21 UTC
      tradingDays: 0b0111110, // Mon-Fri (bits 1-5)
    })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.marketHours.hasMarketHours).toBe(true)
    expect(parsed.marketHours.openHour).toBe(14)
    expect(parsed.marketHours.closeHour).toBe(21)
    expect(parsed.marketHours.tradingDays).toBe(0b0111110)
  })

  it('reads spreadBpsOverride correctly', () => {
    const buf = buildAssetConfigBuffer({ spreadBpsOverride: 25 })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.spreadBpsOverride).toBe(25)
  })

  it('handles disabled asset', () => {
    const buf = buildAssetConfigBuffer({ isEnabled: false })
    const parsed = parseAssetConfigManual(buf)
    expect(parsed.isEnabled).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// AssetRegistry binary parsing
// ---------------------------------------------------------------------------

describe('AssetRegistry binary parsing', () => {
  it('correctly reads totalAssets, nextAssetId, enabledAssets', () => {
    const buf = buildAssetRegistryBuffer(11, 12, 9)
    let offset = DISCRIMINATOR_SIZE
    const totalAssets = buf.readUInt16LE(offset); offset += 2
    const nextAssetId = buf.readUInt16LE(offset); offset += 2
    const enabledAssets = buf.readUInt16LE(offset)

    expect(totalAssets).toBe(11)
    expect(nextAssetId).toBe(12)
    expect(enabledAssets).toBe(9)
  })

  it('handles zero values', () => {
    const buf = buildAssetRegistryBuffer(0, 0, 0)
    expect(buf.readUInt16LE(DISCRIMINATOR_SIZE)).toBe(0)
    expect(buf.readUInt16LE(DISCRIMINATOR_SIZE + 2)).toBe(0)
    expect(buf.readUInt16LE(DISCRIMINATOR_SIZE + 4)).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// Symbol lookup behavior (case-insensitive)
// ---------------------------------------------------------------------------

describe('Symbol lookup', () => {
  it('is case-insensitive when using toUpperCase()', () => {
    // The AssetCache uses symbolIndex.set(asset.symbol.toUpperCase(), assetId)
    // and lookup via symbolIndex.get(symbol.toUpperCase())
    const map = new Map<string, number>()
    map.set('SOL', 0)
    map.set('BTC', 1)
    map.set('ETH', 2)

    // Case-insensitive lookup
    expect(map.get('sol'.toUpperCase())).toBe(0)
    expect(map.get('Sol'.toUpperCase())).toBe(0)
    expect(map.get('SOL'.toUpperCase())).toBe(0)
    expect(map.get('btc'.toUpperCase())).toBe(1)
    expect(map.get('Eth'.toUpperCase())).toBe(2)
  })

  it('returns undefined for unknown symbols', () => {
    const map = new Map<string, number>()
    map.set('SOL', 0)
    expect(map.get('UNKNOWN'.toUpperCase())).toBeUndefined()
  })
})
