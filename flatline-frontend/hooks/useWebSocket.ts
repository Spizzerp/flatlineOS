import { useEffect, useRef } from 'react'
import { useStore } from '@/lib/store'
import type { AmountTier, LeverageTier } from '@/types'

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || ''

// Only connect if WS_URL is configured
export function useWebSocket(walletAddress: string | null) {
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectAttemptRef = useRef(0)
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null)
  const connectRef = useRef<() => void>(() => {})

  const setPnlResult = useStore((state) => state.setPnlResult)
  const setLastTradeRecordedAt = useStore((state) => state.setLastTradeRecordedAt)
  const addSocialFeedEvent = useStore((state) => state.addSocialFeedEvent)
  const setTournamentResults = useStore((state) => state.setTournamentResults)
  const setShowTournamentResults = useStore((state) => state.setShowTournamentResults)

  // Keep connectRef.current always pointing at a fresh closure
  useEffect(() => {
    const scheduleReconnect = () => {
      const attempt = reconnectAttemptRef.current
      // Exponential backoff: 1s, 2s, 4s, 8s, 16s cap, with +-30% jitter
      const baseDelay = Math.min(1000 * Math.pow(2, attempt), 16000)
      const jitter = baseDelay * 0.3 * (Math.random() * 2 - 1)
      const delay = baseDelay + jitter

      reconnectAttemptRef.current = attempt + 1
      reconnectTimerRef.current = setTimeout(() => connectRef.current(), delay)
    }

    connectRef.current = () => {
      if (!WS_URL) return

      try {
        const ws = new WebSocket(WS_URL)
        wsRef.current = ws

        ws.onopen = () => {
          reconnectAttemptRef.current = 0
          // Subscribe to liquidations channel
          ws.send(JSON.stringify({ type: 'subscribe', channel: 'liquidations' }))
          ws.send(JSON.stringify({ type: 'subscribe', channel: 'positions' }))
          // Subscribe to user-specific events if wallet connected
          if (walletAddress) {
            ws.send(JSON.stringify({ type: 'subscribe_user', user: walletAddress }))
          }
        }

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data)

            if (msg.type === 'liquidation' && msg.data?.user === walletAddress) {
              setPnlResult({
                type: 'liquidation',
                pnl: -Number(msg.data.collateralSeized) / 1e9,
                pnlPercent: -100,
                side: msg.data.side,
                leverage: msg.data.leverage as LeverageTier,
                size: Number(msg.data.sizeUsd) / 1e6 as AmountTier,
                entryPrice: Number(msg.data.entryPrice) * 1e-8,
                signature: msg.data.signature,
              })
              setLastTradeRecordedAt(Date.now())
            }

            if (msg.type === 'position_closed' && msg.data?.user === walletAddress) {
              setPnlResult({
                type: 'closed',
                pnl: Number(msg.data.pnl) / 1e9,
                pnlPercent: msg.data.pnlPercent / 100,
                side: msg.data.side,
                leverage: msg.data.leverage as LeverageTier,
                size: Number(msg.data.sizeUsd) / 1e6 as AmountTier,
                entryPrice: Number(msg.data.entryPrice) * 1e-8,
                signature: msg.data.signature,
              })
              setLastTradeRecordedAt(Date.now())
            }

            if (msg.type === 'position_opened' && msg.data?.user === walletAddress) {
              setLastTradeRecordedAt(Date.now())
            }

            if (msg.type === 'streak_milestone' && msg.data?.user === walletAddress) {
              // Could show a toast notification here in the future
              setLastTradeRecordedAt(Date.now())
            }

            // Dispatch all events to social feed (not just user-specific)
            if (msg.type === 'position_opened' || msg.type === 'position_closed' || msg.type === 'liquidation') {
              const sizeUsd = msg.data?.sizeUsd || '0'
              addSocialFeedEvent({
                id: msg.data?.signature || `${Date.now()}`,
                type: msg.type === 'position_opened' ? 'position_opened' : msg.type === 'position_closed' ? 'position_closed' : 'liquidation',
                wallet: msg.data?.user || '',
                nonce: msg.data?.nonce,
                side: msg.data?.side || 'long',
                leverage: msg.data?.leverage || 0,
                sizeUsd,
                entryPrice: msg.data?.entryPrice,
                pnl: msg.data?.pnl || null,
                pnlPercent: msg.data?.pnlPercent || null,
                status: msg.type === 'position_opened' ? 'open' : msg.type === 'liquidation' ? 'liquidated' : 'closed',
                timestamp: new Date(msg.data?.timestamp ? msg.data.timestamp * 1000 : Date.now()).toISOString(),
                signature: msg.data?.signature || '',
              })
            }

            if (msg.type === 'tournament_ended' && msg.data) {
              setTournamentResults({
                type: msg.data.type || 'HOURLY',
                winners: msg.data.winners || [],
              })
              setShowTournamentResults(true)
            }
          } catch {
            // Ignore malformed messages
          }
        }

        ws.onclose = () => {
          scheduleReconnect()
        }

        ws.onerror = () => {
          ws.close()
        }
      } catch {
        scheduleReconnect()
      }
    }
  }, [walletAddress, setPnlResult, setLastTradeRecordedAt, addSocialFeedEvent, setTournamentResults, setShowTournamentResults])

  // Connect (and tear down + reconnect on wallet change)
  useEffect(() => {
    connectRef.current()
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
      if (wsRef.current) {
        wsRef.current.onclose = null // Prevent reconnect on intentional close
        wsRef.current.close()
      }
    }
  }, [walletAddress, setPnlResult, setLastTradeRecordedAt, addSocialFeedEvent, setTournamentResults, setShowTournamentResults])
}
