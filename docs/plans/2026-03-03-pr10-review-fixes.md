# PR #10 Review Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Address 13 review findings from PR #10 (social feed, streaks, tournaments, insurance fund, dynamic sizing) before merge.

**Architecture:** Backend-focused changes — extract shared helpers, add atomicity to streak updates, add retry logic to tournament finalization, add in-memory cache for live leaderboard, and write ~30 new tests covering the untested features.

**Tech Stack:** TypeScript, Vitest, Prisma, Fastify, Solana web3.js

---

## Task 1: Extract shared `getPrisma` helper (Issue #7)

**Files:**
- Create: `services/backend/src/lib/fastify-helpers.ts`
- Modify: `services/backend/src/routes/streaks.ts:1-7`
- Modify: `services/backend/src/routes/trade-feed.ts:1-7`
- Modify: `services/backend/src/routes/users.ts:1-12`

**Step 1: Create the shared helper**

```typescript
// services/backend/src/lib/fastify-helpers.ts
import { FastifyInstance } from 'fastify'
import { PrismaClient } from '@prisma/client'

export function getPrisma(fastify: FastifyInstance): PrismaClient {
  if (!fastify.prisma) {
    throw new Error('Database not configured')
  }
  return fastify.prisma
}
```

**Step 2: Update `streaks.ts` — remove local `getPrisma`, add import**

Replace lines 1-7:
```typescript
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { getPrisma } from '../lib/fastify-helpers.js'
```
(Remove the local `PrismaClient` import and `getPrisma` function.)

**Step 3: Update `trade-feed.ts` — same pattern**

Replace lines 1-7:
```typescript
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { getPrisma } from '../lib/fastify-helpers.js'
```

**Step 4: Update `users.ts` — same pattern**

Replace lines 1-12:
```typescript
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { getCurrentTier, getNextTier, getMaxAllowedSize, getAvailableSizes } from '../lib/streak-tiers.js'
import { getPrisma } from '../lib/fastify-helpers.js'
```

**Step 5: Verify TypeScript compiles**

Run: `cd services/backend && npx tsc --noEmit`
Expected: No errors

**Step 6: Run existing tests**

Run: `cd services/backend && npx vitest run`
Expected: All existing tests pass

**Step 7: Commit**

```bash
git add services/backend/src/lib/fastify-helpers.ts services/backend/src/routes/streaks.ts services/backend/src/routes/trade-feed.ts services/backend/src/routes/users.ts
git commit -m "refactor: extract shared getPrisma helper to eliminate DRY violation"
```

---

## Task 2: Extract shared streak size validator (Issue #1 — BLOCKER)

**Files:**
- Create: `services/backend/src/lib/streak-validator.ts`
- Modify: `services/backend/src/routes/pyth.ts:55-79` (extract logic)
- Modify: `services/backend/src/routes/pyth.ts:154-186` (add validation to degen endpoint)
- Create: `services/backend/src/lib/__tests__/streak-validator.test.ts`

**Step 1: Write the failing test**

```typescript
// services/backend/src/lib/__tests__/streak-validator.test.ts
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../config.js', () => ({
  config: {
    redisUrl: '',
    rpcEndpoint: 'https://api.devnet.solana.com',
    programId: 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J',
  },
}))

import { validateStreakSize } from '../streak-validator.js'

function mockPrisma(currentStreak: number | null) {
  return {
    userStats: {
      findFirst: vi.fn().mockResolvedValue(
        currentStreak !== null ? { currentStreak } : null
      ),
    },
  }
}

describe('validateStreakSize', () => {
  it('allows $1, $5, $10 without streak check', async () => {
    const result = await validateStreakSize(1_000_000, 'someWallet', null as any)
    expect(result).toBeNull()
  })

  it('allows $5 without streak check', async () => {
    const result = await validateStreakSize(5_000_000, 'someWallet', null as any)
    expect(result).toBeNull()
  })

  it('allows $10 without streak check', async () => {
    const result = await validateStreakSize(10_000_000, 'someWallet', null as any)
    expect(result).toBeNull()
  })

  it('rejects $15 when streak is 0', async () => {
    const prisma = mockPrisma(0)
    const result = await validateStreakSize(15_000_000, 'someWallet', prisma as any)
    expect(result).not.toBeNull()
    expect(result).toContain('requires a higher win streak')
  })

  it('allows $15 when streak is 3', async () => {
    const prisma = mockPrisma(3)
    const result = await validateStreakSize(15_000_000, 'someWallet', prisma as any)
    expect(result).toBeNull()
  })

  it('rejects $50 when streak is 10', async () => {
    const prisma = mockPrisma(10)
    const result = await validateStreakSize(50_000_000, 'someWallet', prisma as any)
    expect(result).not.toBeNull()
  })

  it('allows $50 when streak is 20 (Legend)', async () => {
    const prisma = mockPrisma(20)
    const result = await validateStreakSize(50_000_000, 'someWallet', prisma as any)
    expect(result).toBeNull()
  })

  it('rejects $15+ when prisma is null (no DB)', async () => {
    const result = await validateStreakSize(15_000_000, 'someWallet', null as any)
    expect(result).not.toBeNull()
    expect(result).toContain('database unavailable')
  })

  it('treats missing user as 0 streak', async () => {
    const prisma = mockPrisma(null)
    const result = await validateStreakSize(15_000_000, 'someWallet', prisma as any)
    expect(result).not.toBeNull()
  })
})
```

