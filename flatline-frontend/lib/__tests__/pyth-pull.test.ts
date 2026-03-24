import { describe, it, expect, vi } from 'vitest'
import { PublicKey, VersionedTransaction, MessageV0 } from '@solana/web3.js'
import { createWalletForPyth, type BrowserWallet } from '@/lib/pyth-pull'

describe('BrowserWallet interface', () => {
  const mockPubkey = new PublicKey('11111111111111111111111111111111')
  const mockSignTransaction = vi.fn(async (tx: VersionedTransaction) => tx)
  const mockSignAllTransactions = vi.fn(async (txs: VersionedTransaction[]) => txs)

  it('creates wallet with signAllTransactions', () => {
    const wallet = createWalletForPyth(mockPubkey, mockSignTransaction, mockSignAllTransactions)
    expect(wallet.publicKey).toBe(mockPubkey)
    expect(wallet.signTransaction).toBe(mockSignTransaction)
    expect(wallet.signAllTransactions).toBe(mockSignAllTransactions)
  })

  it('creates wallet without signAllTransactions', () => {
    const wallet = createWalletForPyth(mockPubkey, mockSignTransaction)
    expect(wallet.publicKey).toBe(mockPubkey)
    expect(wallet.signTransaction).toBe(mockSignTransaction)
    expect(wallet.signAllTransactions).toBeUndefined()
  })

  it('accepts BrowserWallet with optional signAllTransactions', () => {
    const walletWithout: BrowserWallet = {
      publicKey: mockPubkey,
      signTransaction: mockSignTransaction,
    }
    expect(walletWithout.signAllTransactions).toBeUndefined()

    const walletWith: BrowserWallet = {
      publicKey: mockPubkey,
      signTransaction: mockSignTransaction,
      signAllTransactions: mockSignAllTransactions,
    }
    expect(walletWith.signAllTransactions).toBeDefined()
  })
})

describe('signing fallback logic', () => {
  const mockPubkey = new PublicKey('11111111111111111111111111111111')

  it('uses signAllTransactions when available', async () => {
    const mockTxs = [{} as VersionedTransaction, {} as VersionedTransaction]
    const signAll = vi.fn(async (txs: VersionedTransaction[]) => txs)
    const signOne = vi.fn(async (tx: VersionedTransaction) => tx)

    const wallet: BrowserWallet = {
      publicKey: mockPubkey,
      signTransaction: signOne,
      signAllTransactions: signAll,
    }

    // Simulate the fallback logic from pyth-pull.ts
    let signedTransactions: VersionedTransaction[]
    if (wallet.signAllTransactions) {
      signedTransactions = await wallet.signAllTransactions(mockTxs)
    } else {
      signedTransactions = []
      for (const tx of mockTxs) {
        signedTransactions.push(await wallet.signTransaction(tx))
      }
    }

    expect(signAll).toHaveBeenCalledOnce()
    expect(signAll).toHaveBeenCalledWith(mockTxs)
    expect(signOne).not.toHaveBeenCalled()
    expect(signedTransactions).toHaveLength(2)
  })

  it('falls back to signTransaction one-by-one when signAllTransactions unavailable', async () => {
    const mockTxs = [{} as VersionedTransaction, {} as VersionedTransaction]
    const signOne = vi.fn(async (tx: VersionedTransaction) => tx)

    const wallet: BrowserWallet = {
      publicKey: mockPubkey,
      signTransaction: signOne,
    }

    let signedTransactions: VersionedTransaction[]
    if (wallet.signAllTransactions) {
      signedTransactions = await wallet.signAllTransactions(mockTxs)
    } else {
      signedTransactions = []
      for (const tx of mockTxs) {
        signedTransactions.push(await wallet.signTransaction(tx))
      }
    }

    expect(signOne).toHaveBeenCalledTimes(2)
    expect(signedTransactions).toHaveLength(2)
  })
})
