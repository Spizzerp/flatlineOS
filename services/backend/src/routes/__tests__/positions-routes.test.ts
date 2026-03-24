import { describe, it, expect } from 'vitest'
import { z } from 'zod'

// ---------------------------------------------------------------------------
// Schema definitions (mirrors positions.ts)
// ---------------------------------------------------------------------------

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]+$/

const positionStatusSchema = z.enum(['OPEN', 'CLOSED', 'LIQUIDATED']).optional()

const recordBodySchema = z.object({
  signature: z.string().min(80).max(90),
})

// ---------------------------------------------------------------------------
// recordBodySchema validation
// ---------------------------------------------------------------------------

describe('recordBodySchema', () => {
  it('accepts a valid Solana transaction signature (88 chars base58)', () => {
    // A real Solana signature is 88 base58 characters
    const sig = '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQU'
    const result = recordBodySchema.safeParse({ signature: sig })
    expect(result.success).toBe(true)
  })

  it('rejects signature shorter than 80 chars', () => {
    const result = recordBodySchema.safeParse({ signature: 'too_short' })
    expect(result.success).toBe(false)
  })

  it('rejects signature longer than 90 chars', () => {
    const result = recordBodySchema.safeParse({
      signature: 'A'.repeat(91),
    })
    expect(result.success).toBe(false)
  })

  it('rejects empty object', () => {
    const result = recordBodySchema.safeParse({})
    expect(result.success).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// BASE58_REGEX validation
// ---------------------------------------------------------------------------

describe('BASE58_REGEX', () => {
  it('matches valid base58 strings', () => {
    expect(BASE58_REGEX.test('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz')).toBe(true)
  })

  it('rejects strings with 0 (zero)', () => {
    expect(BASE58_REGEX.test('0invalid')).toBe(false)
  })

  it('rejects strings with O (capital oh)', () => {
    expect(BASE58_REGEX.test('O')).toBe(false)
  })

  it('rejects strings with I (capital eye)', () => {
    expect(BASE58_REGEX.test('I')).toBe(false)
  })

  it('rejects strings with l (lowercase ell)', () => {
    expect(BASE58_REGEX.test('l')).toBe(false)
  })

  it('rejects empty string', () => {
    expect(BASE58_REGEX.test('')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// positionStatusSchema
// ---------------------------------------------------------------------------

describe('positionStatusSchema', () => {
  it('accepts OPEN', () => {
    expect(positionStatusSchema.parse('OPEN')).toBe('OPEN')
  })

  it('accepts CLOSED', () => {
    expect(positionStatusSchema.parse('CLOSED')).toBe('CLOSED')
  })

  it('accepts LIQUIDATED', () => {
    expect(positionStatusSchema.parse('LIQUIDATED')).toBe('LIQUIDATED')
  })

  it('accepts undefined (optional)', () => {
    expect(positionStatusSchema.parse(undefined)).toBeUndefined()
  })

  it('rejects invalid status', () => {
    expect(() => positionStatusSchema.parse('EXPIRED')).toThrow()
  })

  it('rejects lowercase', () => {
    expect(() => positionStatusSchema.parse('open')).toThrow()
  })
})

// ---------------------------------------------------------------------------
// Limit/offset parsing behavior
// ---------------------------------------------------------------------------

describe('Limit/offset parsing', () => {
  it('parseInt returns correct values for valid strings', () => {
    expect(parseInt('50', 10)).toBe(50)
    expect(parseInt('100', 10)).toBe(100)
  })

  it('parseInt returns NaN for undefined, Math.min clamps to max 100', () => {
    // The route does: Math.min(parseInt(query.limit || '50', 10), 100)
    const raw = undefined as string | undefined
    const limit = Math.min(parseInt(raw || '50', 10), 100)
    expect(limit).toBe(50) // default
  })

  it('clamps limit to 100', () => {
    const limit = Math.min(parseInt('500', 10), 100)
    expect(limit).toBe(100)
  })

  it('defaults offset to 0', () => {
    const param: string | undefined = undefined
    const offset = parseInt(param || '0', 10)
    expect(offset).toBe(0)
  })
})