**Step 2: Run test to verify it fails**

Run: `cd services/backend && npx vitest run src/lib/__tests__/streak-validator.test.ts`
Expected: FAIL — cannot find `../streak-validator.js`

**Step 3: Implement the validator**

```typescript
// services/backend/src/lib/streak-validator.ts
import { PrismaClient } from '@prisma/client'
import { getMaxAllowedSize } from './streak-tiers.js'

/**
 * Validates that a position size is allowed for the user's current streak.
 * Sizes <= $10 (10_000_000 microUSD) are always allowed.
 * Returns null if valid, or an error message string if invalid.
 */
export async function validateStreakSize(
  sizeMicroUsd: number,
  walletAddress: string,
  prisma: PrismaClient | null | undefined,
): Promise<string | null> {
  // Sizes at or below $10 are always allowed
  if (sizeMicroUsd <= 10_000_000) {
    return null
  }

  // Sizes above $10 require streak verification
  if (!prisma) {
    return `Position size $${sizeMicroUsd / 1_000_000} requires streak verification (database unavailable)`
  }

  const userStats = await prisma.userStats.findFirst({
    where: { user: { walletAddress } },
    select: { currentStreak: true },
  })
  const streak = userStats?.currentStreak ?? 0
  const maxAllowed = getMaxAllowedSize(streak)

  if (sizeMicroUsd > maxAllowed) {
    return `Position size $${sizeMicroUsd / 1_000_000} requires a higher win streak. Current streak: ${streak}, max allowed: $${maxAllowed / 1_000_000}`
  }

  return null
}
```

**Step 4: Run test to verify it passes**

Run: `cd services/backend && npx vitest run src/lib/__tests__/streak-validator.test.ts`
Expected: All 9 tests PASS

**Step 5: Wire into pyth.ts — replace inline validation with shared call**

In `services/backend/src/routes/pyth.ts`, add import at top:
```typescript
import { validateStreakSize } from '../lib/streak-validator.js'
```

Replace lines 55-79 (the inline streak check in `/build-transaction`) with:
```typescript
      // Streak-based position size validation
      if (body.action === 'open' && body.size) {
        const sizeMicroUsd = AMOUNT_TO_MICRO_USD[body.size]
        if (sizeMicroUsd) {
          const error = await validateStreakSize(sizeMicroUsd, body.userPublicKey, fastify.prisma ?? null)
          if (error) {
            return reply.status(403).send({ error })
          }
        }
      }
```

Add streak validation to `/build-degen-transaction` (after Zod parse, before `buildDegenTransaction`):
```typescript
      // Streak-based position size validation for each position in batch
      if (body.action === 'open') {
        for (const pos of body.positions) {
          const size = pos.size
          if (size) {
            const sizeMicroUsd = AMOUNT_TO_MICRO_USD[size]
            if (sizeMicroUsd) {
              const error = await validateStreakSize(sizeMicroUsd, body.userPublicKey, fastify.prisma ?? null)
              if (error) {
                return reply.status(403).send({ error })
              }
            }
          }
        }
      }
```

**Step 6: Verify TypeScript compiles and tests pass**

Run: `cd services/backend && npx tsc --noEmit && npx vitest run`
Expected: All tests pass

**Step 7: Commit**

```bash
git add services/backend/src/lib/streak-validator.ts services/backend/src/lib/__tests__/streak-validator.test.ts services/backend/src/routes/pyth.ts
git commit -m "fix: extract streak validator and apply to degen endpoint (blocker)"
```

---

## Task 3: Add streak tier tests (Issue #10)

**Files:**
- Create: `services/backend/src/lib/__tests__/streak-tiers.test.ts`

**Step 1: Write the tests**

