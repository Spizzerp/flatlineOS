import { createHash } from 'crypto'
import { PublicKey, Keypair } from '@solana/web3.js'

// ---------------------------------------------------------------------------
// Fake public keys (real base58 format)
// ---------------------------------------------------------------------------

/** A deterministic keypair for tests. */
export const TEST_KEYPAIR = Keypair.generate()
export const TEST_USER_PUBKEY = TEST_KEYPAIR.publicKey

/** A second deterministic keypair (e.g. liquidator). */
export const TEST_LIQUIDATOR_KEYPAIR = Keypair.generate()
export const TEST_LIQUIDATOR_PUBKEY = TEST_LIQUIDATOR_KEYPAIR.publicKey

/** System program / default pubkey (all zeros). */
export const ZERO_PUBKEY = PublicKey.default

// Convenient base58 strings
export const TEST_USER_B58 = TEST_USER_PUBKEY.toBase58()
export const TEST_LIQUIDATOR_B58 = TEST_LIQUIDATOR_PUBKEY.toBase58()

// ---------------------------------------------------------------------------
// Discriminator helper
// ---------------------------------------------------------------------------

export function computeDiscriminator(eventName: string): Buffer {
  return createHash('sha256')
    .update(`event:${eventName}`)
    .digest()
    .subarray(0, 8)
}

// ---------------------------------------------------------------------------
// PositionOpened buffer builders
// ---------------------------------------------------------------------------

export interface PositionOpenedFields {
  user?: Buffer
  nonce?: number
  assetId?: number
  side?: number
  sizeUsd?: bigint
  leverage?: number
  entryPrice?: bigint
  liquidationPrice?: bigint
  collateral?: bigint
  timestamp?: bigint
  effectiveFeeBps?: number
}

/**
 * Build a NEW-format PositionOpened buffer (with assetId + effectiveFeeBps).
 * Total: 8 + 32 + 1 + 2 + 1 + 8 + 2 + 8 + 8 + 8 + 8 + 2 = 88
 */
export function buildNewPositionOpenedBuffer(
  overrides: PositionOpenedFields = {},
): Buffer {
  const disc = computeDiscriminator('PositionOpened')
  const user = overrides.user ?? TEST_USER_PUBKEY.toBuffer()
  const nonce = overrides.nonce ?? 1
  const assetId = overrides.assetId ?? 0
  const side = overrides.side ?? 0
  const sizeUsd = overrides.sizeUsd ?? 5_000_000n
  const leverage = overrides.leverage ?? 100
  const entryPrice = overrides.entryPrice ?? 15_000_000_000n
  const liquidationPrice = overrides.liquidationPrice ?? 14_850_000_000n
  const collateral = overrides.collateral ?? 50_000n
  const timestamp = overrides.timestamp ?? 1_700_000_000n
  const effectiveFeeBps = overrides.effectiveFeeBps ?? 50

  const buf = Buffer.alloc(88)
  let off = 0
  disc.copy(buf, off); off += 8
  user.copy(buf, off); off += 32
  buf.writeUInt8(nonce, off); off += 1
  buf.writeUInt16LE(assetId, off); off += 2
  buf.writeUInt8(side, off); off += 1
  buf.writeBigUInt64LE(sizeUsd, off); off += 8
  buf.writeUInt16LE(leverage, off); off += 2
  buf.writeBigInt64LE(entryPrice, off); off += 8
  buf.writeBigInt64LE(liquidationPrice, off); off += 8
  buf.writeBigUInt64LE(collateral, off); off += 8
  buf.writeBigInt64LE(timestamp, off); off += 8
  buf.writeUInt16LE(effectiveFeeBps, off)
  return buf
}

/**
 * Build an OLD-format PositionOpened buffer (no assetId, no effectiveFeeBps).
 * Total: 8 + 32 + 1 + 1 + 8 + 2 + 8 + 8 + 8 + 8 = 84
 */
