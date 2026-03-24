'use client'

import { useState, useCallback } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { Transaction, SendTransactionError, PublicKey } from '@solana/web3.js'
import type { TransactionStatus, TransactionState, PendingAction, PositionSide, AmountTier, LeverageTier } from '@/types'
import { executePositionTransaction, BrowserWallet } from '@/lib/pyth-pull'
import { parseTransactionError, showTransactionToast } from '@/components/Toast/Toast'
import { CONFIRMATION_COMMITMENT, MAX_RETRIES } from '@/lib/constants'

const initialState: TransactionState = {
  status: 'idle',
  signature: null,
  error: null,
  pendingAction: null,
}

export function useTransaction() {
  const { connection } = useConnection()
  const { publicKey, signTransaction, signAllTransactions } = useWallet()
  const [state, setState] = useState<TransactionState>(initialState)

  const setStatus = (status: TransactionStatus) => {
    setState(prev => ({ ...prev, status }))
  }

  const setError = (error: string) => {
    setState(prev => ({ ...prev, status: 'failed', error }))
  }

  const reset = useCallback(() => {
    setState(initialState)
  }, [])

  const setPendingAction = useCallback((action: PendingAction | null) => {
    setState(prev => ({ ...prev, pendingAction: action }))
  }, [])

  /**
   * Execute a transaction with full status tracking
   */
  const execute = useCallback(async (
    buildTransaction: () => Promise<Transaction>,
    onSuccess?: (signature: string) => void,
    onError?: (error: string) => void
  ): Promise<string | null> => {
    if (!publicKey || !signTransaction) {
      setError('Wallet not connected')
      onError?.('Wallet not connected')
      return null
    }

    try {
      // Building transaction
      setStatus('building')
      const transaction = await buildTransaction()

      // Awaiting signature
      setStatus('awaiting_signature')
      const signedTransaction = await signTransaction(transaction)

      // Sending transaction
      setStatus('sending')
      const signature = await connection.sendRawTransaction(
        signedTransaction.serialize(),
        {
          skipPreflight: false,
          preflightCommitment: 'processed',
          maxRetries: MAX_RETRIES,
        }
      )

      setState(prev => ({ ...prev, signature }))

      // Confirming transaction
      setStatus('confirming')
      const confirmation = await connection.confirmTransaction(
        {
          signature,
          blockhash: transaction.recentBlockhash!,
          lastValidBlockHeight: transaction.lastValidBlockHeight!,
        },
        CONFIRMATION_COMMITMENT
      )

      if (confirmation.value.err) {
        const errorMsg = `Transaction failed: ${JSON.stringify(confirmation.value.err)}`
        setError(errorMsg)
        onError?.(errorMsg)
        return null
      }

      // Confirmed successfully
      setState(prev => ({
        ...prev,
        status: 'confirmed',
        error: null,
      }))

      onSuccess?.(signature)
      return signature

    } catch (error) {
      let errorMessage = 'Transaction failed'

      if (error instanceof SendTransactionError) {
        errorMessage = `Send failed: ${error.message}`
      } else if (error instanceof Error) {
        if (error.message.includes('User rejected')) {
          errorMessage = 'Transaction rejected by user'
        } else if (error.message.includes('insufficient')) {
          errorMessage = 'Insufficient balance'
        } else {
          errorMessage = error.message
        }
      }

      setError(errorMessage)
      onError?.(errorMessage)
      return null
    }
  }, [connection, publicKey, signTransaction])

  /**
   * Open a position using Pyth pull oracle via API
   */
  const openPosition = useCallback(async (
    side: PositionSide,
    size: AmountTier,
    leverage: LeverageTier,
    nonce: number = 0,
    assetId: number = 0,
    gridBudgetLamports: number = 0
  ): Promise<string | null> => {
    if (!publicKey || !signTransaction) {
      setError('Wallet not connected')
      return null
    }

    setPendingAction({
      type: 'open_position',
      side,
      size,
      leverage,
      nonce,
    })

    try {
      setStatus('building')

      // Create wallet adapter
      const wallet: BrowserWallet = {
        publicKey,
        signTransaction,
        ...(signAllTransactions ? { signAllTransactions } : {}),
      }

      setStatus('awaiting_signature')

      // Convert size number to string format expected by API ('$1', '$5', '$10', etc.)
      const sizeStr = `$${size}` as '$1' | '$5' | '$10' | '$15' | '$20' | '$25' | '$50'

      // Execute via API route which handles Pyth price updates
      const signatures = await executePositionTransaction(
        connection,
        wallet,
        'open',
        { assetId, side, size: sizeStr, leverage, nonce, gridBudgetLamports }
      )

      const signature = signatures[signatures.length - 1]
      setState(prev => ({ ...prev, signature, status: 'confirmed' }))
      console.log('Position opened:', signature)
      return signature

    } catch (error) {
      console.error('Failed to open position:', error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      const parsed = parseTransactionError(errorStr)
      setError(parsed.message)
      // Show error toast with parsed message
      showTransactionToast('', 'error', errorStr)
      return null
    }
  }, [connection, publicKey, signTransaction, signAllTransactions, setPendingAction])

  /**
   * Close a position using Pyth pull oracle via API
   */
  const closePosition = useCallback(async (
    nonce: number = 0,
    assetId: number = 0
  ): Promise<string | null> => {
    if (!publicKey || !signTransaction) {
      setError('Wallet not connected')
      return null
    }

    setPendingAction({
      type: 'close_position',
      nonce,
      assetId,
    })

    try {
      setStatus('building')

      // Create wallet adapter
      const wallet: BrowserWallet = {
        publicKey,
        signTransaction,
        ...(signAllTransactions ? { signAllTransactions } : {}),
      }

      setStatus('awaiting_signature')

      // Execute via API route which handles Pyth price updates
      const signatures = await executePositionTransaction(
        connection,
        wallet,
        'close',
        { nonce, assetId }
      )

      const signature = signatures[signatures.length - 1]
      setState(prev => ({ ...prev, signature, status: 'confirmed' }))
      console.log('Position closed:', signature)
      return signature

    } catch (error) {
      console.error('Failed to close position:', error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      const parsed = parseTransactionError(errorStr)
      setError(parsed.message)
      // Show error toast with parsed message
      showTransactionToast('', 'error', errorStr)
      return null
    }
  }, [connection, publicKey, signTransaction, signAllTransactions, setPendingAction])

  return {
    state,
    status: state.status,
    signature: state.signature,
    error: state.error,
    pendingAction: state.pendingAction,
    isLoading: ['building', 'awaiting_signature', 'sending', 'confirming'].includes(state.status),
    isSuccess: state.status === 'confirmed',
    isError: state.status === 'failed',
    execute,
    openPosition,
    closePosition,
    setPendingAction,
    reset,
  }
}

/**
 * Hook to track transaction status with polling
 */
export function useTransactionStatus(signature: string | null) {
  const { connection } = useConnection()
  const [status, setStatus] = useState<'pending' | 'confirmed' | 'failed'>('pending')
  const [confirmations, setConfirmations] = useState(0)

  const checkStatus = useCallback(async () => {
    if (!signature) return

    try {
      const result = await connection.getSignatureStatus(signature)
      if (result.value) {
        if (result.value.err) {
          setStatus('failed')
        } else if (result.value.confirmationStatus === 'confirmed' || result.value.confirmationStatus === 'finalized') {
          setStatus('confirmed')
          setConfirmations(result.value.confirmations ?? 0)
        }
      }
    } catch (error) {
      console.error('Error checking transaction status:', error)
    }
  }, [connection, signature])

  return {
    status,
    confirmations,
    checkStatus,
  }
}