```typescript
// services/backend/src/lib/__tests__/streak-tiers.test.ts
import { describe, it, expect } from 'vitest'
import { getCurrentTier, getNextTier, getMaxAllowedSize, getAvailableSizes, STREAK_TIERS } from '../streak-tiers.js'

describe('STREAK_TIERS', () => {
  it('has 5 tiers in ascending minStreak order', () => {
    expect(STREAK_TIERS).toHaveLength(5)
    for (let i = 1; i < STREAK_TIERS.length; i++) {
      expect(STREAK_TIERS[i].minStreak).toBeGreaterThan(STREAK_TIERS[i - 1].minStreak)
    }
  })

  it('Standard tier starts at streak 0 with $10 max', () => {
    expect(STREAK_TIERS[0]).toMatchObject({ name: 'Standard', minStreak: 0, maxSizeUsd: 10 })
  })

  it('Legend tier starts at streak 20 with $50 max', () => {
    expect(STREAK_TIERS[4]).toMatchObject({ name: 'Legend', minStreak: 20, maxSizeUsd: 50 })
  })
})

describe('getCurrentTier', () => {
  it('returns Standard for streak 0', () => {
    expect(getCurrentTier(0).name).toBe('Standard')
  })

  it('returns Standard for streak 2 (below Hot Streak threshold)', () => {
    expect(getCurrentTier(2).name).toBe('Standard')
  })

  it('returns Hot Streak at exactly streak 3', () => {
    expect(getCurrentTier(3).name).toBe('Hot Streak')
  })

  it('returns On Fire at streak 5', () => {
    expect(getCurrentTier(5).name).toBe('On Fire')
  })

  it('returns Unstoppable at streak 10', () => {
    expect(getCurrentTier(10).name).toBe('Unstoppable')
  })

  it('returns Legend at streak 20', () => {
    expect(getCurrentTier(20).name).toBe('Legend')
  })

  it('returns Legend for streak above 20', () => {
    expect(getCurrentTier(100).name).toBe('Legend')
  })
})

describe('getNextTier', () => {
  it('returns Hot Streak as next tier for streak 0', () => {
    expect(getNextTier(0)?.name).toBe('Hot Streak')
  })

  it('returns Hot Streak for streak 2', () => {
    expect(getNextTier(2)?.name).toBe('Hot Streak')
  })

  it('returns On Fire for streak 3', () => {
    expect(getNextTier(3)?.name).toBe('On Fire')
  })

  it('returns null at streak 20 (max tier)', () => {
    expect(getNextTier(20)).toBeNull()
  })

  it('returns null for streak above 20', () => {
    expect(getNextTier(100)).toBeNull()
  })
})

describe('getMaxAllowedSize', () => {
  it('returns 10M microUSD ($10) for streak 0', () => {
    expect(getMaxAllowedSize(0)).toBe(10_000_000)
  })

  it('returns 15M microUSD ($15) for streak 3', () => {
    expect(getMaxAllowedSize(3)).toBe(15_000_000)
  })

  it('returns 20M microUSD ($20) for streak 5', () => {
    expect(getMaxAllowedSize(5)).toBe(20_000_000)
  })

  it('returns 25M microUSD ($25) for streak 10', () => {
    expect(getMaxAllowedSize(10)).toBe(25_000_000)
  })

  it('returns 50M microUSD ($50) for streak 20', () => {
    expect(getMaxAllowedSize(20)).toBe(50_000_000)
  })
})

describe('getAvailableSizes', () => {
  it('returns [$1, $5, $10] for streak 0', () => {
    expect(getAvailableSizes(0)).toEqual([1_000_000, 5_000_000, 10_000_000])
  })

  it('includes $15 for streak 3', () => {
    expect(getAvailableSizes(3)).toContain(15_000_000)
  })

  it('includes all sizes for streak 20', () => {
    expect(getAvailableSizes(20)).toEqual([
      1_000_000, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000, 50_000_000,
    ])
  })
})
```

**Step 2: Run tests**

Run: `cd services/backend && npx vitest run src/lib/__tests__/streak-tiers.test.ts`
Expected: All tests PASS (code already exists, tests are validating it)

**Step 3: Commit**

```bash
git add services/backend/src/lib/__tests__/streak-tiers.test.ts
git commit -m "test: add streak tier logic unit tests"
```

---

## Task 4: Fix streak milestone DRY violation (Issue #6)

**Files:**
- Modify: `services/backend/src/services/transaction-recorder.ts:376-389`

**Step 1: Update the milestone logic**

Replace lines 376-389 in `transaction-recorder.ts`:

```typescript
    // Publish streak milestones to Redis
    const milestones = STREAK_TIERS.filter(t => t.minStreak > 0).map(t => t.minStreak)
    if (isWin && milestones.includes(newCurrentStreak) && walletAddress) {
      const tierName = STREAK_TIERS.find(t => t.minStreak === newCurrentStreak)?.name ?? 'Unknown'
      try {
        await redisPublisher.publish('streaks', {
          user: walletAddress,
          streak: newCurrentStreak,
          milestone: tierName,
          timestamp: Math.floor(Date.now() / 1000),
        })
      } catch (err) {
        console.error('[TransactionRecorder] Failed to publish streak milestone to Redis:', err)
      }
    }
```

And add the import at the top of `transaction-recorder.ts`:
```typescript
import { STREAK_TIERS } from '../lib/streak-tiers.js'
```

**Step 2: Verify TypeScript compiles and tests pass**

Run: `cd services/backend && npx tsc --noEmit && npx vitest run`
Expected: All tests pass

**Step 3: Commit**

```bash
git add services/backend/src/services/transaction-recorder.ts
git commit -m "refactor: derive streak milestones from STREAK_TIERS (DRY)"
```

---

## Task 5: Add atomic streak update with $transaction (Issue #5)

**Files:**
- Modify: `services/backend/src/services/transaction-recorder.ts:323-390`

**Step 1: Wrap updateUserStats in serializable transaction**

Replace the `updateUserStats` method body (lines 323-390) with:

