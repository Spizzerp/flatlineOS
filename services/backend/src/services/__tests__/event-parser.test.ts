import { describe, it, expect } from 'vitest'
import { parseEventsFromLogs } from '../event-parser.js'
import {
  TEST_USER_PUBKEY,
  TEST_USER_B58,
  TEST_LIQUIDATOR_PUBKEY,
  TEST_LIQUIDATOR_B58,
  computeDiscriminator,
  buildNewPositionOpenedBuffer,
  buildOldPositionOpenedBuffer,
  buildNewPositionOpenedBufferNoFee,
  buildNewPositionClosedBuffer,
  buildOldPositionClosedBuffer,
  buildNewPositionClosedBufferNoFunding,
  buildNewPositionLiquidatedBuffer,
  buildOldPositionLiquidatedBuffer,
  wrapAsLog,
} from '../../__tests__/helpers/fixtures.js'

// ---------------------------------------------------------------------------
// PositionOpened parsing
// ---------------------------------------------------------------------------

describe('parseEventsFromLogs - PositionOpened', () => {
  it('parses new-format PositionOpened with assetId and effectiveFeeBps', () => {
    const buf = buildNewPositionOpenedBuffer({
      nonce: 3,
      assetId: 5,
      side: 1,
      sizeUsd: 10_000_000n,
      leverage: 500,
      entryPrice: 16_000_000_000n,
      liquidationPrice: 15_900_000_000n,
      collateral: 20_000n,
      timestamp: 1_700_100_000n,
      effectiveFeeBps: 75,
    })
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('PositionOpened')
    const d = events[0].data as any
    expect(d.user).toBe(TEST_USER_B58)
    expect(d.nonce).toBe(3)
    expect(d.assetId).toBe(5)
    expect(d.side).toBe(1)
    expect(d.sizeUsd).toBe(10_000_000n)
    expect(d.leverage).toBe(500)
    expect(d.entryPrice).toBe(16_000_000_000n)
    expect(d.liquidationPrice).toBe(15_900_000_000n)
    expect(d.collateral).toBe(20_000n)
    expect(d.timestamp).toBe(1_700_100_000n)
    expect(d.effectiveFeeBps).toBe(75)
  })

  it('parses old-format PositionOpened (<=84 bytes) with assetId=0 and effectiveFeeBps=0', () => {
    const buf = buildOldPositionOpenedBuffer({
      nonce: 7,
      side: 0,
      sizeUsd: 1_000_000n,
      leverage: 100,
      entryPrice: 15_000_000_000n,
      liquidationPrice: 14_850_000_000n,
      collateral: 10_000n,
      timestamp: 1_690_000_000n,
    })
    expect(buf.length).toBe(84)
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('PositionOpened')
    const d = events[0].data as any
    expect(d.user).toBe(TEST_USER_B58)
    expect(d.nonce).toBe(7)
    expect(d.assetId).toBe(0)
    expect(d.side).toBe(0)
    expect(d.sizeUsd).toBe(1_000_000n)
    expect(d.effectiveFeeBps).toBe(0)
  })

  it('parses new-format PositionOpened without trailing effectiveFeeBps (defaults to 0)', () => {
    const buf = buildNewPositionOpenedBufferNoFee({
      assetId: 2,
      nonce: 4,
    })
    // 86 bytes: new format minus trailing 2 bytes
    expect(buf.length).toBe(86)
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    const d = events[0].data as any
    expect(d.assetId).toBe(2)
    expect(d.nonce).toBe(4)
    expect(d.effectiveFeeBps).toBe(0) // default when buffer too short
  })

  it('correctly reads side=1 (short) in new format', () => {
    const buf = buildNewPositionOpenedBuffer({ side: 1 })
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect((events[0].data as any).side).toBe(1)
  })
})

// ---------------------------------------------------------------------------
// PositionClosed parsing
// ---------------------------------------------------------------------------

describe('parseEventsFromLogs - PositionClosed', () => {
  it('parses new-format PositionClosed with assetId and fundingPaid', () => {
    const buf = buildNewPositionClosedBuffer({
      nonce: 2,
      assetId: 3,
      side: 1,
      sizeUsd: 5_000_000n,
      leverage: 500,
      entryPrice: 16_000_000_000n,
      exitPrice: 15_500_000_000n,
      pnl: -250_000n,
      pnlPercent: -5000,
      feePaid: 1250n,
      timestamp: 1_700_050_000n,
      fundingPaid: 500n,
    })
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('PositionClosed')
    const d = events[0].data as any
    expect(d.user).toBe(TEST_USER_B58)
    expect(d.nonce).toBe(2)
    expect(d.assetId).toBe(3)
    expect(d.side).toBe(1)
    expect(d.pnl).toBe(-250_000n)
    expect(d.pnlPercent).toBe(-5000)
    expect(d.feePaid).toBe(1250n)
    expect(d.fundingPaid).toBe(500n)
  })

  it('parses old-format PositionClosed (<=96 bytes) with assetId=0 and fundingPaid=0n', () => {
    const buf = buildOldPositionClosedBuffer({
      nonce: 5,
      side: 0,
      pnl: 100_000n,
      pnlPercent: 10000,
    })
    expect(buf.length).toBe(96)
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    const d = events[0].data as any
    expect(d.assetId).toBe(0)
    expect(d.fundingPaid).toBe(0n)
    expect(d.pnl).toBe(100_000n)
    expect(d.pnlPercent).toBe(10000)
  })

  it('parses new-format PositionClosed without trailing fundingPaid (defaults to 0n)', () => {
    const buf = buildNewPositionClosedBufferNoFunding({
      assetId: 1,
    })
    // 98 bytes: new format minus trailing 8 bytes
    expect(buf.length).toBe(98)
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    const d = events[0].data as any
    expect(d.assetId).toBe(1)
    expect(d.fundingPaid).toBe(0n)
  })

  it('handles negative PnL correctly (i64)', () => {
    const buf = buildNewPositionClosedBuffer({ pnl: -999_999n })
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect((events[0].data as any).pnl).toBe(-999_999n)
  })
})

