import {
  Connection,
  PublicKey,
  Keypair,
  TransactionMessage,
  VersionedTransaction,
  ComputeBudgetProgram,
} from '@solana/web3.js'
import { HermesClient } from '@pythnetwork/hermes-client'
import { config } from '../config.js'
import { PROGRAM_ID, deriveGridBetPDA, deriveGridSessionPDA } from '../lib/constants.js'
import {
  buildResolveGridBetInstruction,
  buildExpireGridBetInstruction,
  buildCancelGridBetInstruction,
  buildCloseGridSessionInstruction,
} from '../lib/instructions.js'

// ── Types ────────────────────────────────────────────────────────────────────

interface TrackedBet {
  owner: PublicKey
  assetId: number
  targetRow: number
  finalizationTs: number
  centerPrice: bigint
  priceExpo: number
  rowBandBps: number
  numRows: number
  wager: bigint
}

interface DwellState {
  /** Which row price is currently in (null if outside all rows) */
  currentRow: number | null
  /** When the current row dwell started (ms) */
  dwellStartMs: number
  /** Rows that have accumulated >= 3s continuous dwell */
  qualifiedRows: Set<number>
}

interface ColumnDwellResult {
  finalizationTs: number
  qualifiedRows: number[]
}

// ── Constants ────────────────────────────────────────────────────────────────

const PRICE_POLL_INTERVAL_MS = 500
const DWELL_REQUIRED_MS = 3000
const GRACE_PERIOD_SECS = 10
const MAX_INSTRUCTIONS_PER_TX = 5
const RECONNECT_DELAY_MS = 5000
const BET_SCAN_INTERVAL_MS = 10_000
const STALE_PRICE_THRESHOLD_MS = 2000

// GridBet account layout (after 8-byte discriminator)
const GRID_BET_LAYOUT = {
  owner: 8,
  assetId: 40,
  centerPrice: 42,
  priceExpo: 50,
  rowBandBps: 54,
  numRows: 56,
  targetRow: 57,
  wager: 58,
  status: 80,
  finalizationTs: 89,
}

// ── Grid Resolver Service ────────────────────────────────────────────────────

export class GridResolverService {
  private connection: Connection
  private resolverKeypair: Keypair
  private running = false

  // Active bets grouped by finalizationTs
  // Map<finalizationTs, Map<targetRow, TrackedBet[]>>
  private betsByColumn: Map<number, Map<number, TrackedBet[]>> = new Map()

  // Dwell tracking per finalizationTs
  private dwellByColumn: Map<number, DwellState> = new Map()

  // Published column results for the /grid/columns API
  private columnResults: Map<number, ColumnDwellResult> = new Map()

  // Timers
  private priceTickTimer: ReturnType<typeof setInterval> | null = null
  private betScanTimer: ReturnType<typeof setInterval> | null = null
  private logSubscriptionId: number | null = null

  // Latest price state
  private latestPrice: bigint | null = null
  private latestPriceExpo: number = 0
  private latestPriceTs: number = 0 // ms timestamp of last price update

  // Hermes client for price polling
  private hermesClient: HermesClient

  // Track which bets we've already processed (resolve/expire/cancel)
  private processedBets: Set<string> = new Set()

  constructor(connection: Connection, resolverKeypair: Keypair) {
    this.connection = connection
    this.resolverKeypair = resolverKeypair
    this.hermesClient = new HermesClient(config.hermesEndpoint, {})
  }

  async start() {
    this.running = true
    console.log(`[grid-resolver] Service started, resolver=${this.resolverKeypair.publicKey.toBase58()}`)

    // Initial scan for existing active bets
    await this.scanForActiveBets()

    // Subscribe to program logs for new bets
    this.subscribeLogs()

    // Start price polling loop
    this.priceTickTimer = setInterval(() => this.priceTick(), PRICE_POLL_INTERVAL_MS)

    // Periodic scan for bets we may have missed
    this.betScanTimer = setInterval(() => this.scanForActiveBets(), BET_SCAN_INTERVAL_MS)
  }

  async stop() {
    this.running = false

    if (this.priceTickTimer) {
      clearInterval(this.priceTickTimer)
      this.priceTickTimer = null
    }
    if (this.betScanTimer) {
      clearInterval(this.betScanTimer)
      this.betScanTimer = null
    }
    if (this.logSubscriptionId !== null) {
      try {
        await this.connection.removeOnLogsListener(this.logSubscriptionId)
      } catch (err) {
        console.error('[grid-resolver] Error removing log listener:', err)
      }
      this.logSubscriptionId = null
    }

    console.log('[grid-resolver] Service stopped')
  }