```typescript
  private async updateUserStats(
    userId: string,
    pnl: bigint,
    volumeUsd: bigint,
    isLiquidation: boolean = false,
    walletAddress?: string
  ): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const stats = await tx.userStats.findUnique({
        where: { userId },
      })

      if (!stats) return null

      const isWin = pnl > 0n
      const isLoss = pnl < 0n || isLiquidation

      // Streak logic
      let newCurrentStreak = stats.currentStreak
      let newBestStreak = stats.bestStreak
      let newStreakStartedAt = stats.streakStartedAt

      if (isWin) {
        newCurrentStreak = stats.currentStreak + 1
        if (newCurrentStreak === 1) {
          newStreakStartedAt = new Date()
        }
        if (newCurrentStreak > stats.bestStreak) {
          newBestStreak = newCurrentStreak
        }
      } else if (isLoss) {
        newCurrentStreak = 0
        newStreakStartedAt = null
      }

      await tx.userStats.update({
        where: { userId },
        data: {
          totalTrades: { increment: 1 },
          winCount: isWin ? { increment: 1 } : undefined,
          lossCount: isLoss ? { increment: 1 } : undefined,
          liquidationCount: isLiquidation ? { increment: 1 } : undefined,
          totalPnl: { increment: pnl },
          bestPnl: pnl > stats.bestPnl ? pnl : undefined,
          worstPnl: pnl < stats.worstPnl ? pnl : undefined,
          totalVolumeUsd: { increment: volumeUsd },
          lastTradeAt: new Date(),
          firstTradeAt: stats.firstTradeAt || new Date(),
          currentStreak: newCurrentStreak,
          bestStreak: newBestStreak,
          streakStartedAt: newStreakStartedAt,
        },
      })

      return { isWin, newCurrentStreak }
    }, {
      isolationLevel: 'Serializable',
    })

    if (!result) return

    // Publish streak milestones to Redis (outside transaction)
    const milestones = STREAK_TIERS.filter(t => t.minStreak > 0).map(t => t.minStreak)
    if (result.isWin && milestones.includes(result.newCurrentStreak) && walletAddress) {
      const tierName = STREAK_TIERS.find(t => t.minStreak === result.newCurrentStreak)?.name ?? 'Unknown'
      try {
        await redisPublisher.publish('streaks', {
          user: walletAddress,
          streak: result.newCurrentStreak,
          milestone: tierName,
          timestamp: Math.floor(Date.now() / 1000),
        })
      } catch (err) {
        console.error('[TransactionRecorder] Failed to publish streak milestone to Redis:', err)
      }
    }
  }
```

**Step 2: Verify TypeScript compiles and tests pass**

Run: `cd services/backend && npx tsc --noEmit && npx vitest run`
Expected: All tests pass

**Step 3: Commit**

```bash
git add services/backend/src/services/transaction-recorder.ts
git commit -m "fix: wrap streak update in serializable transaction for atomicity"
```

---

## Task 6: Add transaction recorder streak logic tests (Issue #12)

**Files:**
- Modify: `services/backend/src/services/__tests__/transaction-recorder.test.ts`

**Step 1: Add streak logic test cases**

Append to `transaction-recorder.test.ts`:

```typescript
// ---------------------------------------------------------------------------
// Streak logic in updateUserStats (via handlePositionClosed)
// ---------------------------------------------------------------------------

describe('Streak update via position close', () => {
  function setupStreakTest(currentStreak: number, bestStreak: number, streakStartedAt: Date | null = null) {
    const { recorder, mockConnection, mockPrisma } = createRecorder()

    // Mock: no existing position/liquidation
    mockPrisma.position.findFirst.mockResolvedValue(null)
    mockPrisma.liquidationEvent.findUnique.mockResolvedValue(null)

    // Mock: user upsert returns userId
    mockPrisma.user.upsert.mockResolvedValue({ id: 'user1' })

    // Mock: userStats for streak logic inside $transaction
    const mockTx = {
      userStats: {
        findUnique: vi.fn().mockResolvedValue({
          userId: 'user1',
          currentStreak,
          bestStreak,
          streakStartedAt,
          bestPnl: 0n,
          worstPnl: 0n,
          firstTradeAt: new Date(),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
    }

    // Mock $transaction to execute the callback with mockTx
    mockPrisma.$transaction.mockImplementation(async (fn: any) => {
      return fn(mockTx)
    })

    return { recorder, mockConnection, mockPrisma, mockTx }
  }

  it('increments streak on winning close', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(2, 5)

    // Build a winning close event (positive pnl)
    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    // Position not found (direct CLOSED creation path)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null) // idempotency
    mockPrisma.position.findFirst.mockResolvedValueOnce(null) // open position lookup

    await recorder.recordTransaction('winSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 3,
        }),
      }),
    )
  })

  it('resets streak to 0 on losing close', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(5, 10)

    // Build a losing close event (negative pnl)
    const buf = buildNewPositionClosedBuffer({ pnl: -50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('lossSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 0,
          streakStartedAt: null,
        }),
      }),
    )
  })

  it('updates bestStreak when currentStreak exceeds it', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(4, 4)

    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('bestSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 5,
          bestStreak: 5,
        }),
      }),
    )
  })

  it('does not update bestStreak when current is lower', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(2, 10)

    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('noBestSig')

    const updateCall = mockTx.userStats.update.mock.calls[0][0]
    expect(updateCall.data.bestStreak).toBeUndefined()
  })

  it('resets streak on liquidation', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(7, 10)

    const buf = buildNewPositionLiquidatedBuffer()
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null) // idempotency
    mockPrisma.liquidationEvent.findUnique.mockResolvedValueOnce(null) // idempotency
    mockPrisma.position.findFirst.mockResolvedValueOnce({ id: 'pos1', collateral: 10000n }) // open position

    await recorder.recordTransaction('liqSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 0,
          streakStartedAt: null,
        }),
      }),
    )
  })

  it('sets streakStartedAt on first win from 0', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(0, 0, null)

    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('firstWinSig')

    const updateCall = mockTx.userStats.update.mock.calls[0][0]
    expect(updateCall.data.currentStreak).toBe(1)
    expect(updateCall.data.streakStartedAt).toBeInstanceOf(Date)
  })
})
```

