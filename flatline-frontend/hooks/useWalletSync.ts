'use client'

import { useEffect } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { useConnection } from '@solana/wallet-adapter-react'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'
import { useStore } from '@/lib/store'

/**
 * Bridge between Solana wallet adapter and Zustand store.
 * Syncs wallet connection state and SOL balance.
 */
export function useWalletSync() {
  const { publicKey, connected } = useWallet()
  const { connection } = useConnection()

  const connectWallet = useStore((state) => state.connectWallet)
  const disconnectWallet = useStore((state) => state.disconnectWallet)
  const setSolBalance = useStore((state) => state.setSolBalance)

  // Sync connection state
  useEffect(() => {
    if (connected && publicKey) {
      connectWallet(publicKey.toBase58())
    } else {
      disconnectWallet()
    }
  }, [connected, publicKey, connectWallet, disconnectWallet])

  // Fetch and sync SOL balance
  useEffect(() => {
    if (!publicKey || !connected) {
      setSolBalance(null)
      return
    }

    let cancelled = false

    const fetchBalance = async () => {
      const maxRetries = 3
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        if (cancelled) return
        try {
          const balance = await connection.getBalance(publicKey)
          if (!cancelled) {
            setSolBalance(balance / LAMPORTS_PER_SOL)
          }
          return
        } catch (error) {
          // On 429, back off more aggressively (2s, 6s, 18s)
          const is429 = String(error).includes('429')
          const baseDelay = is429 ? 2000 : 1000
          const backoff = baseDelay * 3 ** attempt
          console.warn(`[WalletSync] Balance fetch attempt ${attempt + 1}/${maxRetries} failed${is429 ? ' (rate limited)' : ''}`)
          if (attempt < maxRetries - 1 && !cancelled) {
            await new Promise((r) => setTimeout(r, backoff))
          }
        }
      }
      if (!cancelled) {
        setSolBalance(null)
      }
    }

    // Fetch immediately
    fetchBalance()

    // Set up subscription for balance changes
    const subscriptionId = connection.onAccountChange(
      publicKey,
      (accountInfo) => {
        if (!cancelled) {
          setSolBalance(accountInfo.lamports / LAMPORTS_PER_SOL)
        }
      },
      'confirmed'
    )

    return () => {
      cancelled = true
      connection.removeAccountChangeListener(subscriptionId)
    }
  }, [publicKey, connected, connection, setSolBalance])
}