  /** Get column dwell results for the /grid/columns API */
  getColumnResults(): ColumnDwellResult[] {
    const now = Math.floor(Date.now() / 1000)
    const results: ColumnDwellResult[] = []

    for (const [ts, result] of this.columnResults) {
      // Keep results for up to 60s after finalization for frontend rendering
      if (now - ts < 60) {
        results.push(result)
      } else {
        this.columnResults.delete(ts)
      }
    }

    return results
  }

  // ── Log Subscription ────────────────────────────────────────────────────

  private subscribeLogs(): void {
    try {
      this.logSubscriptionId = this.connection.onLogs(
        PROGRAM_ID,
        async (logs) => {
          // Check for GridBetPlaced or PositionClosed events
          const hasGridBet = logs.logs.some(l => l.includes('GridBetPlaced'))
          const hasPositionClosed = logs.logs.some(l => l.includes('PositionClosed'))

          if (hasGridBet) {
            // Re-scan to pick up the new bet
            // (Parsing binary event data from logs is fragile — scanning is more reliable)
            await this.scanForActiveBets()
          }

          if (hasPositionClosed) {
            // A position was closed — cancel any un-finalized bets for that user
            await this.handlePositionClosed(logs.signature)
          }
        },
        'confirmed'
      )
      console.log(`[grid-resolver] Subscribed to program logs (id=${this.logSubscriptionId})`)
    } catch (err) {
      console.error('[grid-resolver] Failed to subscribe to logs:', err)
      setTimeout(() => {
        if (this.running) this.subscribeLogs()
      }, RECONNECT_DELAY_MS)
    }
  }

  // ── Bet Scanning ────────────────────────────────────────────────────────

  private async scanForActiveBets(): Promise<void> {
    try {
      // Fetch all GridBet-sized accounts (108 bytes) and filter by status in code
      const allAccounts = await this.connection.getProgramAccounts(PROGRAM_ID, {
        filters: [
          { dataSize: 108 },
        ],
      })

      const now = Math.floor(Date.now() / 1000)
      const newBetsByColumn: Map<number, Map<number, TrackedBet[]>> = new Map()

      for (const { account } of allAccounts) {
        try {
          const data = account.data as Buffer
          if (data.length < 99) continue

          const status = data.readUInt8(GRID_BET_LAYOUT.status)
          if (status !== 0) continue // Only track Active bets

          const finalizationTs = Number(data.readBigInt64LE(GRID_BET_LAYOUT.finalizationTs))

          // Skip bets that are way past grace period (already should be processed)
          if (finalizationTs + GRACE_PERIOD_SECS + 60 < now) continue

          const bet: TrackedBet = {
            owner: new PublicKey(data.subarray(GRID_BET_LAYOUT.owner, GRID_BET_LAYOUT.owner + 32)),
            assetId: data.readUInt16LE(GRID_BET_LAYOUT.assetId),
            targetRow: data.readUInt8(GRID_BET_LAYOUT.targetRow),
            finalizationTs,
            centerPrice: data.readBigInt64LE(GRID_BET_LAYOUT.centerPrice),
            priceExpo: data.readInt32LE(GRID_BET_LAYOUT.priceExpo),
            rowBandBps: data.readUInt16LE(GRID_BET_LAYOUT.rowBandBps),
            numRows: data.readUInt8(GRID_BET_LAYOUT.numRows),
            wager: data.readBigUInt64LE(GRID_BET_LAYOUT.wager),
          }

          if (!newBetsByColumn.has(finalizationTs)) {
            newBetsByColumn.set(finalizationTs, new Map())
          }
          const colMap = newBetsByColumn.get(finalizationTs)!
          if (!colMap.has(bet.targetRow)) {
            colMap.set(bet.targetRow, [])
          }
          colMap.get(bet.targetRow)!.push(bet)
        } catch {
          // Skip malformed accounts
        }
      }

      this.betsByColumn = newBetsByColumn

      const totalBets = Array.from(newBetsByColumn.values())
        .reduce((sum, col) => sum + Array.from(col.values()).reduce((s, bets) => s + bets.length, 0), 0)

      if (totalBets > 0) {
        console.log(`[grid-resolver] Tracking ${totalBets} active bets across ${newBetsByColumn.size} columns`)
      }
    } catch (err) {
      console.error('[grid-resolver] Error scanning for active bets:', err)
    }
  }

  // ── Price Polling + Dwell Tracking ──────────────────────────────────────

