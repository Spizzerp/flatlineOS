'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { VersionedTransaction, MessageV0 } from '@solana/web3.js'
import { showTransactionToast } from '@/components/Toast/Toast'

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')
const POLL_INTERVAL_MS = 30_000

export interface InsuranceFundStats {
  totalDeposits: string
  totalDepositsSol: number
  totalShares: string
  sharePrice: number
  feeRatio: number
  cumulativeFeesReceived: string
  cumulativeFeesReceivedSol: number
}

export interface InsuranceUserShare {
  shares: string
  shareValue: string
  shareValueSol: number
  cooldownRemaining: number
  cumulativeDeposits: string
  cumulativeDepositsSol: number
  cumulativeWithdrawals: string
  cumulativeWithdrawalsSol: number
  hasAccount: boolean
}

export function useInsuranceFund() {
  const { connection } = useConnection()
  const { publicKey, signTransaction } = useWallet()
  const [stats, setStats] = useState<InsuranceFundStats | null>(null)
  const [userShare, setUserShare] = useState<InsuranceUserShare | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/insurance/stats`)
      if (!res.ok) return
      const data: InsuranceFundStats = await res.json()
      setStats(data)
    } catch {
      // Insurance stats are informational - don't break the UI
    }
  }, [])

  const fetchUserShare = useCallback(async () => {
    if (!publicKey) {
      setUserShare(null)
      return
    }

    try {
      const res = await fetch(`${BACKEND_URL}/api/insurance/user/${publicKey.toBase58()}`)
      if (!res.ok) {
        setUserShare(null)
        return
      }
      const data: InsuranceUserShare = await res.json()
      setUserShare(data)
    } catch {
      setUserShare(null)
    }
  }, [publicKey])

  const refresh = useCallback(async () => {
    setIsLoading(true)
    try {
      await Promise.all([fetchStats(), fetchUserShare()])
    } finally {
      setIsLoading(false)
    }
  }, [fetchStats, fetchUserShare])

  const deposit = useCallback(async (amountSol: number): Promise<string | null> => {
    if (!publicKey || !signTransaction) throw new Error('Wallet not connected')

    const lamports = Math.round(amountSol * 1e9)

    const res = await fetch(`${BACKEND_URL}/pyth/build-insurance-transaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'deposit',
        userPublicKey: publicKey.toBase58(),
        amount: lamports.toString(),
      }),
    })

    const data = await res.json()
    if (!res.ok || data.error) throw new Error(data.error || 'Failed to build deposit transaction')

    const txData = data.transactions[0]
    const messageBuffer = Buffer.from(txData.message, 'base64')
    const message = MessageV0.deserialize(messageBuffer)
    const tx = new VersionedTransaction(message)

    showTransactionToast('', 'info', 'Sign deposit in your wallet')
    const signed = await signTransaction(tx)

    const signature = await connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    })

    showTransactionToast(signature, 'sent')
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
    const result = await connection.confirmTransaction(
      { signature, blockhash, lastValidBlockHeight },
      'confirmed'
    )

    if (result.value.err) {
      const errorStr = JSON.stringify(result.value.err)
      showTransactionToast('', 'error', errorStr)
      throw new Error(`Transaction failed: ${errorStr}`)
    }

    showTransactionToast(signature, 'confirmed')
    await refresh()
    return signature
  }, [publicKey, signTransaction, connection, refresh])

  const withdraw = useCallback(async (sharesToBurn: number): Promise<string | null> => {
    if (!publicKey || !signTransaction) throw new Error('Wallet not connected')

    const res = await fetch(`${BACKEND_URL}/pyth/build-insurance-transaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'withdraw',
        userPublicKey: publicKey.toBase58(),
        amount: sharesToBurn.toString(),
      }),
    })

    const data = await res.json()
    if (!res.ok || data.error) throw new Error(data.error || 'Failed to build withdraw transaction')

    const txData = data.transactions[0]
    const messageBuffer = Buffer.from(txData.message, 'base64')
    const message = MessageV0.deserialize(messageBuffer)
    const tx = new VersionedTransaction(message)

    showTransactionToast('', 'info', 'Sign withdrawal in your wallet')
    const signed = await signTransaction(tx)

    const signature = await connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    })

    showTransactionToast(signature, 'sent')
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
    const result = await connection.confirmTransaction(
      { signature, blockhash, lastValidBlockHeight },
      'confirmed'
    )

    if (result.value.err) {
      const errorStr = JSON.stringify(result.value.err)
      showTransactionToast('', 'error', errorStr)
      throw new Error(`Transaction failed: ${errorStr}`)
    }

    showTransactionToast(signature, 'confirmed')
    await refresh()
    return signature
  }, [publicKey, signTransaction, connection, refresh])

  // Initial fetch and polling
  useEffect(() => {
    refresh()
    intervalRef.current = setInterval(refresh, POLL_INTERVAL_MS)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [refresh])

  return {
    stats,
    userShare,
    isLoading,
    refresh,
    deposit,
    withdraw,
  }
}