// ---------------------------------------------------------------------------
// PositionLiquidated parsing
// ---------------------------------------------------------------------------

describe('parseEventsFromLogs - PositionLiquidated', () => {
  it('parses new-format PositionLiquidated with assetId', () => {
    const buf = buildNewPositionLiquidatedBuffer({
      nonce: 4,
      assetId: 7,
      side: 1,
      sizeUsd: 10_000_000n,
      leverage: 1000,
      entryPrice: 20_000_000_000n,
      liquidationPrice: 19_980_000_000n,
      collateralSeized: 10_000n,
      liquidatorReward: 500n,
      timestamp: 1_700_200_000n,
    })
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('PositionLiquidated')
    const d = events[0].data as any
    expect(d.user).toBe(TEST_USER_B58)
    expect(d.nonce).toBe(4)
    expect(d.assetId).toBe(7)
    expect(d.liquidator).toBe(TEST_LIQUIDATOR_B58)
    expect(d.side).toBe(1)
    expect(d.sizeUsd).toBe(10_000_000n)
    expect(d.leverage).toBe(1000)
    expect(d.collateralSeized).toBe(10_000n)
    expect(d.liquidatorReward).toBe(500n)
  })

  it('parses old-format PositionLiquidated (<=124 bytes) with assetId=0', () => {
    const buf = buildOldPositionLiquidatedBuffer({
      nonce: 2,
      side: 0,
      leverage: 100,
    })
    expect(buf.length).toBe(124)
    const events = parseEventsFromLogs([wrapAsLog(buf)])
    expect(events).toHaveLength(1)
    const d = events[0].data as any
    expect(d.assetId).toBe(0)
    expect(d.nonce).toBe(2)
    expect(d.side).toBe(0)
    expect(d.leverage).toBe(100)
  })
})

// ---------------------------------------------------------------------------
// Edge cases & multi-event scenarios
// ---------------------------------------------------------------------------

describe('parseEventsFromLogs - edge cases', () => {
  it('returns empty array for empty log array', () => {
    expect(parseEventsFromLogs([])).toEqual([])
  })

  it('ignores log lines without "Program data:" prefix', () => {
    const logs = [
      'Program log: Instruction: OpenPosition',
      'Some other log',
      'Program log: successfully opened position',
    ]
    expect(parseEventsFromLogs(logs)).toEqual([])
  })

  it('ignores "Program data:" line with no base64 data after it', () => {
    expect(parseEventsFromLogs(['Program data:'])).toEqual([])
    expect(parseEventsFromLogs(['Program data: '])).toEqual([])
  })

  it('ignores buffers shorter than 8 bytes (discriminator)', () => {
    const shortBuf = Buffer.alloc(4)
    expect(parseEventsFromLogs([wrapAsLog(shortBuf)])).toEqual([])
  })

  it('ignores unrecognized discriminators', () => {
    const buf = Buffer.alloc(64)
    // Write a fake discriminator
    Buffer.from('0102030405060708', 'hex').copy(buf, 0)
    expect(parseEventsFromLogs([wrapAsLog(buf)])).toEqual([])
  })

  it('parses multiple events from mixed log lines', () => {
    const logs = [
      'Program log: Instruction: OpenPosition',
      wrapAsLog(buildNewPositionOpenedBuffer()),
      'Program log: some noise',
      wrapAsLog(buildNewPositionClosedBuffer()),
      wrapAsLog(buildNewPositionLiquidatedBuffer()),
    ]
    const events = parseEventsFromLogs(logs)
    expect(events).toHaveLength(3)
    expect(events[0].type).toBe('PositionOpened')
    expect(events[1].type).toBe('PositionClosed')
    expect(events[2].type).toBe('PositionLiquidated')
  })

  it('correctly ignores other Anchor events (LpDeposit etc) with different discriminators', () => {
    const disc = computeDiscriminator('LpDeposit')
    const buf = Buffer.alloc(64)
    disc.copy(buf, 0)
    expect(parseEventsFromLogs([wrapAsLog(buf)])).toEqual([])
  })
})