  private async priceTick(): Promise<void> {
    if (!this.running) return
    if (this.betsByColumn.size === 0) return

    try {
      // Get the asset ID from the first tracked bet (assume single asset for now)
      const firstColumn = this.betsByColumn.values().next().value
      if (!firstColumn) return
      const firstBets = firstColumn.values().next().value
      if (!firstBets || firstBets.length === 0) return

      const { assetId } = firstBets[0]

      // Import asset cache dynamically to avoid circular deps
      const { assetCache } = await import('./asset-cache.js')
      const asset = assetCache.getAsset(assetId)
      if (!asset) return

      const priceUpdates = await this.hermesClient.getLatestPriceUpdates([asset.feedId])
      if (!priceUpdates?.parsed?.[0]) return

      const parsed = priceUpdates.parsed[0]
      this.latestPrice = BigInt(parsed.price.price)
      this.latestPriceExpo = parsed.price.expo
      this.latestPriceTs = Date.now()

      // Update dwell tracking for each column with active bets
      this.updateDwellTracking()

      // Check for columns that need resolution
      await this.processFinalizingColumns()
    } catch (err) {
      // Don't spam logs on transient price fetch failures
      if (this.running) {
        console.error('[grid-resolver] Price tick error:', (err as Error).message)
      }
    }
  }

  private updateDwellTracking(): void {
    if (this.latestPrice === null) return

    const now = Date.now()
    const nowSecs = Math.floor(now / 1000)

    // Check if price is stale
    if (now - this.latestPriceTs > STALE_PRICE_THRESHOLD_MS) return

    for (const [finalizationTs, rowMap] of this.betsByColumn) {
      // Only track dwell for columns that haven't finalized yet
      if (finalizationTs <= nowSecs) continue

      // Use the center price and band params from the first bet in this column
      // (all bets in a column share the same center price)
      let centerPrice: bigint | null = null
      let rowBandBps = 5
      let numRows = 7

      for (const bets of rowMap.values()) {
        if (bets.length > 0) {
          centerPrice = bets[0].centerPrice
          rowBandBps = bets[0].rowBandBps
          numRows = bets[0].numRows
          break
        }
      }

      if (centerPrice === null) continue

      // Determine which row the current price falls into
      const currentRow = this.priceToRow(centerPrice, rowBandBps, numRows, this.latestPrice)

      let dwell = this.dwellByColumn.get(finalizationTs)
      if (!dwell) {
        dwell = {
          currentRow: null,
          dwellStartMs: now,
          qualifiedRows: new Set(),
        }
        this.dwellByColumn.set(finalizationTs, dwell)
      }

      if (currentRow !== dwell.currentRow) {
        // Row changed — reset dwell timer
        dwell.currentRow = currentRow
        dwell.dwellStartMs = now
      } else if (currentRow !== null) {
        // Same row — check if we've accumulated enough dwell time
        const dwellMs = now - dwell.dwellStartMs
        if (dwellMs >= DWELL_REQUIRED_MS) {
          dwell.qualifiedRows.add(currentRow)
        }
      }

      // Update column results for the API
      this.columnResults.set(finalizationTs, {
        finalizationTs,
        qualifiedRows: Array.from(dwell.qualifiedRows),
      })
    }
  }

  /** Port of on-chain price_to_row logic */
  private priceToRow(centerPrice: bigint, rowBandBps: number, numRows: number, price: bigint): number | null {
    const centerAbs = centerPrice < 0n ? -centerPrice : centerPrice
    const bandSize = (centerAbs * BigInt(rowBandBps)) / 10000n

    if (bandSize === 0n) return null

    const centerRow = Math.floor(numRows / 2) // 3 for 7 rows

    // Price offset from center in terms of band units
    // Row 0 = highest price, row 6 = lowest price
    const priceDiff = price - centerPrice
    const rowOffset = -priceDiff / bandSize

    const rowIndex = BigInt(centerRow) + rowOffset

    if (rowIndex < 0n || rowIndex >= BigInt(numRows)) return null

    // Verify price is within the row's band
    const rowCenterOffset = rowIndex - BigInt(centerRow)
    const rowUpper = centerPrice - rowCenterOffset * bandSize + bandSize / 2n
    const rowLower = centerPrice - rowCenterOffset * bandSize - bandSize / 2n

    if (price >= rowLower && price <= rowUpper) {
      return Number(rowIndex)
    }
    return null
  }

  // ── Column Finalization ─────────────────────────────────────────────────

