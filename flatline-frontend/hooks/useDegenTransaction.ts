'use client'

import { useState, useCallback } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { executeDegenTransaction, BrowserWallet } from '@/lib/pyth-pull'
import { parseTransactionError, showTransactionToast } from '@/components/Toast/Toast'
import { useStore } from '@/lib/store'
import type {
  DegenTxState,
  DegenSlotTxState,
  DegenTxOverallStatus,
  AmountTier,
  LeverageTier,
  PositionSide,
} from '@/types'

const initialSlotState: DegenSlotTxState = {
  status: 'pending',
  signature: null,
  error: null,
}

const initialState: DegenTxState = {
  slotStates: [{ ...initialSlotState }, { ...initialSlotState }, { ...initialSlotState }],
  overallStatus: 'idle',
}

export function useDegenTransaction() {
  const { connection } = useConnection()
  const { publicKey, signTransaction, signAllTransactions } = useWallet()
  const [state, setState] = useState<DegenTxState>(initialState)

  const reset = useCallback(() => {
    setState(initialState)
  }, [])

  const openAll = useCallback(async (
    slots: { asset: string; side: PositionSide; assetId: number }[],
    amount: AmountTier,
    leverage: LeverageTier
  ): Promise<string[] | null> => {
    if (!publicKey || !signTransaction) return null

    setState({
      slotStates: [{ ...initialSlotState }, { ...initialSlotState }, { ...initialSlotState }],
      overallStatus: 'opening',
    })

    try {
      const wallet: BrowserWallet = {
        publicKey,
        signTransaction,
        ...(signAllTransactions ? { signAllTransactions } : {}),
      }

      const sizeStr = `$${amount}` as '$1' | '$5' | '$10' | '$15' | '$20' | '$25' | '$50'

      const positions = slots.map((slot, i) => ({
        assetId: slot.assetId,
        side: slot.side,
        size: sizeStr,
        leverage,
        nonce: i,
      }))

      const signatures = await executeDegenTransaction(
        connection,
        wallet,
        'open',
        positions
      )

      // All succeeded
      setState({
        slotStates: slots.map((_, i) => ({
          status: 'confirmed' as const,
          signature: signatures[signatures.length - 1] || null,
          error: null,
        })) as [DegenSlotTxState, DegenSlotTxState, DegenSlotTxState],
        overallStatus: 'done',
      })

      return signatures
    } catch (error) {
      console.error('Degen open failed:', error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      const parsed = parseTransactionError(errorStr)

      setState({
        slotStates: [
          { status: 'failed', signature: null, error: parsed.message },
          { status: 'failed', signature: null, error: parsed.message },
          { status: 'failed', signature: null, error: parsed.message },
        ],
        overallStatus: 'partial_failure',
      })

      showTransactionToast('', 'error', errorStr)
      return null
    }
  }, [connection, publicKey, signTransaction, signAllTransactions])

  const closeAll = useCallback(async (
    positions: { assetId: number; nonce: number }[]
  ): Promise<string[] | null> => {
    if (!publicKey || !signTransaction) return null

    setState({
      slotStates: [{ ...initialSlotState }, { ...initialSlotState }, { ...initialSlotState }],
      overallStatus: 'closing',
    })

    try {
      const wallet: BrowserWallet = {
        publicKey,
        signTransaction,
        ...(signAllTransactions ? { signAllTransactions } : {}),
      }

      const positionsForTx = positions.map((p) => ({
        assetId: p.assetId,
        side: 'long' as const, // side doesn't matter for close
        nonce: p.nonce,
      }))

      const signatures = await executeDegenTransaction(
        connection,
        wallet,
        'close',
        positionsForTx
      )

      setState({
        slotStates: positions.map(() => ({
          status: 'confirmed' as const,
          signature: signatures[signatures.length - 1] || null,
          error: null,
        })) as [DegenSlotTxState, DegenSlotTxState, DegenSlotTxState],
        overallStatus: 'done',
      })

      return signatures
    } catch (error) {
      console.error('Degen close failed:', error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      const parsed = parseTransactionError(errorStr)

      setState({
        slotStates: [
          { status: 'failed', signature: null, error: parsed.message },
          { status: 'failed', signature: null, error: parsed.message },
          { status: 'failed', signature: null, error: parsed.message },
        ],
        overallStatus: 'partial_failure',
      })

      showTransactionToast('', 'error', errorStr)
      return null
    }
  }, [connection, publicKey, signTransaction, signAllTransactions])

  return {
    state,
    overallStatus: state.overallStatus,
    slotStates: state.slotStates,
    isLoading: state.overallStatus === 'opening' || state.overallStatus === 'closing',
    openAll,
    closeAll,
    reset,
  }
}
