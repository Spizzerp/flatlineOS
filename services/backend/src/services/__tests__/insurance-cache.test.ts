import { describe, it, expect } from 'vitest'
import { createHash } from 'crypto'

// We test the binary parsing logic by building known buffers
// and parsing them at the same offsets as production code.

const DISCRIMINATOR_SIZE = 8

function computeDiscriminator(name: string): Buffer {
  return createHash('sha256').update(`account:${name}`).digest().subarray(0, 8)
}

// ---------- InsuranceFund buffer builder ----------

interface InsuranceFundFields {
  totalDeposits?: bigint
  totalShares?: bigint
  cumulativeFeesReceived?: bigint
  bump?: number
}

function buildInsuranceFundBuffer(fields: InsuranceFundFields = {}): Buffer {
  const disc = computeDiscriminator('InsuranceFund')
  const buf = Buffer.alloc(8 + 8 + 8 + 8 + 1 + 48) // disc + 3*u64 + u8 + reserved
  disc.copy(buf, 0)
  let offset = 8
  buf.writeBigUInt64LE(fields.totalDeposits ?? 1_000_000_000n, offset); offset += 8
  buf.writeBigUInt64LE(fields.totalShares ?? 1_000_000n, offset); offset += 8
  buf.writeBigUInt64LE(fields.cumulativeFeesReceived ?? 50_000_000n, offset); offset += 8
  buf.writeUInt8(fields.bump ?? 255, offset)
  return buf
}

function parseInsuranceFundManual(data: Buffer) {
  let offset = DISCRIMINATOR_SIZE
  const totalDeposits = data.readBigUInt64LE(offset); offset += 8
  const totalShares = data.readBigUInt64LE(offset); offset += 8
  const cumulativeFeesReceived = data.readBigUInt64LE(offset)
  let sharePrice = 1.0
  if (totalShares > 0n) {
    sharePrice = Number(totalDeposits) / Number(totalShares)
  }
  let feeRatio = 0
  if (totalDeposits > 0n) {
    feeRatio = Number(cumulativeFeesReceived) / Number(totalDeposits) * 100
  }
  return { totalDeposits, totalShares, cumulativeFeesReceived, sharePrice, feeRatio }
}

// ---------- InsuranceShare buffer builder ----------

interface InsuranceShareFields {
  owner?: Buffer
  shares?: bigint
  lastDeposit?: bigint
  cumulativeDeposits?: bigint
  cumulativeWithdrawals?: bigint
  bump?: number
}

function buildInsuranceShareBuffer(fields: InsuranceShareFields = {}): Buffer {
  const disc = computeDiscriminator('InsuranceShare')
  const buf = Buffer.alloc(8 + 32 + 8 + 8 + 8 + 8 + 1 + 32)
  disc.copy(buf, 0)
  let offset = 8
  const owner = fields.owner ?? Buffer.alloc(32, 1)
  owner.copy(buf, offset); offset += 32
  buf.writeBigUInt64LE(fields.shares ?? 500_000n, offset); offset += 8
  buf.writeBigInt64LE(fields.lastDeposit ?? 1700000000n, offset); offset += 8
  buf.writeBigUInt64LE(fields.cumulativeDeposits ?? 1_000_000_000n, offset); offset += 8
  buf.writeBigUInt64LE(fields.cumulativeWithdrawals ?? 0n, offset); offset += 8
  buf.writeUInt8(fields.bump ?? 254, offset)
  return buf
}

function parseInsuranceShareManual(data: Buffer) {
  let offset = DISCRIMINATOR_SIZE
  const owner = data.subarray(offset, offset + 32); offset += 32
  const shares = data.readBigUInt64LE(offset); offset += 8
  const lastDeposit = data.readBigInt64LE(offset); offset += 8
  const cumulativeDeposits = data.readBigUInt64LE(offset); offset += 8
  const cumulativeWithdrawals = data.readBigUInt64LE(offset); offset += 8
  const bump = data.readUInt8(offset)
  return { owner, shares, lastDeposit, cumulativeDeposits, cumulativeWithdrawals, bump }
}

describe('InsuranceFund binary parsing', () => {
  it('parses totalDeposits correctly', () => {
    const buf = buildInsuranceFundBuffer({ totalDeposits: 5_000_000_000n })
    const parsed = parseInsuranceFundManual(buf)
    expect(parsed.totalDeposits).toBe(5_000_000_000n)
  })

  it('parses totalShares correctly', () => {
    const buf = buildInsuranceFundBuffer({ totalShares: 2_000_000n })
    const parsed = parseInsuranceFundManual(buf)
    expect(parsed.totalShares).toBe(2_000_000n)
  })

  it('computes share price correctly', () => {
    const buf = buildInsuranceFundBuffer({ totalDeposits: 2_000_000_000n, totalShares: 1_000_000n })
    const parsed = parseInsuranceFundManual(buf)
    expect(parsed.sharePrice).toBe(2000)
  })

  it('defaults share price to 1.0 when totalShares is 0', () => {
    const buf = buildInsuranceFundBuffer({ totalDeposits: 0n, totalShares: 0n })
    const parsed = parseInsuranceFundManual(buf)
    expect(parsed.sharePrice).toBe(1.0)
  })

  it('computes fee ratio correctly', () => {
    const buf = buildInsuranceFundBuffer({ totalDeposits: 1_000_000_000n, cumulativeFeesReceived: 50_000_000n })
    const parsed = parseInsuranceFundManual(buf)
    expect(parsed.feeRatio).toBe(5) // 5%
  })

  it('fee ratio is 0 when totalDeposits is 0', () => {
    const buf = buildInsuranceFundBuffer({ totalDeposits: 0n, cumulativeFeesReceived: 0n })
    const parsed = parseInsuranceFundManual(buf)
    expect(parsed.feeRatio).toBe(0)
  })
})

describe('InsuranceShare binary parsing', () => {
  it('parses shares correctly', () => {
    const buf = buildInsuranceShareBuffer({ shares: 750_000n })
    const parsed = parseInsuranceShareManual(buf)
    expect(parsed.shares).toBe(750_000n)
  })

  it('parses lastDeposit correctly', () => {
    const buf = buildInsuranceShareBuffer({ lastDeposit: 1700000000n })
    const parsed = parseInsuranceShareManual(buf)
    expect(parsed.lastDeposit).toBe(1700000000n)
  })

  it('parses cumulative deposits and withdrawals', () => {
    const buf = buildInsuranceShareBuffer({
      cumulativeDeposits: 2_000_000_000n,
      cumulativeWithdrawals: 500_000_000n,
    })
    const parsed = parseInsuranceShareManual(buf)
    expect(parsed.cumulativeDeposits).toBe(2_000_000_000n)
    expect(parsed.cumulativeWithdrawals).toBe(500_000_000n)
  })

  it('calculates cooldown remaining correctly', () => {
    const lastDepositTimestamp = BigInt(Math.floor(Date.now() / 1000) - 3600) // 1 hour ago
    const buf = buildInsuranceShareBuffer({ lastDeposit: lastDepositTimestamp })
    const parsed = parseInsuranceShareManual(buf)
    const now = Math.floor(Date.now() / 1000)
    const cooldownEnd = Number(parsed.lastDeposit) + 86400
    const remaining = Math.max(0, cooldownEnd - now)
    // Should be ~23 hours (82800 +/- a few seconds)
    expect(remaining).toBeGreaterThan(82000)
    expect(remaining).toBeLessThan(83000)
  })
})
