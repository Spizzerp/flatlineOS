'use client'

import { useState, useEffect, useCallback } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { useStore } from '@/lib/store'
import { useInsuranceFund } from '@/hooks/useInsuranceFund'
import { showTransactionToast } from '@/components/Toast/Toast'

type Tab = 'overview' | 'shares'

function formatSol(sol: number): string {
  if (sol >= 1000) return sol.toFixed(1)
  if (sol >= 1) return sol.toFixed(4)
  return sol.toFixed(6)
}

function formatCooldown(seconds: number): string {
  if (seconds <= 0) return 'Ready'
  const hours = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

function LoadingSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="flex items-center justify-between py-3 px-4 rounded-xl bg-surface/50">
          <div className="w-24 h-5 bg-surface-hover rounded" />
          <div className="w-16 h-5 bg-surface-hover rounded" />
        </div>
      ))}
    </div>
  )
}

function StatRow({ label, value, subValue }: { label: string; value: string; subValue?: string }) {
  return (
    <div className="flex items-center justify-between py-3 px-4 rounded-xl bg-surface/30">
      <span className="text-sm text-text-secondary">{label}</span>
      <div className="text-right">
        <span className="text-sm font-mono text-white">{value}</span>
        {subValue && (
          <div className="text-xs text-text-muted font-mono">{subValue}</div>
        )}
      </div>
    </div>
  )
}

