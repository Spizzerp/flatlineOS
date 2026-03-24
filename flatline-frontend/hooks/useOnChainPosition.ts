'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { PublicKey, AccountInfo } from '@solana/web3.js'
import { derivePositionPDA } from '@/lib/program'
import type { OnChainPosition, PositionSide } from '@/types'

// Position account data layout (simplified - matches Anchor struct)
// Discriminator: 8 bytes
// owner: 32 bytes
// nonce: 1 byte
// side: 1 byte (enum: 0 = long, 1 = short)
// size_usd: 8 bytes (u64)
// leverage: 2 bytes (u16)
// entry_price: 8 bytes (i64)
// price_expo: 4 bytes (i32)
// liquidation_price: 8 bytes (i64)
// collateral: 8 bytes (u64)
// max_potential_payout: 8 bytes (u64) - for reserved liquidity tracking
// open_timestamp: 8 bytes (i64)
// is_active: 1 byte (bool)
// bump: 1 byte
// asset_id: 2 bytes (u16 LE) - dynamic asset registry ID
// _reserved: 22 bytes

const POSITION_ACCOUNT_SIZE = 8 + 32 + 1 + 1 + 8 + 2 + 8 + 4 + 8 + 8 + 8 + 8 + 1 + 1 + 24

function parsePositionAccount(data: Buffer): OnChainPosition | null {
  if (data.length < POSITION_ACCOUNT_SIZE) {
    return null
  }

  try {
    let offset = 8 // Skip discriminator

    const owner = new PublicKey(data.slice(offset, offset + 32)).toBase58()
    offset += 32

    const nonce = data.readUInt8(offset)
    offset += 1

    const sideValue = data.readUInt8(offset)
    const side: PositionSide = sideValue === 0 ? 'long' : 'short'
    offset += 1

    const sizeUsd = Number(data.readBigUInt64LE(offset))
    offset += 8

    const leverage = data.readUInt16LE(offset)
    offset += 2

    const entryPrice = Number(data.readBigInt64LE(offset))
    offset += 8

    const priceExpo = data.readInt32LE(offset)
    offset += 4

    const liquidationPrice = Number(data.readBigInt64LE(offset))
    offset += 8

    const collateral = Number(data.readBigUInt64LE(offset))
    offset += 8

    // max_potential_payout (u64) - used for reserved liquidity tracking
    const maxPotentialPayout = Number(data.readBigUInt64LE(offset))
    offset += 8

    const openTimestamp = Number(data.readBigInt64LE(offset))
    offset += 8

    const isActive = data.readUInt8(offset) === 1
    offset += 1

    const bump = data.readUInt8(offset)
    offset += 1

    // asset_id is now u16 LE (2 bytes)
    const assetId = data.readUInt16LE(offset)
    offset += 2

    return {
      owner,
      nonce,
      assetId,
      side,
      sizeUsd,
      leverage,
      entryPrice,
      priceExpo,
      liquidationPrice,
      collateral,
      maxPotentialPayout,
      openTimestamp,
      isActive,
    }
  } catch (error) {
    console.error('Error parsing position account:', error)
    return null
  }
}

