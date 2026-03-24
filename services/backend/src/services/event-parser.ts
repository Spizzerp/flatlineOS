import { createHash } from 'crypto'
import { PublicKey } from '@solana/web3.js'

// --- Event types ---

export interface PositionOpenedEvent {
  user: string
  nonce: number
  assetId: number
  side: number // 0 = long, 1 = short
  sizeUsd: bigint
  leverage: number
  entryPrice: bigint
  liquidationPrice: bigint
  collateral: bigint
  timestamp: bigint
  // Phase 2: append-only (0 if old format)
  effectiveFeeBps: number
}

export interface PositionClosedEvent {
  user: string
  nonce: number
  assetId: number
  side: number
  sizeUsd: bigint
  leverage: number
  entryPrice: bigint
  exitPrice: bigint
  pnl: bigint
  pnlPercent: number
  feePaid: bigint
  timestamp: bigint
  // Phase 3: append-only (0 if old format)
  fundingPaid: bigint
}

export interface PositionLiquidatedEvent {
  user: string
  nonce: number
  assetId: number
  liquidator: string
  side: number
  sizeUsd: bigint
  leverage: number
  entryPrice: bigint
  liquidationPrice: bigint
  collateralSeized: bigint
  liquidatorReward: bigint
  timestamp: bigint
}

export type ParsedEvent =
  | { type: 'PositionOpened'; data: PositionOpenedEvent }
  | { type: 'PositionClosed'; data: PositionClosedEvent }
  | { type: 'PositionLiquidated'; data: PositionLiquidatedEvent }

// --- Discriminator computation ---

function computeDiscriminator(eventName: string): Buffer {
  return createHash('sha256')
    .update(`event:${eventName}`)
    .digest()
    .subarray(0, 8)
}

const DISCRIMINATORS = {
  PositionOpened: computeDiscriminator('PositionOpened'),
  PositionClosed: computeDiscriminator('PositionClosed'),
  PositionLiquidated: computeDiscriminator('PositionLiquidated'),
}

// --- Binary deserialization helpers ---

function readPublicKey(buf: Buffer, offset: number): string {
  return new PublicKey(buf.subarray(offset, offset + 32)).toBase58()
}

function readU8(buf: Buffer, offset: number): number {
  return buf.readUInt8(offset)
}

function readU16LE(buf: Buffer, offset: number): number {
  return buf.readUInt16LE(offset)
}

function readI32LE(buf: Buffer, offset: number): number {
  return buf.readInt32LE(offset)
}

function readU64LE(buf: Buffer, offset: number): bigint {
  return buf.readBigUInt64LE(offset)
}

function readI64LE(buf: Buffer, offset: number): bigint {
  return buf.readBigInt64LE(offset)
}

// --- Event parsers ---

// Old format sizes (without asset_id or append-only fields)
const OLD_POSITION_OPENED_SIZE = 8 + 32 + 1 + 1 + 8 + 2 + 8 + 8 + 8 + 8 // = 84
// New format: + asset_id(2) + effective_fee_bps(2) = 88
const NEW_POSITION_OPENED_SIZE = 8 + 32 + 1 + 2 + 1 + 8 + 2 + 8 + 8 + 8 + 8 + 2 // = 88

function parsePositionOpened(buf: Buffer): PositionOpenedEvent {
  // Current layout after 8-byte discriminator:
  // user(32) nonce(1) asset_id(2) side(1) sizeUsd(8) leverage(2) entryPrice(8) liquidationPrice(8) collateral(8) timestamp(8) [effective_fee_bps(2)]
  let off = 8

  if (buf.length <= OLD_POSITION_OPENED_SIZE) {
    // Old format (no asset_id, no effective_fee_bps)
    const user = readPublicKey(buf, off); off += 32
    const nonce = readU8(buf, off); off += 1
    const side = readU8(buf, off); off += 1
    const sizeUsd = readU64LE(buf, off); off += 8
    const leverage = readU16LE(buf, off); off += 2
    const entryPrice = readI64LE(buf, off); off += 8
    const liquidationPrice = readI64LE(buf, off); off += 8
    const collateral = readU64LE(buf, off); off += 8
    const timestamp = readI64LE(buf, off)
    return { user, nonce, assetId: 0, side, sizeUsd, leverage, entryPrice, liquidationPrice, collateral, timestamp, effectiveFeeBps: 0 }
  }

  // New format with asset_id and effective_fee_bps
  const user = readPublicKey(buf, off); off += 32
  const nonce = readU8(buf, off); off += 1
  const assetId = readU16LE(buf, off); off += 2
  const side = readU8(buf, off); off += 1
  const sizeUsd = readU64LE(buf, off); off += 8
  const leverage = readU16LE(buf, off); off += 2
  const entryPrice = readI64LE(buf, off); off += 8
  const liquidationPrice = readI64LE(buf, off); off += 8
  const collateral = readU64LE(buf, off); off += 8
  const timestamp = readI64LE(buf, off); off += 8

  // Append-only: effective_fee_bps (Phase 2)
  const effectiveFeeBps = off + 2 <= buf.length ? readU16LE(buf, off) : 0

  return { user, nonce, assetId, side, sizeUsd, leverage, entryPrice, liquidationPrice, collateral, timestamp, effectiveFeeBps }
}

// Old format size (no asset_id, no funding_paid)
const OLD_POSITION_CLOSED_SIZE = 8 + 32 + 1 + 1 + 8 + 2 + 8 + 8 + 8 + 4 + 8 + 8 // = 96