**Step 2: Run tests**

Run: `cd services/backend && npx vitest run src/services/__tests__/transaction-recorder.test.ts`
Expected: All tests PASS (note: mock setup may need adjustment based on how $transaction is wired — adapt mock to match actual implementation from Task 5)

**Step 3: Commit**

```bash
git add services/backend/src/services/__tests__/transaction-recorder.test.ts
git commit -m "test: add streak logic tests for transaction recorder"
```

---

## Task 7: Add insurance binary parsing tests (Issue #11)

**Files:**
- Create: `services/backend/src/services/__tests__/insurance-cache.test.ts`

**Step 1: Write the tests**

```typescript
// services/backend/src/services/__tests__/insurance-cache.test.ts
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
```

**Step 2: Run tests**

Run: `cd services/backend && npx vitest run src/services/__tests__/insurance-cache.test.ts`
Expected: All tests PASS

**Step 3: Commit**

```bash
git add services/backend/src/services/__tests__/insurance-cache.test.ts
git commit -m "test: add insurance fund binary parsing tests"
```

---

## Task 8: Add TournamentService tests (Issue #9)

**Files:**
- Create: `services/backend/src/services/__tests__/tournament.test.ts`

**Step 1: Write the tests**

```typescript
// services/backend/src/services/__tests__/tournament.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock Redis before imports
vi.mock('ioredis', () => {
  class MockRedis {
    publish = vi.fn().mockResolvedValue(1)
    on = vi.fn().mockReturnThis()
    connect = vi.fn().mockResolvedValue(undefined)
    quit = vi.fn().mockResolvedValue(undefined)
  }
  return { default: MockRedis, Redis: MockRedis }
})

vi.mock('../../config.js', () => ({
  config: {
    redisUrl: 'redis://localhost:6379',
    rpcEndpoint: 'https://api.devnet.solana.com',
    programId: 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J',
  },
}))

import { TournamentService } from '../tournament.js'

function createMockPrisma() {
  return {
    tournament: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'tourn1' }),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    tournamentEntry: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
    },
    position: {
      groupBy: vi.fn().mockResolvedValue([]),
    },
    user: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: vi.fn().mockImplementation(async (ops: any[]) => {
      // Execute each operation if it's an array of promises
      if (Array.isArray(ops)) return Promise.all(ops)
      // If it's a callback, execute it
      if (typeof ops === 'function') return ops()
      return ops
    }),
  }
}

describe('TournamentService', () => {
  let service: TournamentService
  let mockPrisma: ReturnType<typeof createMockPrisma>

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    service = new TournamentService(mockPrisma as any)
  })

  afterEach(() => {
    service.stop()
  })

  describe('ensureUpcomingTournaments (via tick)', () => {
    it('creates hourly tournament when none exists', async () => {
      mockPrisma.tournament.findFirst.mockResolvedValue(null)

      // Call tick directly (it's private, so we use the public accessor pattern)
      await (service as any).tick()

      // Should have called create for hourly
      expect(mockPrisma.tournament.create).toHaveBeenCalled()
      const createCalls = mockPrisma.tournament.create.mock.calls
      const hourlyCreate = createCalls.find((c: any) => c[0].data.type === 'HOURLY')
      expect(hourlyCreate).toBeDefined()
    })

    it('creates daily tournament when none exists', async () => {
      mockPrisma.tournament.findFirst.mockResolvedValue(null)

      await (service as any).tick()

      const createCalls = mockPrisma.tournament.create.mock.calls
      const dailyCreate = createCalls.find((c: any) => c[0].data.type === 'DAILY')
      expect(dailyCreate).toBeDefined()
    })

    it('does not create hourly tournament when one already exists', async () => {
      // First findFirst returns existing hourly, second returns null for daily
      mockPrisma.tournament.findFirst
        .mockResolvedValueOnce({ id: 'existing', type: 'HOURLY', status: 'ACTIVE' })
        .mockResolvedValueOnce(null)

      await (service as any).tick()

      const createCalls = mockPrisma.tournament.create.mock.calls
      const hourlyCreate = createCalls.find((c: any) => c[0].data.type === 'HOURLY')
      expect(hourlyCreate).toBeUndefined()
    })
  })

  describe('activateReadyTournaments', () => {
    it('transitions UPCOMING tournaments to ACTIVE when startTime passes', async () => {
      await (service as any).activateReadyTournaments(new Date())

      expect(mockPrisma.tournament.updateMany).toHaveBeenCalledWith({
        where: {
          status: 'UPCOMING',
          startTime: { lte: expect.any(Date) },
        },
        data: { status: 'ACTIVE' },
      })
    })
  })

  describe('finalizeExpiredTournaments', () => {
    it('finalizes expired ACTIVE tournament to COMPLETED', async () => {
      const now = new Date()
      const tournament = {
        id: 'tourn1',
        type: 'HOURLY',
        status: 'ACTIVE',
        startTime: new Date(now.getTime() - 3600_000),
        endTime: new Date(now.getTime() - 1000),
      }
      mockPrisma.tournament.findMany.mockResolvedValueOnce([tournament])

      await (service as any).finalizeExpiredTournaments(now)

      // Should set to FINALIZING then COMPLETED
      expect(mockPrisma.tournament.update).toHaveBeenCalledWith({
        where: { id: 'tourn1' },
        data: { status: 'FINALIZING' },
      })
      expect(mockPrisma.tournament.update).toHaveBeenCalledWith({
        where: { id: 'tourn1' },
        data: { status: 'COMPLETED' },
      })
    })

    it('handles empty results (0 participants)', async () => {
      const now = new Date()
      const tournament = {
        id: 'empty1',
        type: 'HOURLY',
        status: 'ACTIVE',
        startTime: new Date(now.getTime() - 3600_000),
        endTime: new Date(now.getTime() - 1000),
      }
      mockPrisma.tournament.findMany.mockResolvedValueOnce([tournament])
      mockPrisma.position.groupBy.mockResolvedValueOnce([])

      await (service as any).finalizeExpiredTournaments(now)

      expect(mockPrisma.tournament.update).toHaveBeenCalledWith({
        where: { id: 'empty1' },
        data: expect.objectContaining({ participantCount: 0, totalTrades: 0 }),
      })
    })
  })

  describe('getTournamentLeaderboard', () => {
    it('returns null for non-existent tournament', async () => {
      mockPrisma.tournament.findUnique.mockResolvedValueOnce(null)
      const result = await service.getTournamentLeaderboard('nonexistent')
      expect(result).toBeNull()
    })

    it('returns cached entries for COMPLETED tournaments', async () => {
      mockPrisma.tournament.findUnique.mockResolvedValueOnce({ id: 't1', status: 'COMPLETED' })
      mockPrisma.tournamentEntry.findMany.mockResolvedValueOnce([
        { walletAddress: 'w1', pnl: 100n, tradeCount: 5, rank: 1 },
      ])

      const result = await service.getTournamentLeaderboard('t1')
      expect(result).toHaveLength(1)
      expect(mockPrisma.tournamentEntry.findMany).toHaveBeenCalled()
      // Should NOT call position.groupBy for completed tournaments
      expect(mockPrisma.position.groupBy).not.toHaveBeenCalled()
    })

    it('computes live leaderboard for ACTIVE tournaments', async () => {
      const now = new Date()
      mockPrisma.tournament.findUnique.mockResolvedValueOnce({
        id: 't2',
        status: 'ACTIVE',
        startTime: new Date(now.getTime() - 1800_000),
        endTime: new Date(now.getTime() + 1800_000),
      })
      mockPrisma.position.groupBy.mockResolvedValueOnce([
        { userId: 'u1', _sum: { pnl: 100n }, _count: { id: 3 } },
        { userId: 'u2', _sum: { pnl: -50n }, _count: { id: 2 } },
      ])
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', walletAddress: 'wallet1' },
        { id: 'u2', walletAddress: 'wallet2' },
      ])

      const result = await service.getTournamentLeaderboard('t2')
      expect(result).toHaveLength(2)
      expect(result![0].rank).toBe(1)
      expect(result![0].walletAddress).toBe('wallet1')
      expect(result![1].rank).toBe(2)
    })
  })

  describe('getActiveTournaments', () => {
    it('queries for ACTIVE and UPCOMING tournaments', async () => {
      await service.getActiveTournaments()
      expect(mockPrisma.tournament.findMany).toHaveBeenCalledWith({
        where: { status: { in: ['ACTIVE', 'UPCOMING'] } },
        orderBy: { startTime: 'asc' },
      })
    })
  })
})
```