export function buildOldPositionOpenedBuffer(
  overrides: Omit<PositionOpenedFields, 'assetId' | 'effectiveFeeBps'> = {},
): Buffer {
  const disc = computeDiscriminator('PositionOpened')
  const user = overrides.user ?? TEST_USER_PUBKEY.toBuffer()
  const nonce = overrides.nonce ?? 1
  const side = overrides.side ?? 0
  const sizeUsd = overrides.sizeUsd ?? 5_000_000n
  const leverage = overrides.leverage ?? 100
  const entryPrice = overrides.entryPrice ?? 15_000_000_000n
  const liquidationPrice = overrides.liquidationPrice ?? 14_850_000_000n
  const collateral = overrides.collateral ?? 50_000n
  const timestamp = overrides.timestamp ?? 1_700_000_000n

  const buf = Buffer.alloc(84)
  let off = 0
  disc.copy(buf, off); off += 8
  user.copy(buf, off); off += 32
  buf.writeUInt8(nonce, off); off += 1
  buf.writeUInt8(side, off); off += 1
  buf.writeBigUInt64LE(sizeUsd, off); off += 8
  buf.writeUInt16LE(leverage, off); off += 2
  buf.writeBigInt64LE(entryPrice, off); off += 8
  buf.writeBigInt64LE(liquidationPrice, off); off += 8
  buf.writeBigUInt64LE(collateral, off); off += 8
  buf.writeBigInt64LE(timestamp, off)
  return buf
}

/**
 * Build a new-format PositionOpened buffer WITHOUT trailing effectiveFeeBps.
 * Total: 86 bytes (new format minus the trailing 2-byte field).
 */
export function buildNewPositionOpenedBufferNoFee(
  overrides: Omit<PositionOpenedFields, 'effectiveFeeBps'> = {},
): Buffer {
  const full = buildNewPositionOpenedBuffer({ ...overrides, effectiveFeeBps: 0 })
  // Trim last 2 bytes
  return full.subarray(0, 86)
}

// ---------------------------------------------------------------------------
// PositionClosed buffer builders
// ---------------------------------------------------------------------------

export interface PositionClosedFields {
  user?: Buffer
  nonce?: number
  assetId?: number
  side?: number
  sizeUsd?: bigint
  leverage?: number
  entryPrice?: bigint
  exitPrice?: bigint
  pnl?: bigint
  pnlPercent?: number
  feePaid?: bigint
  timestamp?: bigint
  fundingPaid?: bigint
}

/**
 * Build a NEW-format PositionClosed buffer (with assetId + fundingPaid).
 * Total: 8+32+1+2+1+8+2+8+8+8+4+8+8+8 = 106
 */
export function buildNewPositionClosedBuffer(
  overrides: PositionClosedFields = {},
): Buffer {
  const disc = computeDiscriminator('PositionClosed')
  const user = overrides.user ?? TEST_USER_PUBKEY.toBuffer()
  const nonce = overrides.nonce ?? 1
  const assetId = overrides.assetId ?? 0
  const side = overrides.side ?? 0
  const sizeUsd = overrides.sizeUsd ?? 5_000_000n
  const leverage = overrides.leverage ?? 100
  const entryPrice = overrides.entryPrice ?? 15_000_000_000n
  const exitPrice = overrides.exitPrice ?? 15_500_000_000n
  const pnl = overrides.pnl ?? 250_000n
  const pnlPercent = overrides.pnlPercent ?? 5000
  const feePaid = overrides.feePaid ?? 2500n
  const timestamp = overrides.timestamp ?? 1_700_001_000n
  const fundingPaid = overrides.fundingPaid ?? 100n

  const buf = Buffer.alloc(106)
  let off = 0
  disc.copy(buf, off); off += 8
  user.copy(buf, off); off += 32
  buf.writeUInt8(nonce, off); off += 1
  buf.writeUInt16LE(assetId, off); off += 2
  buf.writeUInt8(side, off); off += 1
  buf.writeBigUInt64LE(sizeUsd, off); off += 8
  buf.writeUInt16LE(leverage, off); off += 2
  buf.writeBigInt64LE(entryPrice, off); off += 8
  buf.writeBigInt64LE(exitPrice, off); off += 8
  buf.writeBigInt64LE(pnl, off); off += 8
  buf.writeInt32LE(pnlPercent, off); off += 4
  buf.writeBigUInt64LE(feePaid, off); off += 8
  buf.writeBigInt64LE(timestamp, off); off += 8
  buf.writeBigInt64LE(fundingPaid, off)
  return buf
}

