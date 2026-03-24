'use client'

import { useState } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { useStore } from '@/lib/store'
import { createWalletForPyth, initializeGridSession, topUpGridSession } from '@/lib/pyth-pull'

const DEPOSIT_OPTIONS = [
  { label: '0.1', lamports: BigInt(100_000_000) },
  { label: '0.25', lamports: BigInt(250_000_000) },
  { label: '0.5', lamports: BigInt(500_000_000) },
]

export function GridSessionPrompt() {
  const { connection } = useConnection()
  const { publicKey, signTransaction, signAllTransactions } = useWallet()
  const gridMode = useStore((s) => s.gridMode)
  const gridSession = useStore((s) => s.gridSession)
  const position = useStore((s) => s.position)
  const walletAddress = useStore((s) => s.walletAddress)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!gridMode || !walletAddress || !position?.isOnChain) return null
  if (!publicKey || !signTransaction) return null

  const hasActiveSession = gridSession?.isActive && gridSession.expiresAt > Date.now() / 1000
  const balanceLamports = hasActiveSession ? parseInt(gridSession!.balanceLamports) : 0
  const balanceSol = balanceLamports / 1e9

  const handleFund = async (lamports: bigint) => {
    setLoading(true)
    setError(null)
    try {
      const wallet = createWalletForPyth(publicKey, signTransaction as any, signAllTransactions as any)
      if (hasActiveSession) {
        await topUpGridSession(connection, wallet, lamports)
      } else {
        await initializeGridSession(connection, wallet, lamports)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed'
      setError(msg)
      console.error('[GridSessionPrompt] Failed:', err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center justify-center gap-2 px-4 py-2 bg-black/80 border border-[#333] rounded-lg text-xs font-mono">
      {hasActiveSession ? (
        <span className="text-[#1BE6B3]">
          Budget: {balanceSol.toFixed(3)} SOL
        </span>
      ) : (
        <span className="text-[#888]">Fund session for instant bets</span>
      )}
      <span className="text-[#555]">|</span>
      {DEPOSIT_OPTIONS.map((opt) => (
        <button
          key={opt.label}
          onClick={() => handleFund(opt.lamports)}
          disabled={loading}
          className="px-2 py-1 border border-[#1BE6B3] text-[#1BE6B3] rounded hover:bg-[#1BE6B3]/10 transition-colors disabled:opacity-50"
        >
          {loading ? '...' : `+${opt.label}`}
        </button>
      ))}
      {error && <span className="text-red-400 truncate max-w-[200px]">{error}</span>}
    </div>
  )
}
