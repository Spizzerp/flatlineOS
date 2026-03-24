import { describe, it, expect } from 'vitest'
import { z } from 'zod'

// ---------------------------------------------------------------------------
// We test the Zod schemas in isolation — they're the validation boundary.
// The schemas are defined inline in pyth.ts. We re-define them identically
// here so we can test without spinning up Fastify.
// ---------------------------------------------------------------------------

const buildTransactionSchema = z.object({
  action: z.enum(['open', 'close']),
  userPublicKey: z.string().min(32).max(64),
  assetId: z.number().int().min(0).max(65535).optional().default(0),
  side: z.enum(['long', 'short']).optional(),
  size: z.enum(['$1', '$5', '$10']).optional(),
  leverage: z.union([z.literal(100), z.literal(500), z.literal(1000)]).optional(),
  nonce: z.number().int().min(0).max(255).optional(),
})

const buildLiquidationSchema = z.object({
  liquidatorPublicKey: z.string().min(32).max(64),
  positionOwner: z.string().min(32).max(64),
  nonce: z.number().int().min(0).max(255),
  assetId: z.number().int().min(0).max(65535).optional().default(0),
})

const buildDegenSchema = z.object({
  action: z.enum(['open', 'close']),
  userPublicKey: z.string().min(32).max(64),
  positions: z.array(z.object({
    assetId: z.number().int().min(0).max(65535),
    side: z.enum(['long', 'short']),
    size: z.enum(['$1', '$5', '$10']).optional(),
    leverage: z.union([z.literal(100), z.literal(500), z.literal(1000)]).optional(),
    nonce: z.number().int().min(0).max(255),
  })).min(1).max(3),
})

// ---------------------------------------------------------------------------
// buildTransactionSchema
// ---------------------------------------------------------------------------

describe('buildTransactionSchema', () => {
  it('accepts valid open request', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      side: 'long',
      size: '$5',
      leverage: 500,
      nonce: 0,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.action).toBe('open')
      expect(result.data.assetId).toBe(0) // default
    }
  })

  it('accepts valid close request (minimal fields)', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'close',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      nonce: 3,
    })
    expect(result.success).toBe(true)
  })

  it('rejects invalid action', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'liquidate',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
    })
    expect(result.success).toBe(false)
  })

  it('rejects too-short public key', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: 'short',
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid leverage tier', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      leverage: 200,
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid size tier', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      size: '$100',
    })
    expect(result.success).toBe(false)
  })

  it('rejects nonce > 255', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      nonce: 256,
    })
    expect(result.success).toBe(false)
  })

  it('rejects negative nonce', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      nonce: -1,
    })
    expect(result.success).toBe(false)
  })

  it('accepts assetId in valid range', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      assetId: 65535,
    })
    expect(result.success).toBe(true)
  })

  it('rejects assetId > 65535', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      assetId: 70000,
    })
    expect(result.success).toBe(false)
  })

  it('defaults assetId to 0 when not provided', () => {
    const result = buildTransactionSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.assetId).toBe(0)
    }
  })

  it('accepts all valid leverage tiers', () => {
    for (const lev of [100, 500, 1000]) {
      const result = buildTransactionSchema.safeParse({
        action: 'open',
        userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
        leverage: lev,
      })
      expect(result.success).toBe(true)
    }
  })

  it('accepts all valid size tiers', () => {
    for (const size of ['$1', '$5', '$10']) {
      const result = buildTransactionSchema.safeParse({
        action: 'open',
        userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
        size,
      })
      expect(result.success).toBe(true)
    }
  })
})

// ---------------------------------------------------------------------------
// buildLiquidationSchema
// ---------------------------------------------------------------------------

describe('buildLiquidationSchema', () => {
  it('accepts valid liquidation request', () => {
    const result = buildLiquidationSchema.safeParse({
      liquidatorPublicKey: '4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4',
      positionOwner: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      nonce: 0,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.assetId).toBe(0)
    }
  })

  it('accepts liquidation with explicit assetId', () => {
    const result = buildLiquidationSchema.safeParse({
      liquidatorPublicKey: '4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4',
      positionOwner: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      nonce: 5,
      assetId: 3,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.assetId).toBe(3)
    }
  })

  it('rejects missing nonce', () => {
    const result = buildLiquidationSchema.safeParse({
      liquidatorPublicKey: '4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4',
      positionOwner: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
    })
    expect(result.success).toBe(false)
  })

  it('rejects missing positionOwner', () => {
    const result = buildLiquidationSchema.safeParse({
      liquidatorPublicKey: '4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4',
      nonce: 0,
    })
    expect(result.success).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// buildDegenSchema
// ---------------------------------------------------------------------------

describe('buildDegenSchema', () => {
  it('accepts valid batch open with 1-3 positions', () => {
    const result = buildDegenSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      positions: [
        { assetId: 0, side: 'long', size: '$1', leverage: 100, nonce: 0 },
        { assetId: 1, side: 'short', size: '$5', leverage: 500, nonce: 1 },
      ],
    })
    expect(result.success).toBe(true)
  })

  it('rejects empty positions array', () => {
    const result = buildDegenSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      positions: [],
    })
    expect(result.success).toBe(false)
  })

  it('rejects more than 3 positions', () => {
    const result = buildDegenSchema.safeParse({
      action: 'open',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      positions: [
        { assetId: 0, side: 'long', nonce: 0 },
        { assetId: 1, side: 'short', nonce: 1 },
        { assetId: 2, side: 'long', nonce: 2 },
        { assetId: 3, side: 'short', nonce: 3 },
      ],
    })
    expect(result.success).toBe(false)
  })

  it('accepts batch close', () => {
    const result = buildDegenSchema.safeParse({
      action: 'close',
      userPublicKey: '8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3',
      positions: [
        { assetId: 0, side: 'long', nonce: 0 },
      ],
    })
    expect(result.success).toBe(true)
  })
})