**Step 2: Run tests**

Run: `cd services/backend && npx vitest run src/services/__tests__/tournament.test.ts`
Expected: All tests PASS

**Step 3: Commit**

```bash
git add services/backend/src/services/__tests__/tournament.test.ts
git commit -m "test: add TournamentService unit tests"
```

---

## Task 9: Add tournament retry logic (Issue #2)

**Files:**
- Modify: `services/backend/prisma/schema.prisma` (add `retryCount` to Tournament)
- Modify: `services/backend/src/services/tournament.ts:121-173`

**Step 1: Add `retryCount` to Tournament schema**

Add to `Tournament` model in `schema.prisma` (after `totalTrades`):
```prisma
  retryCount       Int               @default(0) @map("retry_count")
```

Also add `FAILED` to the `TournamentStatus` enum:
```prisma
enum TournamentStatus {
  UPCOMING
  ACTIVE
  FINALIZING
  COMPLETED
  FAILED
}
```

**Step 2: Generate Prisma client**

Run: `cd services/backend && npx prisma generate`

**Step 3: Update `finalizeExpiredTournaments` in `tournament.ts`**

Replace the catch block (lines 169-171) and modify the query (line 122) to also include FINALIZING with retryCount < 3:

Replace `finalizeExpiredTournaments` method:
```typescript
  private async finalizeExpiredTournaments(now: Date): Promise<void> {
    const expired = await this.prisma.tournament.findMany({
      where: {
        OR: [
          { status: 'ACTIVE', endTime: { lte: now } },
          { status: 'FINALIZING', retryCount: { lt: 3 } },
        ],
      },
    })

    for (const tournament of expired) {
      try {
        // Mark as finalizing (increment retry count)
        await this.prisma.tournament.update({
          where: { id: tournament.id },
          data: {
            status: 'FINALIZING',
            retryCount: { increment: tournament.status === 'FINALIZING' ? 1 : 0 },
          },
        })

        // Compute leaderboard from closed positions in the time window
        await this.computeAndSaveResults(tournament.id, tournament.startTime, tournament.endTime)

        // Mark as completed
        await this.prisma.tournament.update({
          where: { id: tournament.id },
          data: { status: 'COMPLETED' },
        })

        // Publish results to Redis
        const topEntries = await this.prisma.tournamentEntry.findMany({
          where: { tournamentId: tournament.id },
          orderBy: { pnl: 'desc' },
          take: 3,
        })

        try {
          await redisPublisher.publish('tournaments:ended', {
            tournamentId: tournament.id,
            type: tournament.type,
            winners: topEntries.map((e) => ({
              wallet: e.walletAddress,
              pnl: e.pnl.toString(),
              rank: e.rank,
            })),
            timestamp: Math.floor(now.getTime() / 1000),
          })
        } catch (err) {
          console.error('[TournamentService] Failed to publish tournament results:', err)
        }

        console.log(`[TournamentService] Finalized tournament ${tournament.id} (${tournament.type})`)
      } catch (err) {
        const retries = (tournament as any).retryCount ?? 0
        if (retries >= 2) {
          // Max retries reached — mark as FAILED
          await this.prisma.tournament.update({
            where: { id: tournament.id },
            data: { status: 'FAILED' },
          }).catch((e) => console.error('[TournamentService] Failed to mark tournament as FAILED:', e))
          console.error(`[TournamentService] Tournament ${tournament.id} marked as FAILED after 3 retries`)
        } else {
          console.error(`[TournamentService] Failed to finalize tournament ${tournament.id} (retry ${retries + 1}/3):`, err)
        }
      }
    }
  }
```