function parsePositionClosed(buf: Buffer): PositionClosedEvent {
  // Current layout after 8-byte discriminator:
  // user(32) nonce(1) asset_id(2) side(1) sizeUsd(8) leverage(2) entryPrice(8) exitPrice(8) pnl(8) pnlPercent(4) feePaid(8) timestamp(8) [funding_paid(8)]
  let off = 8

  if (buf.length <= OLD_POSITION_CLOSED_SIZE) {
    // Old format (no asset_id, no funding_paid)
    const user = readPublicKey(buf, off); off += 32
    const nonce = readU8(buf, off); off += 1
    const side = readU8(buf, off); off += 1
    const sizeUsd = readU64LE(buf, off); off += 8
    const leverage = readU16LE(buf, off); off += 2
    const entryPrice = readI64LE(buf, off); off += 8
    const exitPrice = readI64LE(buf, off); off += 8
    const pnl = readI64LE(buf, off); off += 8
    const pnlPercent = readI32LE(buf, off); off += 4
    const feePaid = readU64LE(buf, off); off += 8
    const timestamp = readI64LE(buf, off)
    return { user, nonce, assetId: 0, side, sizeUsd, leverage, entryPrice, exitPrice, pnl, pnlPercent, feePaid, timestamp, fundingPaid: 0n }
  }

  // New format with asset_id and funding_paid
  const user = readPublicKey(buf, off); off += 32
  const nonce = readU8(buf, off); off += 1
  const assetId = readU16LE(buf, off); off += 2
  const side = readU8(buf, off); off += 1
  const sizeUsd = readU64LE(buf, off); off += 8
  const leverage = readU16LE(buf, off); off += 2
  const entryPrice = readI64LE(buf, off); off += 8
  const exitPrice = readI64LE(buf, off); off += 8
  const pnl = readI64LE(buf, off); off += 8
  const pnlPercent = readI32LE(buf, off); off += 4
  const feePaid = readU64LE(buf, off); off += 8
  const timestamp = readI64LE(buf, off); off += 8

  // Append-only: funding_paid (Phase 3)
  const fundingPaid = off + 8 <= buf.length ? readI64LE(buf, off) : 0n

  return { user, nonce, assetId, side, sizeUsd, leverage, entryPrice, exitPrice, pnl, pnlPercent, feePaid, timestamp, fundingPaid }
}

// Old format size (no asset_id)
const OLD_POSITION_LIQUIDATED_SIZE = 8 + 32 + 1 + 32 + 1 + 8 + 2 + 8 + 8 + 8 + 8 + 8 // = 124

function parsePositionLiquidated(buf: Buffer): PositionLiquidatedEvent {
  // Current layout after 8-byte discriminator:
  // user(32) nonce(1) asset_id(2) liquidator(32) side(1) sizeUsd(8) leverage(2) entryPrice(8) liquidationPrice(8) collateralSeized(8) liquidatorReward(8) timestamp(8)
  let off = 8

  if (buf.length <= OLD_POSITION_LIQUIDATED_SIZE) {
    // Old format (no asset_id)
    const user = readPublicKey(buf, off); off += 32
    const nonce = readU8(buf, off); off += 1
    const liquidator = readPublicKey(buf, off); off += 32
    const side = readU8(buf, off); off += 1
    const sizeUsd = readU64LE(buf, off); off += 8
    const leverage = readU16LE(buf, off); off += 2
    const entryPrice = readI64LE(buf, off); off += 8
    const liquidationPrice = readI64LE(buf, off); off += 8
    const collateralSeized = readU64LE(buf, off); off += 8
    const liquidatorReward = readU64LE(buf, off); off += 8
    const timestamp = readI64LE(buf, off)
    return { user, nonce, assetId: 0, liquidator, side, sizeUsd, leverage, entryPrice, liquidationPrice, collateralSeized, liquidatorReward, timestamp }
  }

  // New format with asset_id
  const user = readPublicKey(buf, off); off += 32
  const nonce = readU8(buf, off); off += 1
  const assetId = readU16LE(buf, off); off += 2
  const liquidator = readPublicKey(buf, off); off += 32
  const side = readU8(buf, off); off += 1
  const sizeUsd = readU64LE(buf, off); off += 8
  const leverage = readU16LE(buf, off); off += 2
  const entryPrice = readI64LE(buf, off); off += 8
  const liquidationPrice = readI64LE(buf, off); off += 8
  const collateralSeized = readU64LE(buf, off); off += 8
  const liquidatorReward = readU64LE(buf, off); off += 8
  const timestamp = readI64LE(buf, off)
  return { user, nonce, assetId, liquidator, side, sizeUsd, leverage, entryPrice, liquidationPrice, collateralSeized, liquidatorReward, timestamp }
}

// --- Main export ---

/**
 * Parse Anchor events from Solana transaction log messages.
 * Looks for "Program data:" lines, base64-decodes, matches discriminator, deserializes.
 */
export function parseEventsFromLogs(logs: string[]): ParsedEvent[] {
  const events: ParsedEvent[] = []

  for (const log of logs) {
    if (!log.includes('Program data:')) continue

    const base64Data = log.split('Program data: ')[1]
    if (!base64Data) continue

    const data = Buffer.from(base64Data, 'base64')
    if (data.length < 8) continue

    const disc = data.subarray(0, 8)

    if (disc.equals(DISCRIMINATORS.PositionOpened)) {
      events.push({ type: 'PositionOpened', data: parsePositionOpened(data) })
    } else if (disc.equals(DISCRIMINATORS.PositionClosed)) {
      events.push({ type: 'PositionClosed', data: parsePositionClosed(data) })
    } else if (disc.equals(DISCRIMINATORS.PositionLiquidated)) {
      events.push({ type: 'PositionLiquidated', data: parsePositionLiquidated(data) })
    }
    // Ignore unrecognized events (LpDeposit, LpWithdraw, ConfigUpdated, etc.)
  }

  return events
}