/**
 * Build an OLD-format PositionClosed buffer (no assetId, no fundingPaid).
 * Total: 8+32+1+1+8+2+8+8+8+4+8+8 = 96
 */
export function buildOldPositionClosedBuffer(
  overrides: Omit<PositionClosedFields, 'assetId' | 'fundingPaid'> = {},
): Buffer {
  const disc = computeDiscriminator('PositionClosed')
  const user = overrides.user ?? TEST_USER_PUBKEY.toBuffer()
  const nonce = overrides.nonce ?? 1
  const side = overrides.side ?? 0
  const sizeUsd = overrides.sizeUsd ?? 5_000_000n
  const leverage = overrides.leverage ?? 100
  const entryPrice = overrides.entryPrice ?? 15_000_000_000n
  const exitPrice = overrides.exitPrice ?? 15_500_000_000n
  const pnl = overrides.pnl ?? 250_000n
  const pnlPercent = overrides.pnlPercent ?? 5000
  const feePaid = overrides.feePaid ?? 2500n
  const timestamp = overrides.timestamp ?? 1_700_001_000n

  const buf = Buffer.alloc(96)
  let off = 0
  disc.copy(buf, off); off += 8
  user.copy(buf, off); off += 32
  buf.writeUInt8(nonce, off); off += 1
  buf.writeUInt8(side, off); off += 1
  buf.writeBigUInt64LE(sizeUsd, off); off += 8
  buf.writeUInt16LE(leverage, off); off += 2
  buf.writeBigInt64LE(entryPrice, off); off += 8
  buf.writeBigInt64LE(exitPrice, off); off += 8
  buf.writeBigInt64LE(pnl, off); off += 8
  buf.writeInt32LE(pnlPercent, off); off += 4
  buf.writeBigUInt64LE(feePaid, off); off += 8
  buf.writeBigInt64LE(timestamp, off)
  return buf
}

/**
 * Build a new-format PositionClosed WITHOUT trailing fundingPaid.
 * Total: 98 bytes (new format minus the trailing 8-byte field).
 */
export function buildNewPositionClosedBufferNoFunding(
  overrides: Omit<PositionClosedFields, 'fundingPaid'> = {},
): Buffer {
  const full = buildNewPositionClosedBuffer({ ...overrides, fundingPaid: 0n })
  return full.subarray(0, 98)
}

// ---------------------------------------------------------------------------
// PositionLiquidated buffer builders
// ---------------------------------------------------------------------------

export interface PositionLiquidatedFields {
  user?: Buffer
  nonce?: number
  assetId?: number
  liquidator?: Buffer
  side?: number
  sizeUsd?: bigint
  leverage?: number
  entryPrice?: bigint
  liquidationPrice?: bigint
  collateralSeized?: bigint
  liquidatorReward?: bigint
  timestamp?: bigint
}

/**
 * Build a NEW-format PositionLiquidated buffer (with assetId).
 * Total: 8+32+1+2+32+1+8+2+8+8+8+8+8 = 126
 */
export function buildNewPositionLiquidatedBuffer(
  overrides: PositionLiquidatedFields = {},
): Buffer {
  const disc = computeDiscriminator('PositionLiquidated')
  const user = overrides.user ?? TEST_USER_PUBKEY.toBuffer()
  const nonce = overrides.nonce ?? 1
  const assetId = overrides.assetId ?? 0
  const liquidator = overrides.liquidator ?? TEST_LIQUIDATOR_PUBKEY.toBuffer()
  const side = overrides.side ?? 0
  const sizeUsd = overrides.sizeUsd ?? 10_000_000n
  const leverage = overrides.leverage ?? 1000
  const entryPrice = overrides.entryPrice ?? 15_000_000_000n
  const liquidationPrice = overrides.liquidationPrice ?? 14_985_000_000n
  const collateralSeized = overrides.collateralSeized ?? 10_000n
  const liquidatorReward = overrides.liquidatorReward ?? 500n
  const timestamp = overrides.timestamp ?? 1_700_002_000n

  const buf = Buffer.alloc(126)
  let off = 0
  disc.copy(buf, off); off += 8
  user.copy(buf, off); off += 32
  buf.writeUInt8(nonce, off); off += 1
  buf.writeUInt16LE(assetId, off); off += 2
  liquidator.copy(buf, off); off += 32
  buf.writeUInt8(side, off); off += 1
  buf.writeBigUInt64LE(sizeUsd, off); off += 8
  buf.writeUInt16LE(leverage, off); off += 2
  buf.writeBigInt64LE(entryPrice, off); off += 8
  buf.writeBigInt64LE(liquidationPrice, off); off += 8
  buf.writeBigUInt64LE(collateralSeized, off); off += 8
  buf.writeBigUInt64LE(liquidatorReward, off); off += 8
  buf.writeBigInt64LE(timestamp, off)
  return buf
}