export function useOnChainPosition() {
  const { connection } = useConnection()
  const { publicKey } = useWallet()
  const [position, setPosition] = useState<OnChainPosition | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const subscriptionRef = useRef<number | null>(null)

  /**
   * Fetch position from chain
   */
  const fetchPosition = useCallback(async (nonce: number = 0) => {
    if (!publicKey) {
      console.log('[useOnChainPosition] No publicKey, returning null')
      setPosition(null)
      return null
    }

    setIsLoading(true)
    setError(null)

    try {
      const [positionPDA] = derivePositionPDA(publicKey, nonce)
      console.log('[useOnChainPosition] Fetching position PDA:', positionPDA.toBase58(), 'for nonce:', nonce)

      const accountInfo = await connection.getAccountInfo(positionPDA)

      if (!accountInfo || !accountInfo.data) {
        console.log('[useOnChainPosition] No account info found for PDA')
        setPosition(null)
        return null
      }

      console.log('[useOnChainPosition] Account found, data length:', accountInfo.data.length)
      const parsed = parsePositionAccount(Buffer.from(accountInfo.data))

      if (parsed && parsed.isActive) {
        console.log('[useOnChainPosition] Position found and active:', parsed)
        setPosition(parsed)
        return parsed
      } else {
        console.log('[useOnChainPosition] Position found but not active:', parsed)
        setPosition(null)
        return null
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to fetch position'
      setError(errorMsg)
      console.error('[useOnChainPosition] Error fetching position:', err)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [connection, publicKey])

  /**
   * Subscribe to position account changes
   */
  const subscribe = useCallback((nonce: number = 0) => {
    if (!publicKey) return

    const [positionPDA] = derivePositionPDA(publicKey, nonce)

    // Unsubscribe from previous subscription
    if (subscriptionRef.current !== null) {
      connection.removeAccountChangeListener(subscriptionRef.current)
    }

    subscriptionRef.current = connection.onAccountChange(
      positionPDA,
      (accountInfo: AccountInfo<Buffer>) => {
        if (!accountInfo.data) {
          setPosition(null)
          return
        }

        const parsed = parsePositionAccount(Buffer.from(accountInfo.data))
        if (parsed && parsed.isActive) {
          setPosition(parsed)
        } else {
          setPosition(null)
        }
      },
      'confirmed'
    )

    return () => {
      if (subscriptionRef.current !== null) {
        connection.removeAccountChangeListener(subscriptionRef.current)
        subscriptionRef.current = null
      }
    }
  }, [connection, publicKey])

  /**
   * Unsubscribe from position updates
   */
  const unsubscribe = useCallback(() => {
    if (subscriptionRef.current !== null) {
      connection.removeAccountChangeListener(subscriptionRef.current)
      subscriptionRef.current = null
    }
  }, [connection])

  // Auto-fetch and subscribe when wallet connects (staggered to avoid RPC rate limits)
  useEffect(() => {
    if (publicKey) {
      let cancelled = false
      // Stagger by 500ms to avoid colliding with useWalletSync's getBalance
      const timer = setTimeout(() => {
        if (!cancelled) {
          fetchPosition(0)
          subscribe(0)
        }
      }, 500)
      return () => {
        cancelled = true
        clearTimeout(timer)
        unsubscribe()
      }
    } else {
      setPosition(null)
      unsubscribe()
    }
  }, [publicKey, fetchPosition, subscribe, unsubscribe])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      unsubscribe()
    }
  }, [unsubscribe])

  /**
   * Fetch degen positions (nonces 0, 1, 2) in a single batched RPC call
   */
  const fetchDegenPositions = useCallback(async (): Promise<(OnChainPosition | null)[]> => {
    if (!publicKey) return [null, null, null]

    try {
      const pdas = [0, 1, 2].map((nonce) => derivePositionPDA(publicKey, nonce)[0])
      const accounts = await connection.getMultipleAccountsInfo(pdas)
      return accounts.map((accountInfo) => {
        if (!accountInfo?.data) return null
        const parsed = parsePositionAccount(Buffer.from(accountInfo.data))
        return parsed?.isActive ? parsed : null
      })
    } catch (err) {
      console.error('[useOnChainPosition] Error fetching degen positions:', err)
      return [null, null, null]
    }
  }, [connection, publicKey])

  /**
   * Subscribe to degen position account changes (nonces 0, 1, 2)
   */
  const subscribeDegenPositions = useCallback((
    onUpdate: (positions: (OnChainPosition | null)[]) => void
  ) => {
    if (!publicKey) return () => {}

    const subs: number[] = []
    const positions: (OnChainPosition | null)[] = [null, null, null]

    for (const nonce of [0, 1, 2]) {
      const [pda] = derivePositionPDA(publicKey, nonce)
      const subId = connection.onAccountChange(
        pda,
        (accountInfo: AccountInfo<Buffer>) => {
          if (!accountInfo.data) {
            positions[nonce] = null
          } else {
            const parsed = parsePositionAccount(Buffer.from(accountInfo.data))
            positions[nonce] = parsed?.isActive ? parsed : null
          }
          onUpdate([...positions])
        },
        'confirmed'
      )
      subs.push(subId)
    }

    return () => {
      for (const subId of subs) {
        connection.removeAccountChangeListener(subId)
      }
    }
  }, [connection, publicKey])

  return {
    position,
    isLoading,
    error,
    fetchPosition,
    fetchDegenPositions,
    subscribe,
    subscribeDegenPositions,
    unsubscribe,
  }
}

/**
 * Hook to find any active position for a user
 */
export function useFindActivePosition() {
  const { connection } = useConnection()
  const { publicKey } = useWallet()
  const [searching, setSearching] = useState(false)

  const findActivePosition = useCallback(async (): Promise<{
    position: OnChainPosition
    nonce: number
  } | null> => {
    if (!publicKey) return null

    setSearching(true)

    try {
      // For now, we only support nonce 0 (single position per user)
      // In future, could scan multiple nonces
      const [positionPDA] = derivePositionPDA(publicKey, 0)
      const accountInfo = await connection.getAccountInfo(positionPDA)

      if (accountInfo?.data) {
        const parsed = parsePositionAccount(Buffer.from(accountInfo.data))
        if (parsed?.isActive) {
          return { position: parsed, nonce: 0 }
        }
      }

      return null
    } catch (error) {
      console.error('Error finding active position:', error)
      return null
    } finally {
      setSearching(false)
    }
  }, [connection, publicKey])

  return {
    findActivePosition,
    searching,
  }
}
