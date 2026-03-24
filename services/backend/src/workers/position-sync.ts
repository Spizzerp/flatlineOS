import { Connection, PublicKey } from '@solana/web3.js'
import { PrismaClient } from '@prisma/client'
import { TransactionRecorder } from '../services/transaction-recorder.js'
import { LeaderboardService } from '../services/leaderboard.js'
import { config } from '../config.js'

const PROGRAM_ID = new PublicKey(config.programId)
const RECONNECT_DELAY_MS = 5000

export class PositionSyncWorker {
  private connection: Connection
  private prisma: PrismaClient
  private recorder: TransactionRecorder
  private subscriptionId: number | null = null
  private stopped = false

  constructor(
    connection: Connection,
    prisma: PrismaClient,
    leaderboardService: LeaderboardService
  ) {
    this.connection = connection
    this.prisma = prisma
    this.recorder = new TransactionRecorder(connection, prisma, leaderboardService)
  }

  async start(): Promise<void> {
    console.log('[PositionSyncWorker] Starting...')
    this.stopped = false

    // Subscribe to program logs for real-time events
    this.subscribeLogs()

    // Initial backfill of recent transactions
    await this.syncRecentTransactions()
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.subscriptionId !== null) {
      try {
        await this.connection.removeOnLogsListener(this.subscriptionId)
      } catch (err) {
        console.error('[PositionSyncWorker] Error removing log listener:', err)
      }
      this.subscriptionId = null
    }
    console.log('[PositionSyncWorker] Stopped')
  }

  private subscribeLogs(): void {
    try {
      this.subscriptionId = this.connection.onLogs(
        PROGRAM_ID,
        async (logs) => {
          try {
            await this.recorder.recordTransaction(logs.signature)
          } catch (error) {
            console.error('[PositionSyncWorker] Error processing log event:', error)
          }
        },
        'confirmed'
      )
      console.log(`[PositionSyncWorker] Subscribed to program logs (subscription: ${this.subscriptionId})`)
    } catch (err) {
      console.error('[PositionSyncWorker] Failed to subscribe to logs:', err)
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped) return
    console.log(`[PositionSyncWorker] Reconnecting in ${RECONNECT_DELAY_MS}ms...`)
    setTimeout(() => {
      if (!this.stopped) {
        this.subscribeLogs()
      }
    }, RECONNECT_DELAY_MS)
  }

  private async syncRecentTransactions(): Promise<void> {
    console.log('[PositionSyncWorker] Syncing recent transactions...')

    // Get last synced signature
    const syncState = await this.prisma.syncState.findUnique({
      where: { key: 'last_synced_signature' },
    })

    const options: { limit: number; until?: string } = { limit: 100 }
    if (syncState?.value) {
      options.until = syncState.value
    }

    try {
      const signatures = await this.connection.getSignaturesForAddress(
        PROGRAM_ID,
        options
      )

      console.log(`[PositionSyncWorker] Found ${signatures.length} transactions to process`)

      // Process in reverse order (oldest first)
      for (const sig of signatures.reverse()) {
        if (this.stopped) break
        try {
          await this.recorder.recordTransaction(sig.signature)
        } catch (err) {
          console.error(`[PositionSyncWorker] Error processing tx ${sig.signature}:`, err)
        }
      }

      // Update sync state with most recent signature
      if (signatures.length > 0) {
        await this.prisma.syncState.upsert({
          where: { key: 'last_synced_signature' },
          update: { value: signatures[0].signature },
          create: { key: 'last_synced_signature', value: signatures[0].signature },
        })
      }
    } catch (error) {
      console.error('[PositionSyncWorker] Error syncing transactions:', error)
    }
  }
}