/**
 * Build an OLD-format PositionLiquidated buffer (no assetId).
 * Total: 8+32+1+32+1+8+2+8+8+8+8+8 = 124
 */
export function buildOldPositionLiquidatedBuffer(
  overrides: Omit<PositionLiquidatedFields, 'assetId'> = {},
): Buffer {
  const disc = computeDiscriminator('PositionLiquidated')
  const user = overrides.user ?? TEST_USER_PUBKEY.toBuffer()
  const nonce = overrides.nonce ?? 1
  const liquidator = overrides.liquidator ?? TEST_LIQUIDATOR_PUBKEY.toBuffer()
  const side = overrides.side ?? 0
  const sizeUsd = overrides.sizeUsd ?? 10_000_000n
  const leverage = overrides.leverage ?? 1000
  const entryPrice = overrides.entryPrice ?? 15_000_000_000n
  const liquidationPrice = overrides.liquidationPrice ?? 14_985_000_000n
  const collateralSeized = overrides.collateralSeized ?? 10_000n
  const liquidatorReward = overrides.liquidatorReward ?? 500n
  const timestamp = overrides.timestamp ?? 1_700_002_000n

  const buf = Buffer.alloc(124)
  let off = 0
  disc.copy(buf, off); off += 8
  user.copy(buf, off); off += 32
  buf.writeUInt8(nonce, off); off += 1
  liquidator.copy(buf, off); off += 32
  buf.writeUInt8(side, off); off += 1
  buf.writeBigUInt64LE(sizeUsd, off); off += 8
  buf.writeUInt16LE(leverage, off); off += 2
  buf.writeBigInt64LE(entryPrice, off); off += 8
  buf.writeBigInt64LE(liquidationPrice, off); off += 8
  buf.writeBigUInt64LE(collateralSeized, off); off += 8
  buf.writeBigUInt64LE(liquidatorReward, off); off += 8
  buf.writeBigInt64LE(timestamp, off)
  return buf
}

// ---------------------------------------------------------------------------
// Log line helpers
// ---------------------------------------------------------------------------

export function wrapAsLog(buf: Buffer): string {
  return `Program data: ${buf.toString('base64')}`
}

// ---------------------------------------------------------------------------
// LpPool buffer builder (for pool-stats-cache tests)
// ---------------------------------------------------------------------------

export interface LpPoolFields {
  totalLiquidity?: bigint
  totalShares?: bigint
  unrealizedPnl?: bigint
  pendingFees?: bigint
  cumulativeLpFees?: bigint
  openPositions?: number
  totalVolumeUsd?: bigint // u128, we just write low 8 bytes
  reservedLiquidity?: bigint
  pendingTreasuryFees?: bigint
  pendingInsuranceFees?: bigint
  bump?: number
}

/**
 * Build a mock LpPool account data buffer.
 * Layout: discriminator(8) + total_liquidity(8) + total_shares(8) + unrealized_pnl(8) +
 *         pending_fees(8) + cumulative_lp_fees(8) + open_positions(4) + total_volume_usd(16) +
 *         reserved_liquidity(8) + pending_treasury_fees(8) + pending_insurance_fees(8) +
 *         bump(1) + _reserved(40)
 * Total: 8 + 8+8+8+8+8+4+16+8+8+8+1+40 = 133
 */
