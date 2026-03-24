import { Redis } from 'ioredis'
import { config } from '../config.js'

interface RedisPublisher {
  publish(channel: string, data: unknown): Promise<void>
}

let client: Redis | null = null
let warnedNoRedis = false

function getClient(): Redis | null {
  if (!config.redisUrl) {
    if (!warnedNoRedis) {
      warnedNoRedis = true
      console.warn('[redis] REDIS_URL not set - event publishing disabled')
    }
    return null
  }
  if (!client) {
    client = new Redis(config.redisUrl, { lazyConnect: true })
    client.on('error', (err: Error) => {
      console.error('[redis] Connection error:', err.message)
    })
    client.connect().catch((err: Error) => {
      console.error('[redis] Failed to connect:', err.message)
    })
  }
  return client
}

export const redisPublisher: RedisPublisher = {
  async publish(channel: string, data: unknown): Promise<void> {
    const redis = getClient()
    if (!redis) return
    try {
      await redis.publish(channel, JSON.stringify(data))
    } catch (err) {
      console.error(`[redis] Failed to publish to ${channel}:`, err)
    }
  },
}

export async function shutdown(): Promise<void> {
  if (client) {
    await client.quit()
    client = null
  }
}