  private async processFinalizingColumns(): Promise<void> {
    const nowSecs = Math.floor(Date.now() / 1000)

    for (const [finalizationTs, rowMap] of this.betsByColumn) {
      // Column hasn't finalized yet
      if (finalizationTs > nowSecs) continue

      // Past grace period — still process (permissionless expire)
      const withinGrace = nowSecs <= finalizationTs + GRACE_PERIOD_SECS

      // Get dwell results for this column
      const dwell = this.dwellByColumn.get(finalizationTs)
      const qualifiedRows = dwell?.qualifiedRows ?? new Set<number>()

      // Build resolve/expire instructions
      const resolveInstructions: { bet: TrackedBet; type: 'resolve' | 'expire' }[] = []

      for (const [targetRow, bets] of rowMap) {
        for (const bet of bets) {
          const betKey = `${bet.owner.toBase58()}-${finalizationTs}-${targetRow}`
          if (this.processedBets.has(betKey)) continue

          if (qualifiedRows.has(targetRow)) {
            // Row qualified — resolve (win)
            resolveInstructions.push({ bet, type: 'resolve' })
          } else {
            // Row not qualified — expire (lose)
            resolveInstructions.push({ bet, type: 'expire' })
          }
        }
      }

      if (resolveInstructions.length === 0) continue

      // Batch into transactions (max 5 instructions per tx)
      for (let i = 0; i < resolveInstructions.length; i += MAX_INSTRUCTIONS_PER_TX) {
        const batch = resolveInstructions.slice(i, i + MAX_INSTRUCTIONS_PER_TX)
        await this.sendBatchTransaction(batch)
      }

      // Clean up column from tracking
      this.betsByColumn.delete(finalizationTs)
      // Keep dwell state for a bit for the API
    }
  }

