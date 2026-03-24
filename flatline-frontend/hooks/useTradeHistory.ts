'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { useStore } from '@/lib/store'
import type { TradeHistoryResponse, DisplayTrade } from '@/types'

const LAMPORTS_PER_SOL = 1_000_000_000
const MICRO_USD = 1_000_000
const PAGE_SIZE = 10

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

function convertEntry(raw: TradeHistoryResponse['positions'][0], solPrice: number): DisplayTrade {
  const priceMultiplier = Math.pow(10, raw.priceExpo)
  return {
    id: raw.id,
    signature: raw.signature,
    closeSignature: raw.closeSignature,
    side: raw.side,
    leverage: raw.leverage,
    displaySizeUsd: Number(BigInt(raw.sizeUsd)) / MICRO_USD,
    displayEntryPrice: Number(BigInt(raw.entryPrice)) * priceMultiplier,
    displayExitPrice: raw.exitPrice ? Number(BigInt(raw.exitPrice)) * priceMultiplier : null,
    displayPnlUsd: raw.pnl ? (Number(BigInt(raw.pnl)) / LAMPORTS_PER_SOL) * solPrice : null,
    displayPnlPercent: raw.pnlPercent !== null ? raw.pnlPercent / 100 : null,
    status: raw.status,
    openedAt: raw.openedAt,
    closedAt: raw.closedAt,
  }
}

export function useTradeHistory() {
  const { publicKey } = useWallet()
  const lastTradeRecordedAt = useStore((state) => state.lastTradeRecordedAt)
  const priceRef = useRef(useStore.getState().currentPrice || 200)
  useEffect(() => useStore.subscribe((s) => { priceRef.current = s.currentPrice || 200 }), [])

  const [entries, setEntries] = useState<DisplayTrade[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [isLoading, setIsLoading] = useState(false)

  const fetchHistory = useCallback(async (pageNum: number) => {
    if (!publicKey) {
      setEntries([])
      setTotal(0)
      return
    }

    setIsLoading(true)
    try {
      const offset = pageNum * PAGE_SIZE
      const response = await fetch(
        `${BACKEND_URL}/api/positions/${publicKey.toBase58()}/history?limit=${PAGE_SIZE}&offset=${offset}`
      )

      if (!response.ok) {
        if (response.status === 404) {
          setEntries([])
          setTotal(0)
          return
        }
        throw new Error(`Failed to fetch: ${response.status}`)
      }

      const data: TradeHistoryResponse = await response.json()
      const solPrice = priceRef.current
      setEntries(data.positions.map((p) => convertEntry(p, solPrice)))
      setTotal(data.total)
    } catch (err) {
      console.warn('[useTradeHistory] Error:', err)
      setEntries([])
      setTotal(0)
    } finally {
      setIsLoading(false)
    }
  }, [publicKey])

  // Refetch when page changes, wallet changes, or a new trade is recorded
  useEffect(() => {
    fetchHistory(page)
  }, [fetchHistory, page, lastTradeRecordedAt])

  // Reset to page 0 when wallet changes
  useEffect(() => {
    setPage(0)
  }, [publicKey])

  const refresh = useCallback(() => fetchHistory(page), [fetchHistory, page])
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return {
    entries,
    total,
    page,
    setPage,
    totalPages,
    isLoading,
    refresh,
  }
}