export function buildLpPoolBuffer(overrides: LpPoolFields = {}): Buffer {
  const totalLiquidity = overrides.totalLiquidity ?? 20_000_000_000n // 20 SOL
  const totalShares = overrides.totalShares ?? 20_000_000_000n
  const unrealizedPnl = overrides.unrealizedPnl ?? 0n
  const pendingFees = overrides.pendingFees ?? 0n
  const cumulativeLpFees = overrides.cumulativeLpFees ?? 0n
  const openPositions = overrides.openPositions ?? 5
  const totalVolumeUsd = overrides.totalVolumeUsd ?? 0n
  const reservedLiquidity = overrides.reservedLiquidity ?? 0n
  const pendingTreasuryFees = overrides.pendingTreasuryFees ?? 0n
  const pendingInsuranceFees = overrides.pendingInsuranceFees ?? 0n
  const bump = overrides.bump ?? 255

  const buf = Buffer.alloc(133)
  let off = 8 // skip discriminator
  buf.writeBigUInt64LE(totalLiquidity, off); off += 8
  buf.writeBigUInt64LE(totalShares, off); off += 8
  buf.writeBigInt64LE(unrealizedPnl, off); off += 8
  buf.writeBigUInt64LE(pendingFees, off); off += 8
  buf.writeBigUInt64LE(cumulativeLpFees, off); off += 8
  buf.writeUInt32LE(openPositions, off); off += 4
  // u128 total_volume_usd — write low 8 bytes, high 8 bytes = 0
  buf.writeBigUInt64LE(totalVolumeUsd, off); off += 16
  buf.writeBigUInt64LE(reservedLiquidity, off); off += 8
  buf.writeBigUInt64LE(pendingTreasuryFees, off); off += 8
  buf.writeBigUInt64LE(pendingInsuranceFees, off); off += 8
  buf.writeUInt8(bump, off)
  return buf
}

// ---------------------------------------------------------------------------
// AssetReservation buffer builder (for funding-rate-cache tests)
// ---------------------------------------------------------------------------

export interface AssetReservationFields {
  assetId?: number
  reservedLiquidity?: bigint
  openPositions?: number
  totalVolumeUsd?: bigint
  bump?: number
  longExposure?: bigint
  shortExposure?: bigint
  cumulativeFundingIndex?: bigint
  lastFundingUpdate?: bigint
}

/**
 * Build a mock AssetReservation account buffer.
 * Layout (after 8-byte disc): asset_id(2) + reserved_liquidity(8) + open_positions(4) +
 *   total_volume_usd(16) + bump(1) + long_exposure(8) + short_exposure(8) +
 *   cumulative_funding_index(8) + last_funding_update(8) = 63
 * Total with disc: 71
 */
export function buildAssetReservationBuffer(
  overrides: AssetReservationFields = {},
): Buffer {
  const assetId = overrides.assetId ?? 0
  const reservedLiquidity = overrides.reservedLiquidity ?? 0n
  const openPositions = overrides.openPositions ?? 0
  const totalVolumeUsd = overrides.totalVolumeUsd ?? 0n
  const bump = overrides.bump ?? 255
  const longExposure = overrides.longExposure ?? 0n
  const shortExposure = overrides.shortExposure ?? 0n
  const cumulativeFundingIndex = overrides.cumulativeFundingIndex ?? 0n
  const lastFundingUpdate = overrides.lastFundingUpdate ?? 0n

  const buf = Buffer.alloc(71)
  let off = 8 // skip discriminator
  buf.writeUInt16LE(assetId, off); off += 2
  buf.writeBigUInt64LE(reservedLiquidity, off); off += 8
  buf.writeUInt32LE(openPositions, off); off += 4
  // u128 total_volume_usd — write low 8 bytes, high 8 zeros
  buf.writeBigUInt64LE(totalVolumeUsd, off); off += 16
  buf.writeUInt8(bump, off); off += 1
  buf.writeBigUInt64LE(longExposure, off); off += 8
  buf.writeBigUInt64LE(shortExposure, off); off += 8
  buf.writeBigInt64LE(cumulativeFundingIndex, off); off += 8
  buf.writeBigInt64LE(lastFundingUpdate, off)
  return buf
}

// ---------------------------------------------------------------------------
// AssetConfig buffer builder (for asset-cache tests)
// ---------------------------------------------------------------------------