  private async sendBatchTransaction(
    batch: { bet: TrackedBet; type: 'resolve' | 'expire' }[]
  ): Promise<void> {
    try {
      const instructions = [
        ComputeBudgetProgram.setComputeUnitLimit({ units: batch.length * 50_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
      ]

      for (const { bet, type } of batch) {
        const betKey = `${bet.owner.toBase58()}-${bet.finalizationTs}-${bet.targetRow}`

        if (type === 'resolve') {
          instructions.push(
            buildResolveGridBetInstruction(
              this.resolverKeypair.publicKey,
              bet.owner,
              bet.finalizationTs,
              bet.targetRow
            )
          )
        } else {
          instructions.push(
            buildExpireGridBetInstruction(
              this.resolverKeypair.publicKey,
              bet.owner,
              bet.finalizationTs,
              bet.targetRow
            )
          )
        }

        this.processedBets.add(betKey)
      }

      const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash('confirmed')

      const messageV0 = new TransactionMessage({
        payerKey: this.resolverKeypair.publicKey,
        recentBlockhash: blockhash,
        instructions,
      }).compileToV0Message()

      const tx = new VersionedTransaction(messageV0)
      tx.sign([this.resolverKeypair])

      const resolveCount = batch.filter(b => b.type === 'resolve').length
      const expireCount = batch.filter(b => b.type === 'expire').length

      const sig = await this.connection.sendTransaction(tx, {
        skipPreflight: false,
        maxRetries: 3,
      })

      console.log(`[grid-resolver] Sent batch: ${resolveCount} resolve, ${expireCount} expire → ${sig}`)

      // Wait for confirmation
      await this.connection.confirmTransaction({
        signature: sig,
        blockhash,
        lastValidBlockHeight,
      }, 'confirmed')

      console.log(`[grid-resolver] Confirmed: ${sig}`)
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err)
      console.error(`[grid-resolver] Batch tx failed: ${errMsg}`)

      // If batch fails, unmark bets so they can be retried
      for (const { bet } of batch) {
        const betKey = `${bet.owner.toBase58()}-${bet.finalizationTs}-${bet.targetRow}`
        this.processedBets.delete(betKey)
      }
    }
  }

  // ── Position Close Handling ─────────────────────────────────────────────

  private async handlePositionClosed(signature: string): Promise<void> {
    try {
      // Fetch the transaction to find which user closed their position
      const tx = await this.connection.getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      })

      if (!tx?.transaction?.message) return

      // The first account in PositionClosed is the user (signer)
      const accountKeys = tx.transaction.message.getAccountKeys()
      const user = accountKeys.get(0)
      if (!user) return

      console.log(`[grid-resolver] Position closed for ${user.toBase58()}, cancelling un-finalized bets`)

      const nowSecs = Math.floor(Date.now() / 1000)
      const cancelBatch: TrackedBet[] = []

      // Find all un-finalized bets for this user
      for (const [finalizationTs, rowMap] of this.betsByColumn) {
        if (finalizationTs <= nowSecs) continue // Already finalized

        for (const [, bets] of rowMap) {
          for (const bet of bets) {
            if (bet.owner.equals(user)) {
              cancelBatch.push(bet)
            }
          }
        }
      }

      if (cancelBatch.length > 0) {
        // Send cancel transactions in batches
        for (let i = 0; i < cancelBatch.length; i += MAX_INSTRUCTIONS_PER_TX) {
          const batch = cancelBatch.slice(i, i + MAX_INSTRUCTIONS_PER_TX)
          await this.sendCancelTransaction(batch)
        }
      }

      // Also close the user's grid session if one exists (returns remaining funds)
      await this.closeGridSessionIfExists(user)
    } catch (err) {
      console.error('[grid-resolver] Error handling position close:', err)
    }
  }

  private async closeGridSessionIfExists(user: PublicKey): Promise<void> {
    try {
      const [sessionPDA] = deriveGridSessionPDA(user)
      const accountInfo = await this.connection.getAccountInfo(sessionPDA)
      if (!accountInfo) return // No session

      console.log(`[grid-resolver] Closing grid session for ${user.toBase58()}`)

      const closeIx = buildCloseGridSessionInstruction(
        this.resolverKeypair.publicKey,
        user
      )

      const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash('confirmed')
      const messageV0 = new TransactionMessage({
        payerKey: this.resolverKeypair.publicKey,
        recentBlockhash: blockhash,
        instructions: [
          ComputeBudgetProgram.setComputeUnitLimit({ units: 100_000 }),
          ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
          closeIx,
        ],
      }).compileToV0Message()

      const tx = new VersionedTransaction(messageV0)
      tx.sign([this.resolverKeypair])

      const sig = await this.connection.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
        maxRetries: 3,
      })
      await this.connection.confirmTransaction(
        { signature: sig, blockhash, lastValidBlockHeight },
        'confirmed'
      )
      console.log(`[grid-resolver] Grid session closed: ${sig}`)
    } catch (err) {
      console.error('[grid-resolver] Error closing grid session:', err)
    }
  }

  private async sendCancelTransaction(bets: TrackedBet[]): Promise<void> {
    try {
      const instructions = [
        ComputeBudgetProgram.setComputeUnitLimit({ units: bets.length * 50_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
      ]

      for (const bet of bets) {
        instructions.push(
          buildCancelGridBetInstruction(
            this.resolverKeypair.publicKey,
            bet.owner,
            bet.finalizationTs,
            bet.targetRow
          )
        )

        const betKey = `${bet.owner.toBase58()}-${bet.finalizationTs}-${bet.targetRow}`
        this.processedBets.add(betKey)
      }

      const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash('confirmed')

      const messageV0 = new TransactionMessage({
        payerKey: this.resolverKeypair.publicKey,
        recentBlockhash: blockhash,
        instructions,
      }).compileToV0Message()

      const tx = new VersionedTransaction(messageV0)
      tx.sign([this.resolverKeypair])

      const sig = await this.connection.sendTransaction(tx, {
        skipPreflight: false,
        maxRetries: 3,
      })

      console.log(`[grid-resolver] Cancelled ${bets.length} bets → ${sig}`)

      await this.connection.confirmTransaction({
        signature: sig,
        blockhash,
        lastValidBlockHeight,
      }, 'confirmed')

      // Remove cancelled bets from tracking
      for (const bet of bets) {
        const colMap = this.betsByColumn.get(bet.finalizationTs)
        if (colMap) {
          colMap.delete(bet.targetRow)
          if (colMap.size === 0) {
            this.betsByColumn.delete(bet.finalizationTs)
          }
        }
      }
    } catch (err) {
      console.error('[grid-resolver] Cancel tx failed:', err)

      // Unmark for retry
      for (const bet of bets) {
        const betKey = `${bet.owner.toBase58()}-${bet.finalizationTs}-${bet.targetRow}`
        this.processedBets.delete(betKey)
      }
    }
  }

  // ── Cleanup ─────────────────────────────────────────────────────────────

  /** Periodic cleanup of stale processed bet keys (memory leak prevention) */
  private cleanupProcessedBets(): void {
    // processedBets will grow unbounded — cap at 10k entries
    if (this.processedBets.size > 10_000) {
      this.processedBets.clear()
    }
  }
}
