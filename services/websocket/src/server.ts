import { WebSocketServer, WebSocket, RawData } from 'ws'
import { createServer, IncomingMessage } from 'http'
import { Redis } from 'ioredis'
import { z } from 'zod'
import dotenv from 'dotenv'

dotenv.config()

const PORT = parseInt(process.env.PORT || process.env.WS_PORT || '3003', 10)
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379'
const MAX_CONNECTIONS = 10000
const MAX_CHANNELS_PER_CLIENT = 100
const MAX_USER_SUBS_PER_CLIENT = 10
const RATE_LIMIT_PER_SEC = 100

// Message schemas
const subscribeSchema = z.object({
  type: z.literal('subscribe'),
  channel: z.string(),
})

const subscribeUserSchema = z.object({
  type: z.literal('subscribe_user'),
  user: z.string(), // wallet address
})

const unsubscribeSchema = z.object({
  type: z.literal('unsubscribe'),
  channel: z.string().optional(),
  user: z.string().optional(),
})

const pingSchema = z.object({
  type: z.literal('ping'),
})

const incomingMessageSchema = z.union([
  subscribeSchema,
  subscribeUserSchema,
  unsubscribeSchema,
  pingSchema,
])

// Outgoing message types
interface LiquidationMessage {
  type: 'liquidation'
  data: {
    user: string
    nonce: number
    liquidator: string
    side: 'long' | 'short'
    sizeUsd: string
    leverage: number
    entryPrice: string
    liquidationPrice: string
    collateralSeized: string
    liquidatorReward: string
    timestamp: number
    signature: string
  }
}

interface PositionOpenedMessage {
  type: 'position_opened'
  data: {
    user: string
    nonce: number
    side: 'long' | 'short'
    sizeUsd: string
    leverage: number
    entryPrice: string
    liquidationPrice: string
    collateral: string
    timestamp: number
    signature: string
  }
}

interface PositionClosedMessage {
  type: 'position_closed'
  data: {
    user: string
    nonce: number
    side: 'long' | 'short'
    sizeUsd: string
    leverage: number
    entryPrice: string
    exitPrice: string
    pnl: string
    pnlPercent: number
    timestamp: number
    signature: string
  }
}

interface StreakMilestoneMessage {
  type: 'streak_milestone'
  data: {
    user: string
    streak: number
    milestone: string
    timestamp: number
  }
}

interface PongMessage {
  type: 'pong'
  timestamp: number
}

interface ErrorMessage {
  type: 'error'
  message: string
}

interface SubscribedMessage {
  type: 'subscribed'
  channel?: string
  user?: string
}

type OutgoingMessage =
  | LiquidationMessage
  | PositionOpenedMessage
  | PositionClosedMessage
  | StreakMilestoneMessage
  | PongMessage
  | ErrorMessage
  | SubscribedMessage

// Client state
interface ClientState {
  ws: WebSocket
  channels: Set<string>
  users: Set<string> // subscribed user addresses
  lastPing: number
  // Rate limiting
  messageCount: number
  messageWindowStart: number
}

// Exported for testing
export {
  incomingMessageSchema,
  MAX_CHANNELS_PER_CLIENT,
  MAX_USER_SUBS_PER_CLIENT,
  RATE_LIMIT_PER_SEC,
  MAX_CONNECTIONS,
}
export type { ClientState, OutgoingMessage }

// WebSocket Server
export class FlatlineWebSocketServer {
  private wss: WebSocketServer
  private clients: Map<WebSocket, ClientState> = new Map()
  private redis: Redis
  private redisSub: Redis
  private pingInterval: NodeJS.Timeout | null = null
  private redisMessageHandler = (channel: string, message: string) => {
    this.handleRedisMessage(channel, message)
  }

  // Reverse indexes for efficient broadcast
  private channelClients: Map<string, Set<WebSocket>> = new Map()
  private userClients: Map<string, Set<WebSocket>> = new Map()

  constructor() {
    const server = createServer((req, res) => {
      // Health check endpoint
      if (req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.end('ok')
        return
      }
      res.writeHead(404)
      res.end()
    })
    this.wss = new WebSocketServer({ server })

    this.redis = new Redis(REDIS_URL)
    this.redis.on('error', (err) => {
      console.error('Redis publisher error:', err.message)
    })

    this.redisSub = new Redis(REDIS_URL)
    this.redisSub.on('error', (err) => {
      console.error('Redis subscriber error:', err.message)
    })
    this.redisSub.on('ready', () => {
      this.setupRedis()
    })

    this.setupWebSocket()
    this.startPingInterval()

    server.listen(PORT, () => {
      console.log(`WebSocket server running on port ${PORT}`)
    })
  }