export interface AssetConfigFields {
  assetId?: number
  feedId?: Buffer // 32 bytes
  symbol?: string // up to 8 chars
  name?: string   // up to 32 chars
  category?: number
  isEnabled?: boolean
  maxExposureBps?: number
  tradingFeeBpsOverride?: number
  maxLeverage?: number
  maxConfidenceBps?: number
  hasMarketHours?: boolean
  openHour?: number
  closeHour?: number
  tradingDays?: number
  createdAt?: bigint
  updatedAt?: bigint
  bump?: number
  spreadBpsOverride?: number
}

/**
 * Build a mock AssetConfig account buffer.
 * Total: 8 (disc) + 2+32+8+32+1+1+2+2+2+2+4+8+8+1+32 = 145
 * But after bump, we need spread_bps_override(2) + last_fee_adjustment(8) + _reserved(22).
 * Let's allocate the actual on-chain size: 8 + 137 + 32 extra = 177 (generous).
 * Actually: disc(8) + data_before_reserved(2+32+8+32+1+1+2+2+2+2+4+8+8+1) = 8+105 = 113
 *   then spread_bps_override(2) + last_fee_adjustment(8) + remaining reserved
 */
export function buildAssetConfigBuffer(
  overrides: AssetConfigFields = {},
): Buffer {
  const assetId = overrides.assetId ?? 0
  const feedId = overrides.feedId ?? Buffer.alloc(32, 0xab)
  const symbolStr = overrides.symbol ?? 'SOL'
  const nameStr = overrides.name ?? 'Solana'
  const category = overrides.category ?? 0
  const isEnabled = overrides.isEnabled ?? true
  const maxExposureBps = overrides.maxExposureBps ?? 2000
  const tradingFeeBpsOverride = overrides.tradingFeeBpsOverride ?? 0
  const maxLeverage = overrides.maxLeverage ?? 1000
  const maxConfidenceBps = overrides.maxConfidenceBps ?? 100
  const hasMarketHours = overrides.hasMarketHours ?? false
  const openHour = overrides.openHour ?? 0
  const closeHour = overrides.closeHour ?? 0
  const tradingDays = overrides.tradingDays ?? 0
  const createdAt = overrides.createdAt ?? 1_700_000_000n
  const updatedAt = overrides.updatedAt ?? 1_700_000_000n
  const bump = overrides.bump ?? 255
  const spreadBpsOverride = overrides.spreadBpsOverride ?? 0

  // Allocate enough: 8 (disc) + 137 (ASSET_CONFIG_DATA_SIZE) + 32 (extra for spread, last_fee_adj, reserved)
  const buf = Buffer.alloc(8 + 137 + 32)
  let off = 8 // skip discriminator

  buf.writeUInt16LE(assetId, off); off += 2
  feedId.copy(buf, off); off += 32

  // symbol (8 bytes, null-padded)
  const symBuf = Buffer.alloc(8)
  Buffer.from(symbolStr, 'utf-8').copy(symBuf)
  symBuf.copy(buf, off); off += 8

  // name (32 bytes, null-padded)
  const nameBuf = Buffer.alloc(32)
  Buffer.from(nameStr, 'utf-8').copy(nameBuf)
  nameBuf.copy(buf, off); off += 32

  buf.writeUInt8(category, off); off += 1
  buf.writeUInt8(isEnabled ? 1 : 0, off); off += 1
  buf.writeUInt16LE(maxExposureBps, off); off += 2
  buf.writeUInt16LE(tradingFeeBpsOverride, off); off += 2
  buf.writeUInt16LE(maxLeverage, off); off += 2
  buf.writeUInt16LE(maxConfidenceBps, off); off += 2
  buf.writeUInt8(hasMarketHours ? 1 : 0, off); off += 1
  buf.writeUInt8(openHour, off); off += 1
  buf.writeUInt8(closeHour, off); off += 1
  buf.writeUInt8(tradingDays, off); off += 1
  buf.writeBigInt64LE(createdAt, off); off += 8
  buf.writeBigInt64LE(updatedAt, off); off += 8
  buf.writeUInt8(bump, off); off += 1
  // spread_bps_override (from _reserved space in the original struct)
  buf.writeUInt16LE(spreadBpsOverride, off)

  return buf
}