export function InsuranceFundModal() {
  const showInsuranceFund = useStore((state) => state.showInsuranceFund)
  const setShowInsuranceFund = useStore((state) => state.setShowInsuranceFund)
  const [tab, setTab] = useState<Tab>('overview')
  const [depositAmount, setDepositAmount] = useState('')
  const { connected } = useWallet()

  const { stats, userShare, isLoading, refresh, deposit, withdraw } = useInsuranceFund()
  const [isDepositing, setIsDepositing] = useState(false)
  const [isWithdrawing, setIsWithdrawing] = useState(false)
  const [txError, setTxError] = useState<string | null>(null)

  // Refresh when modal opens
  useEffect(() => {
    if (showInsuranceFund) {
      refresh()
    }
  }, [showInsuranceFund, refresh])

  // Escape to close
  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowInsuranceFund(false)
    },
    [setShowInsuranceFund]
  )

  useEffect(() => {
    if (showInsuranceFund) {
      document.addEventListener('keydown', handleEscape)
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.body.style.overflow = ''
    }
  }, [showInsuranceFund, handleEscape])

  if (!showInsuranceFund) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={() => setShowInsuranceFund(false)}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md animate-popup">
        {/* Outer glow */}
        <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-gradient-to-br from-blue-500/40 to-transparent" />

        {/* Modal content */}
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6 max-h-[80vh] overflow-y-auto">
            {/* Title row */}
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white tracking-wide">Insurance Fund</h2>
              <button
                onClick={() => setShowInsuranceFund(false)}
                className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 mb-6">
              {(['overview', 'shares'] as Tab[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`
                    px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200
                    ${
                      tab === t
                        ? 'bg-surface text-text-primary border border-border'
                        : 'text-text-muted hover:text-text-secondary'
                    }
                  `}
                >
                  {t === 'overview' ? 'Overview' : 'My Shares'}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            {isLoading && !stats ? (
              <LoadingSkeleton />
            ) : tab === 'overview' ? (
              <div className="space-y-2">
                <StatRow
                  label="Total Pooled"
                  value={`${formatSol(stats?.totalDepositsSol ?? 0)} SOL`}
                />
                <StatRow
                  label="Share Price"
                  value={`${(stats?.sharePrice ?? 1.0).toFixed(6)}`}
                  subValue="SOL per share"
                />
                <StatRow
                  label="Fee Ratio"
                  value={`${(stats?.feeRatio ?? 0).toFixed(2)}%`}
                  subValue="Since inception"
                />
                <StatRow
                  label="Cumulative Fees"
                  value={`${formatSol(stats?.cumulativeFeesReceivedSol ?? 0)} SOL`}
                  subValue="From trading activity"
                />
                <StatRow
                  label="Total Shares"
                  value={stats?.totalShares ?? '0'}
                />

                {/* Info note */}
                <div className="mt-4 p-3 rounded-xl bg-surface/30 border border-border/50">
                  <p className="text-xs text-text-muted leading-relaxed">
                    The insurance fund backstops the protocol against extreme losses.
                    Depositors earn a share of 5% of all trading fees. Withdrawals
                    are subject to a 24-hour cooldown after deposit.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {!connected ? (
                  <div className="py-12 text-center">
                    <div className="text-text-secondary mb-2">Wallet not connected</div>
                    <div className="text-sm text-text-muted">
                      Connect your wallet to view your insurance shares.
                    </div>
                  </div>
                ) : (
                  <>
                    {/* User stats */}
                    <div className="space-y-2">
                      <StatRow
                        label="Your Shares"
                        value={userShare?.shares ?? '0'}
                      />
                      <StatRow
                        label="Share Value"
                        value={`${formatSol(userShare?.shareValueSol ?? 0)} SOL`}
                      />
                      <StatRow
                        label="Cooldown Status"
                        value={
                          !userShare?.hasAccount
                            ? 'N/A'
                            : formatCooldown(userShare?.cooldownRemaining ?? 0)
                        }
                      />
                      <StatRow
                        label="Total Deposited"
                        value={`${formatSol(userShare?.cumulativeDepositsSol ?? 0)} SOL`}
                      />
                      <StatRow
                        label="Total Withdrawn"
                        value={`${formatSol(userShare?.cumulativeWithdrawalsSol ?? 0)} SOL`}
                      />
                    </div>

                    {/* Deposit Section */}
                    <div className="mt-4 p-4 rounded-xl bg-surface/30 border border-border/50">
                      <div className="text-xs text-text-muted uppercase tracking-wider mb-3">
                        Deposit
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          placeholder="Amount (SOL)"
                          value={depositAmount}
                          onChange={(e) => setDepositAmount(e.target.value)}
                          className="flex-1 bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-text-muted focus:outline-none focus:border-blue-500/50"
                          min="0"
                          step="0.01"
                          disabled={isDepositing}
                        />
                        <button
                          className={`px-4 py-2 text-sm font-medium rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 transition-all ${
                            isDepositing || !depositAmount || parseFloat(depositAmount) <= 0
                              ? 'opacity-50 cursor-not-allowed'
                              : 'hover:bg-blue-500/30 cursor-pointer'
                          }`}
                          disabled={isDepositing || !depositAmount || parseFloat(depositAmount) <= 0}
                          onClick={async () => {
                            const amount = parseFloat(depositAmount)
                            if (!amount || amount <= 0) return
                            setIsDepositing(true)
                            setTxError(null)
                            try {
                              await deposit(amount)
                              setDepositAmount('')
                            } catch (err) {
                              const msg = err instanceof Error ? err.message : 'Deposit failed'
                              setTxError(msg)
                              showTransactionToast('', 'error', msg)
                            } finally {
                              setIsDepositing(false)
                            }
                          }}
                        >
                          {isDepositing ? 'Depositing...' : 'Deposit'}
                        </button>
                      </div>
                    </div>

                    {/* Withdraw Section */}
                    <div className="p-4 rounded-xl bg-surface/30 border border-border/50">
                      <div className="text-xs text-text-muted uppercase tracking-wider mb-3">
                        Withdraw
                      </div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm text-text-secondary">
                          Available: {userShare?.shares ?? '0'} shares
                        </span>
                      </div>
                      {(() => {
                        const shares = Number(userShare?.shares ?? '0')
                        const cooldown = userShare?.cooldownRemaining ?? 0
                        if (shares <= 0) {
                          return (
                            <button
                              className="w-full px-4 py-2 text-sm font-medium rounded-lg bg-surface text-text-muted border border-border opacity-50 cursor-not-allowed"
                              disabled
                            >
                              No shares to withdraw
                            </button>
                          )
                        }
                        if (cooldown > 0) {
                          return (
                            <button
                              className="w-full px-4 py-2 text-sm font-medium rounded-lg bg-surface text-text-muted border border-border opacity-50 cursor-not-allowed"
                              disabled
                            >
                              Cooldown: {formatCooldown(cooldown)}
                            </button>
                          )
                        }
                        return (
                          <button
                            className={`w-full px-4 py-2 text-sm font-medium rounded-lg border transition-all ${
                              isWithdrawing
                                ? 'bg-surface text-text-muted border-border opacity-50 cursor-not-allowed'
                                : 'bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30 cursor-pointer'
                            }`}
                            disabled={isWithdrawing}
                            onClick={async () => {
                              setIsWithdrawing(true)
                              setTxError(null)
                              try {
                                await withdraw(shares)
                              } catch (err) {
                                const msg = err instanceof Error ? err.message : 'Withdrawal failed'
                                setTxError(msg)
                                showTransactionToast('', 'error', msg)
                              } finally {
                                setIsWithdrawing(false)
                              }
                            }}
                          >
                            {isWithdrawing ? 'Withdrawing...' : `Withdraw All (${shares} shares)`}
                          </button>
                        )
                      })()}
                    </div>

                    {/* Error display */}
                    {txError && (
                      <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20">
                        <p className="text-xs text-red-400">{txError}</p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Close button */}
            <button
              onClick={() => setShowInsuranceFund(false)}
              className="
                w-full mt-6 px-8 py-3 text-base font-bold rounded-xl tracking-wide
                text-text-secondary bg-surface border border-border
                shadow-[0_4px_0_0_#222222,0_4px_0_1px_#111111]
                hover:text-text-primary hover:-translate-y-0.5
                hover:shadow-[0_6px_0_0_#333333,0_6px_0_1px_#222222,0_0_15px_rgba(255,255,255,0.1)]
                active:translate-y-0.5 active:shadow-[0_1px_0_0_#222222]
                transition-all duration-200
              "
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