  private setupWebSocket(): void {
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      // Max connections check
      if (this.clients.size >= MAX_CONNECTIONS) {
        ws.close(1013, 'Max connections reached')
        return
      }

      console.log(`Client connected from ${req.socket.remoteAddress}`)

      // Initialize client state
      const state: ClientState = {
        ws,
        channels: new Set(),
        users: new Set(),
        lastPing: Date.now(),
        messageCount: 0,
        messageWindowStart: Date.now(),
      }
      this.clients.set(ws, state)

      // Handle messages
      ws.on('message', (data: RawData) => {
        this.handleMessage(ws, data)
      })

      // Handle close
      ws.on('close', () => {
        console.log('Client disconnected')
        this.removeClient(ws)
      })

      // Handle errors
      ws.on('error', (error) => {
        console.error('WebSocket error:', error)
        this.removeClient(ws)
      })
    })
  }

  private removeClient(ws: WebSocket): void {
    const state = this.clients.get(ws)
    if (state) {
      // Clean up reverse indexes
      for (const channel of state.channels) {
        const clients = this.channelClients.get(channel)
        if (clients) {
          clients.delete(ws)
          if (clients.size === 0) this.channelClients.delete(channel)
        }
      }
      for (const user of state.users) {
        const clients = this.userClients.get(user)
        if (clients) {
          clients.delete(ws)
          if (clients.size === 0) this.userClients.delete(user)
        }
      }
      this.clients.delete(ws)
    }
  }

  private setupRedis(): void {
    // Subscribe to Redis pub/sub channels
    this.redisSub.subscribe(
      'liquidations',
      'positions:opened',
      'positions:closed',
      'streaks',
      'tournaments:ended',
      (err) => {
        if (err) {
          console.error('Redis subscribe error:', err)
        } else {
          console.log('Subscribed to Redis channels')
        }
      }
    )

    // Guard against duplicate handlers on Redis reconnect
    this.redisSub.removeListener('message', this.redisMessageHandler)
    this.redisSub.on('message', this.redisMessageHandler)
  }

  private checkRateLimit(state: ClientState): boolean {
    const now = Date.now()
    if (now - state.messageWindowStart >= 1000) {
      state.messageCount = 0
      state.messageWindowStart = now
    }
    state.messageCount++
    return state.messageCount <= RATE_LIMIT_PER_SEC
  }

  private handleMessage(ws: WebSocket, data: RawData): void {
    try {
      const state = this.clients.get(ws)
      if (!state) return

      // Rate limiting
      if (!this.checkRateLimit(state)) {
        this.send(ws, { type: 'error', message: 'Rate limit exceeded' })
        return
      }

      const message = JSON.parse(data.toString())
      const parsed = incomingMessageSchema.safeParse(message)

      if (!parsed.success) {
        this.send(ws, { type: 'error', message: 'Invalid message format' })
        return
      }

      switch (parsed.data.type) {
        case 'subscribe':
          if (state.channels.size >= MAX_CHANNELS_PER_CLIENT) {
            this.send(ws, { type: 'error', message: 'Max channel subscriptions reached' })
            return
          }
          state.channels.add(parsed.data.channel)
          // Update reverse index
          if (!this.channelClients.has(parsed.data.channel)) {
            this.channelClients.set(parsed.data.channel, new Set())
          }
          this.channelClients.get(parsed.data.channel)!.add(ws)
          this.send(ws, { type: 'subscribed', channel: parsed.data.channel })
          console.log(`Client subscribed to channel: ${parsed.data.channel}`)
          break

        case 'subscribe_user':
          if (state.users.size >= MAX_USER_SUBS_PER_CLIENT) {
            this.send(ws, { type: 'error', message: 'Max user subscriptions reached' })
            return
          }
          state.users.add(parsed.data.user)
          // Update reverse index
          if (!this.userClients.has(parsed.data.user)) {
            this.userClients.set(parsed.data.user, new Set())
          }
          this.userClients.get(parsed.data.user)!.add(ws)
          this.send(ws, { type: 'subscribed', user: parsed.data.user })
          console.log(`Client subscribed to user: ${parsed.data.user}`)
          break

        case 'unsubscribe':
          if (parsed.data.channel) {
            state.channels.delete(parsed.data.channel)
            const clients = this.channelClients.get(parsed.data.channel)
            if (clients) {
              clients.delete(ws)
              if (clients.size === 0) this.channelClients.delete(parsed.data.channel)
            }
          }
          if (parsed.data.user) {
            state.users.delete(parsed.data.user)
            const clients = this.userClients.get(parsed.data.user)
            if (clients) {
              clients.delete(ws)
              if (clients.size === 0) this.userClients.delete(parsed.data.user)
            }
          }
          break

        case 'ping':
          state.lastPing = Date.now()
          this.send(ws, { type: 'pong', timestamp: Date.now() })
          break
      }
    } catch (error) {
      console.error('Error handling message:', error)
      this.send(ws, { type: 'error', message: 'Failed to process message' })
    }
  }

  private handleRedisMessage(channel: string, message: string): void {
    try {
      const data = JSON.parse(message)

      switch (channel) {
        case 'liquidations':
          this.broadcastToChannel('liquidations', {
            type: 'liquidation',
            data,
          } as LiquidationMessage)
          // Also broadcast to user-specific subscribers
          if (data.user) {
            this.broadcastToUser(data.user, {
              type: 'liquidation',
              data,
            } as LiquidationMessage)
          }
          break

        case 'positions:opened':
          this.broadcastToChannel('positions', {
            type: 'position_opened',
            data,
          } as PositionOpenedMessage)
          if (data.user) {
            this.broadcastToUser(data.user, {
              type: 'position_opened',
              data,
            } as PositionOpenedMessage)
          }
          break

        case 'positions:closed':
          this.broadcastToChannel('positions', {
            type: 'position_closed',
            data,
          } as PositionClosedMessage)
          if (data.user) {
            this.broadcastToUser(data.user, {
              type: 'position_closed',
              data,
            } as PositionClosedMessage)
          }
          break

        case 'streaks':
          // Broadcast streak milestones to positions channel and to the specific user
          this.broadcastToChannel('positions', {
            type: 'streak_milestone',
            data,
          } as StreakMilestoneMessage)
          if (data.user) {
            this.broadcastToUser(data.user, {
              type: 'streak_milestone',
              data,
            } as StreakMilestoneMessage)
          }
          break

        case 'tournaments:ended':
          // Broadcast tournament results to all positions channel subscribers
          this.broadcastToChannel('positions', {
            type: 'tournament_ended' as any,
            data,
          })
          break
      }
    } catch (error) {
      console.error('Error handling Redis message:', error)
    }
  }

  private broadcastToChannel(channel: string, message: OutgoingMessage): void {
    const clients = this.channelClients.get(channel)
    if (!clients) return
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        this.send(ws, message)
      }
    }
  }

  private broadcastToUser(userAddress: string, message: OutgoingMessage): void {
    const clients = this.userClients.get(userAddress)
    if (!clients) return
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        this.send(ws, message)
      }
    }
  }

  private send(ws: WebSocket, message: OutgoingMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message))
    }
  }

  private startPingInterval(): void {
    // Ping clients every 30 seconds to keep connections alive
    this.pingInterval = setInterval(() => {
      const now = Date.now()
      const timeout = 60000 // 60 seconds

      for (const [ws, state] of this.clients) {
        if (now - state.lastPing > timeout) {
          console.log('Client timed out, closing connection')
          ws.terminate()
          this.removeClient(ws)
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.ping()
        }
      }
    }, 30000)
  }

  // Public method to publish events (called by position-sync worker)
  async publishLiquidation(data: LiquidationMessage['data']): Promise<void> {
    await this.redis.publish('liquidations', JSON.stringify(data))
  }

  async publishPositionOpened(data: PositionOpenedMessage['data']): Promise<void> {
    await this.redis.publish('positions:opened', JSON.stringify(data))
  }

  async publishPositionClosed(data: PositionClosedMessage['data']): Promise<void> {
    await this.redis.publish('positions:closed', JSON.stringify(data))
  }

  async shutdown(): Promise<void> {
    if (this.pingInterval) {
      clearInterval(this.pingInterval)
    }

    // Close all client connections
    for (const [ws] of this.clients) {
      ws.close(1001, 'Server shutting down')
    }

    this.wss.close()
    await this.redis.quit()
    await this.redisSub.quit()

    console.log('WebSocket server shut down')
  }
}

// Start server
const server = new FlatlineWebSocketServer()

process.on('SIGINT', async () => {
  await server.shutdown()
  process.exit(0)
})

process.on('SIGTERM', async () => {
  await server.shutdown()
  process.exit(0)
})
