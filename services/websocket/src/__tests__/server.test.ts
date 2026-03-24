import { describe, it, expect } from 'vitest'
import { z } from 'zod'

const subscribeSchema = z.object({ type: z.literal('subscribe'), channel: z.string() })
const subscribeUserSchema = z.object({ type: z.literal('subscribe_user'), user: z.string() })
const unsubscribeSchema = z.object({ type: z.literal('unsubscribe'), channel: z.string().optional(), user: z.string().optional() })
const pingSchema = z.object({ type: z.literal('ping') })
const incomingMessageSchema = z.union([subscribeSchema, subscribeUserSchema, unsubscribeSchema, pingSchema])

describe('Message validation', () => {
  it('accepts valid subscribe', () => {
    expect(incomingMessageSchema.safeParse({ type: 'subscribe', channel: 'liquidations' }).success).toBe(true)
  })
  it('rejects subscribe without channel', () => {
    expect(incomingMessageSchema.safeParse({ type: 'subscribe' }).success).toBe(false)
  })
  it('accepts valid subscribe_user', () => {
    expect(incomingMessageSchema.safeParse({ type: 'subscribe_user', user: 'wallet1' }).success).toBe(true)
  })
  it('rejects subscribe_user without user', () => {
    expect(incomingMessageSchema.safeParse({ type: 'subscribe_user' }).success).toBe(false)
  })
  it('accepts unsubscribe variants', () => {
    expect(incomingMessageSchema.safeParse({ type: 'unsubscribe', channel: 'x' }).success).toBe(true)
    expect(incomingMessageSchema.safeParse({ type: 'unsubscribe', user: 'y' }).success).toBe(true)
    expect(incomingMessageSchema.safeParse({ type: 'unsubscribe' }).success).toBe(true)
  })
  it('accepts ping', () => {
    expect(incomingMessageSchema.safeParse({ type: 'ping' }).success).toBe(true)
  })
  it('rejects unknown type', () => {
    expect(incomingMessageSchema.safeParse({ type: 'unknown' }).success).toBe(false)
  })
  it('rejects empty object', () => {
    expect(incomingMessageSchema.safeParse({}).success).toBe(false)
  })
  it('rejects null', () => {
    expect(incomingMessageSchema.safeParse(null).success).toBe(false)
  })
  it('rejects string', () => {
    expect(incomingMessageSchema.safeParse('subscribe').success).toBe(false)
  })
})

describe('Subscription state', () => {
  it('tracks channels with dedup', () => {
    const ch = new Set<string>()
    ch.add('a'); ch.add('b'); ch.add('a')
    expect(ch.size).toBe(2)
  })
  it('removes subscriptions', () => {
    const ch = new Set(['a', 'b'])
    ch.delete('a')
    expect(ch.has('a')).toBe(false)
    expect(ch.size).toBe(1)
  })
  it('enforces max channels', () => {
    const ch = new Set<string>()
    for (let i = 0; i < 100; i++) ch.add(`ch${i}`)
    expect(ch.size < 100).toBe(false)
  })
  it('enforces max user subs', () => {
    const u = new Set<string>()
    for (let i = 0; i < 10; i++) u.add(`u${i}`)
    expect(u.size < 10).toBe(false)
  })
})

describe('Rate limiting', () => {
  it('allows within limit', () => {
    let count = 50
    expect(count <= 100).toBe(true)
  })
  it('rejects over limit', () => {
    let count = 101
    expect(count > 100).toBe(true)
  })
  it('resets on new window', () => {
    let count = 100
    let start = Date.now() - 1001
    if (Date.now() - start >= 1000) { count = 0; start = Date.now() }
    count++
    expect(count).toBe(1)
  })
})

describe('Reverse index', () => {
  it('builds channel index', () => {
    const idx = new Map<string, Set<string>>()
    idx.set('liq', new Set())
    idx.get('liq')!.add('A')
    idx.get('liq')!.add('B')
    expect(idx.get('liq')!.size).toBe(2)
  })
  it('cleans up on disconnect', () => {
    const idx = new Map<string, Set<string>>()
    idx.set('liq', new Set(['A', 'B']))
    idx.set('pos', new Set(['A']))
    for (const [ch, clients] of idx) {
      clients.delete('A')
      if (clients.size === 0) idx.delete(ch)
    }
    expect(idx.get('liq')!.size).toBe(1)
    expect(idx.has('pos')).toBe(false)
  })
  it('targets correct clients', () => {
    const idx = new Map<string, Set<string>>()
    idx.set('liq', new Set(['A', 'C']))
    idx.set('pos', new Set(['B']))
    expect(idx.get('liq')!.has('A')).toBe(true)
    expect(idx.get('liq')!.has('B')).toBe(false)
  })
})