// ---------------------------------------------------------------------------
// AssetRegistry buffer builder
// ---------------------------------------------------------------------------

export function buildAssetRegistryBuffer(
  totalAssets: number,
  nextAssetId: number,
  enabledAssets: number,
): Buffer {
  // disc(8) + total_assets(2) + next_asset_id(2) + enabled_assets(2) + bump(1) + _reserved(64)
  const buf = Buffer.alloc(8 + 71)
  let off = 8
  buf.writeUInt16LE(totalAssets, off); off += 2
  buf.writeUInt16LE(nextAssetId, off); off += 2
  buf.writeUInt16LE(enabledAssets, off)
  return buf
}

// ---------------------------------------------------------------------------
// Mock Prisma client factory
// ---------------------------------------------------------------------------

export function createMockPrisma() {
  return {
    position: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'pos-1' }),
      update: vi.fn().mockResolvedValue({}),
      count: vi.fn().mockResolvedValue(0),
    },
    liquidationEvent: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'liq-1' }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    user: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: 'user-1', walletAddress: TEST_USER_B58 }),
    },
    userStats: {
      findUnique: vi.fn().mockResolvedValue({
        userId: 'user-1',
        totalPnl: 0n,
        bestPnl: 0n,
        worstPnl: 0n,
        totalTrades: 0,
        winCount: 0,
        lossCount: 0,
        liquidationCount: 0,
        totalVolumeUsd: 0n,
        firstTradeAt: null,
        lastTradeAt: null,
      }),
      update: vi.fn().mockResolvedValue({}),
    },
    leaderboardCache: {
      findMany: vi.fn().mockResolvedValue([]),
      deleteMany: vi.fn().mockResolvedValue({}),
      createMany: vi.fn().mockResolvedValue({}),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn().mockImplementation(async (fn: any, _opts?: any) => {
      // If it's a callback (interactive transaction), call it with a mock tx
      // that mirrors the prisma client methods
      if (typeof fn === 'function') {
        // The callback receives a transaction client — reuse the same mock
        // but callers can override via setupStreakTest pattern
        return fn({
          userStats: {
            findUnique: vi.fn().mockResolvedValue({
              userId: 'user-1',
              currentStreak: 0,
              bestStreak: 0,
              streakStartedAt: null,
              bestPnl: 0n,
              worstPnl: 0n,
              firstTradeAt: null,
            }),
            update: vi.fn().mockResolvedValue({}),
          },
        })
      }
      // If it's an array of promises (batch transaction)
      if (Array.isArray(fn)) return Promise.all(fn)
      return fn
    }),
  }
}

// Need to import vi for the mock factory
import { vi } from 'vitest'

// ---------------------------------------------------------------------------
// Mock Connection factory
// ---------------------------------------------------------------------------

export function createMockConnection(accountInfoMap: Map<string, { data: Buffer } | null> = new Map()) {
  return {
    getAccountInfo: vi.fn().mockImplementation(async (pubkey: PublicKey) => {
      return accountInfoMap.get(pubkey.toBase58()) ?? null
    }),
    getMultipleAccountsInfo: vi.fn().mockImplementation(async (pubkeys: PublicKey[]) => {
      return pubkeys.map((pk) => accountInfoMap.get(pk.toBase58()) ?? null)
    }),
    getTransaction: vi.fn().mockResolvedValue(null),
    onLogs: vi.fn().mockReturnValue(0),
    removeOnLogsListener: vi.fn(),
  }
}

// ---------------------------------------------------------------------------
// Config PDA buffer builder (for pool-stats spread and funding rate)
// ---------------------------------------------------------------------------

/**
 * Build a Config PDA buffer large enough to include spread_bps at offset 157
 * and max_funding_rate_bps at offset 169.
 */
export function buildConfigBuffer(
  spreadBps: number = 10,
  maxFundingRateBps: number = 10,
): Buffer {
  const buf = Buffer.alloc(200)
  buf.writeUInt16LE(spreadBps, 157)
  buf.writeUInt16LE(maxFundingRateBps, 169)
  return buf
}