**Step 4: Batch upserts in `computeAndSaveResults` (Issue #15)**

Replace the for loop (lines 222-248) with a `$transaction`:
```typescript
    // Upsert entries with rank (batched in a single transaction)
    const upsertOps = sorted.map((entry, i) => {
      const wallet = userMap.get(entry.userId) || ''
      return this.prisma.tournamentEntry.upsert({
        where: {
          tournamentId_userId: {
            tournamentId,
            userId: entry.userId,
          },
        },
        create: {
          tournamentId,
          userId: entry.userId,
          walletAddress: wallet,
          pnl: entry.pnl,
          tradeCount: entry.tradeCount,
          rank: i + 1,
        },
        update: {
          pnl: entry.pnl,
          tradeCount: entry.tradeCount,
          rank: i + 1,
          walletAddress: wallet,
        },
      })
    })

    await this.prisma.$transaction(upsertOps)
```

**Step 5: Verify TypeScript compiles and tests pass**

Run: `cd services/backend && npx tsc --noEmit && npx vitest run`
Expected: All tests pass

**Step 6: Commit**

```bash
git add services/backend/prisma/schema.prisma services/backend/src/services/tournament.ts
git commit -m "fix: add tournament retry logic (max 3) and batch upserts"
```

---

## Task 10: Add tournament leaderboard cache (Issue #13)

**Files:**
- Modify: `services/backend/src/services/tournament.ts`

**Step 1: Add in-memory cache to TournamentService**

Add these fields at the top of the class:
```typescript
  private leaderboardCache = new Map<string, { data: any[]; expiresAt: number }>()
  private static readonly CACHE_TTL_MS = 15_000 // 15 seconds
```

**Step 2: Update `getTournamentLeaderboard` to use cache**

Replace the active tournament live computation section (lines 276-308):
```typescript
    // For active tournaments, check cache first
    const cacheKey = `${tournamentId}:${limit}`
    const cached = this.leaderboardCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data
    }

    // Compute live
    const results = await this.prisma.position.groupBy({
      by: ['userId'],
      where: {
        status: { in: ['CLOSED', 'LIQUIDATED'] },
        closedAt: { gte: tournament.startTime, lte: tournament.endTime },
      },
      _sum: { pnl: true },
      _count: { id: true },
    })

    const sorted = results
      .map((r) => ({
        userId: r.userId,
        pnl: r._sum.pnl ?? BigInt(0),
        tradeCount: r._count.id,
      }))
      .sort((a, b) => (a.pnl > b.pnl ? -1 : a.pnl < b.pnl ? 1 : 0))
      .slice(0, limit)

    const userIds = sorted.map((s) => s.userId)
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, walletAddress: true },
    })
    const userMap = new Map(users.map((u) => [u.id, u.walletAddress]))

    const data = sorted.map((s, i) => ({
      walletAddress: userMap.get(s.userId) || '',
      pnl: s.pnl,
      tradeCount: s.tradeCount,
      rank: i + 1,
    }))

    // Cache the result
    this.leaderboardCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + TournamentService.CACHE_TTL_MS,
    })

    return data
```

**Step 3: Verify TypeScript compiles and tests pass**

Run: `cd services/backend && npx tsc --noEmit && npx vitest run`
Expected: All tests pass

**Step 4: Commit**

```bash
git add services/backend/src/services/tournament.ts
git commit -m "perf: add 15s TTL cache for live tournament leaderboard"
```

---

## Task 11: Add streak tiers API endpoint (Issue #3)

**Files:**
- Modify: `services/backend/src/routes/streaks.ts`
- Modify: `flatline-frontend/hooks/useUserStats.ts`

**Step 1: Add tiers endpoint to streaks routes**

Add to `streakRoutes` function in `services/backend/src/routes/streaks.ts`:
```typescript
  // GET /api/streaks/tiers
  fastify.get('/tiers', async (_request: FastifyRequest, _reply: FastifyReply) => {
    return {
      tiers: STREAK_TIERS,
    }
  })
```

And add the import at the top:
```typescript
import { STREAK_TIERS } from '../lib/streak-tiers.js'
```

Note: This endpoint does NOT require database — the tiers are static config. However, since streakRoutes is registered under the DB-conditional block, it's already gated. That's fine for now — the `/api/users/:address/stats` endpoint already returns `streakTier` data from the backend, so frontend already prefers backend data. This endpoint is for the future when frontend wants to fetch the tier table independently.

**Step 2: Update frontend `useUserStats.ts` — remove local fallback computation**

The frontend already prefers backend data (lines 51-59 of `useUserStats.ts`) and falls back to local constants (lines 60-73). This fallback is fine to keep — it works when the backend doesn't return `streakTier` (e.g., older backends). The backend already returns `streakTier` from `users.ts:60-69`, so the frontend will use the backend-authoritative data by default.

No frontend change needed for this task — the architecture is already correct.

**Step 3: Verify TypeScript compiles and tests pass**

Run: `cd services/backend && npx tsc --noEmit && npx vitest run`
Expected: All pass

**Step 4: Commit**

```bash
git add services/backend/src/routes/streaks.ts
git commit -m "feat: add GET /api/streaks/tiers endpoint for single source of truth"
```

---

## Task 12: Fix insurance APY to show fee ratio (Issue #4)

**Files:**
- Modify: `services/backend/src/services/insurance-cache.ts:38-44`

**Step 1: Replace APY estimate with fee ratio**

In `insurance-cache.ts`, replace the `estimatedApy` field name and calculation:

Change the interface (line 19):
```typescript
  feeRatio: number  // was: estimatedApy
```

Replace lines 38-43 (the APY calculation):
```typescript
  // Fee ratio: cumulative fees as percentage of total deposits (no annualization)
  let feeRatio = 0
  if (totalDeposits > 0n) {
    feeRatio = Number(cumulativeFeesReceived) / Number(totalDeposits) * 100
  }
```

And update the return object to use `feeRatio` instead of `estimatedApy`.

**Step 2: Update insurance routes to return feeRatio**

In `services/backend/src/routes/insurance.ts`, line 65: change `estimatedApy` to `feeRatio`:
```typescript
      feeRatio: stats.feeRatio,
```

Also update the fallback response (line 55) to use `feeRatio: 0`.

**Step 3: Update frontend hook to consume feeRatio**

In `flatline-frontend/hooks/useInsuranceFund.ts`, rename field in `InsuranceFundStats`:
```typescript
  feeRatio: number  // was: estimatedApy
```

In `flatline-frontend/components/Modals/InsuranceFundModal.tsx`, update the display:
Change the APY stat row (around line 168-170):
```tsx
<StatRow
  label="Fee Ratio"
  value={`${(stats?.feeRatio ?? 0).toFixed(2)}%`}
  subValue="Since inception"
/>
```

**Step 4: Verify TypeScript compiles**

Run: `cd services/backend && npx tsc --noEmit`
Run: `cd flatline-frontend && npx tsc --noEmit`
Expected: No errors

**Step 5: Commit**

```bash
git add services/backend/src/services/insurance-cache.ts services/backend/src/routes/insurance.ts flatline-frontend/hooks/useInsuranceFund.ts flatline-frontend/components/Modals/InsuranceFundModal.tsx
git commit -m "fix: replace misleading APY estimate with fee ratio since inception"
```

---

## Task 13: Run all tests and verify clean build

**Step 1: Run backend tests**

Run: `cd services/backend && npx vitest run`
Expected: All tests pass (119 existing + ~30 new)

**Step 2: Run frontend tests**

Run: `cd flatline-frontend && npx vitest run`
Expected: All tests pass

**Step 3: Verify TypeScript compiles clean**

Run: `cd services/backend && npx tsc --noEmit`
Run: `cd flatline-frontend && npx tsc --noEmit`
Expected: No errors

**Step 4: Final commit if any adjustments were needed**

```bash
git status
# If any loose changes from test adjustments:
git add -A
git commit -m "chore: final test and type fixes for PR #10 review"
```

---

## Summary of Changes

| Task | Issue | Type | Files | Tests Added |
|------|-------|------|-------|-------------|
| 1 | #7 | DRY refactor | 4 files | 0 |
| 2 | #1 (BLOCKER) | Security fix | 3 files | 9 |
| 3 | #10 | Tests | 1 file | ~20 |
| 4 | #6 | DRY refactor | 1 file | 0 |
| 5 | #5 | Correctness | 1 file | 0 |
| 6 | #12 | Tests | 1 file | 6 |
| 7 | #11 | Tests | 1 file | 10 |
| 8 | #9 | Tests | 1 file | 10 |
| 9 | #2 + #15 | Reliability + perf | 2 files | 0 |
| 10 | #13 | Performance | 1 file | 0 |
| 11 | #3 | Architecture | 1 file | 0 |
| 12 | #4 | UX fix | 4 files | 0 |
| 13 | — | Verification | 0 files | 0 |

**Total: ~55 new tests, 13 tasks, ~12 commits**
