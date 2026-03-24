import { Connection, PublicKey, VersionedTransaction, Keypair, MessageV0 } from '@solana/web3.js'
import { showTransactionToast } from '@/components/Toast/Toast'

// Backend API URL for transaction building (strip trailing slash if present)
const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

// Browser wallet interface
export interface BrowserWallet {
  publicKey: PublicKey
  signTransaction: (tx: VersionedTransaction) => Promise<VersionedTransaction>
  signAllTransactions?: (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>
}

/**
 * API response type from our build-transaction endpoint
 */
interface BuildTransactionResponse {
  transactions: {
    message: string   // base64 encoded message bytes (NOT full transaction)
    signers: string[]
  }[]
  currentPrice: number | null
  message: string
  error?: string
}

/**
 * Build and execute a position transaction via API
 *
 * Backend builds transactions with price update + position instruction.
 * For multiple transactions, we use signAllTransactions for a single wallet popup
 * and send them rapidly back-to-back to avoid price staleness.
 *
 * User experience: 1 wallet popup (even for multiple transactions)
 */
export async function executePositionTransaction(
  connection: Connection,
  wallet: BrowserWallet,
  action: 'open' | 'close',
  params: {
    assetId?: number
    side?: 'long' | 'short'
    size?: string
    leverage?: number
    nonce?: number
    gridBudgetLamports?: number
  }
): Promise<string[]> {
  // Call backend API to build the transaction with Pyth price update
  const body: Record<string, unknown> = {
    action,
    userPublicKey: wallet.publicKey.toBase58(),
    assetId: params.assetId ?? 0,
    side: params.side,
    size: params.size,
    leverage: params.leverage,
    nonce: params.nonce,
  }
  if (params.gridBudgetLamports && params.gridBudgetLamports > 0) {
    body.gridBudgetLamports = params.gridBudgetLamports
  }
  const response = await fetch(`${BACKEND_URL}/pyth/build-transaction`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const data: BuildTransactionResponse = await response.json()

  if (!response.ok || data.error) {
    throw new Error(data.error || 'Failed to build transaction')
  }

  if (!data.transactions || data.transactions.length === 0) {
    throw new Error('No transactions returned from API')
  }

  console.log('[pyth-pull] API response received:', {
    numTransactions: data.transactions.length,
    currentPrice: data.currentPrice,
    message: data.message,
  })

  // Show toast for wallet signing
  if (data.transactions.length === 1) {
    showTransactionToast('', 'info', 'Sign transaction in your wallet')
  } else {
    showTransactionToast('', 'info', `Sign ${data.transactions.length} transactions in your wallet`)
  }

  // Build all transactions first
  const transactions: VersionedTransaction[] = []
  const ephemeralSignersPerTx: Keypair[][] = []

  for (let i = 0; i < data.transactions.length; i++) {
    const txData = data.transactions[i]

    // Deserialize message bytes
    const messageBuffer = Buffer.from(txData.message, 'base64')
    const message = MessageV0.deserialize(messageBuffer)
    const transaction = new VersionedTransaction(message)

    console.log(`[pyth-pull] Built transaction ${i + 1}/${data.transactions.length}`)
    transactions.push(transaction)

    // Parse ephemeral signers for later
    const ephemeralSigners = (txData.signers || []).map((signerBase64: string) => {
      const secretKey = Buffer.from(signerBase64, 'base64')
      return Keypair.fromSecretKey(secretKey)
    })
    ephemeralSignersPerTx.push(ephemeralSigners)
  }

  // Sign all transactions (single popup if signAllTransactions available, otherwise one-by-one)
  console.log(`[pyth-pull] Requesting wallet to sign ${transactions.length} transaction(s)...`)
  let signedTransactions: VersionedTransaction[]
  if (wallet.signAllTransactions) {
    signedTransactions = await wallet.signAllTransactions(transactions)
  } else {
    signedTransactions = []
    for (const tx of transactions) {
      signedTransactions.push(await wallet.signTransaction(tx))
    }
  }
  console.log('[pyth-pull] All transactions signed by wallet')

  // Add ephemeral signer signatures AFTER wallet has signed
  for (let i = 0; i < signedTransactions.length; i++) {
    if (ephemeralSignersPerTx[i].length > 0) {
      console.log(`[pyth-pull] Adding ${ephemeralSignersPerTx[i].length} ephemeral signature(s) to tx ${i + 1}`)
      signedTransactions[i].sign(ephemeralSignersPerTx[i])
    }
  }

  // Send all transactions rapidly back-to-back WITHOUT waiting for confirmations.
  // TX1 posts price, TX2 consumes it. They must land in close slots.
  // With 10-second staleness window, this should work reliably.
  const signatures: string[] = []

  // Send all transactions immediately
  for (let i = 0; i < signedTransactions.length; i++) {
    try {
      const signature = await connection.sendRawTransaction(
        signedTransactions[i].serialize(),
        { skipPreflight: true, maxRetries: 3 }
      )
      console.log(`[pyth-pull] Transaction ${i + 1} sent:`, signature)
      signatures.push(signature)

      // Show toast for the position transaction
      if (i === signedTransactions.length - 1) {
        showTransactionToast(signature, 'sent')
      }
    } catch (error) {
      console.error(`[pyth-pull] Transaction ${i + 1} failed to send:`, error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      showTransactionToast('', 'error', errorStr)
      throw error
    }
  }

  // Now wait for ALL confirmations
  console.log('[pyth-pull] Waiting for all transactions to confirm...')
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')

  for (let i = 0; i < signatures.length; i++) {
    try {
      const result = await connection.confirmTransaction(
        { signature: signatures[i], blockhash, lastValidBlockHeight },
        'confirmed'
      )

      // Check if confirmation contains an error
      if (result.value.err) {
        console.error(`[pyth-pull] Transaction ${i + 1} confirmed with error:`, result.value.err)
        const errorStr = JSON.stringify(result.value.err)
        showTransactionToast('', 'error', errorStr)
        throw new Error(`Transaction failed: ${errorStr}`)
      }

      console.log(`[pyth-pull] Transaction ${i + 1} confirmed:`, signatures[i])
    } catch (error) {
      console.error(`[pyth-pull] Transaction ${i + 1} failed to confirm:`, error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      showTransactionToast('', 'error', errorStr)
      throw error
    }
  }

  // Show final confirmation for the position transaction
  showTransactionToast(signatures[signatures.length - 1], 'confirmed')
  console.log('[pyth-pull] All transactions completed:', signatures)
  return signatures
}

/**
 * Build and execute a degen batch transaction via API (open/close multiple positions)
 *
 * Single wallet popup via signAllTransactions.
 */
export async function executeDegenTransaction(
  connection: Connection,
  wallet: BrowserWallet,
  action: 'open' | 'close',
  positions: {
    assetId: number
    side: 'long' | 'short'
    size?: string
    leverage?: number
    nonce: number
  }[]
): Promise<string[]> {
  const response = await fetch(`${BACKEND_URL}/pyth/build-degen-transaction`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      userPublicKey: wallet.publicKey.toBase58(),
      positions,
    }),
  })

  const data: BuildTransactionResponse = await response.json()

  if (!response.ok || data.error) {
    throw new Error(data.error || 'Failed to build degen transaction')
  }

  if (!data.transactions || data.transactions.length === 0) {
    throw new Error('No transactions returned from API')
  }

  console.log('[pyth-pull] Degen API response:', {
    numTransactions: data.transactions.length,
    message: data.message,
  })

  showTransactionToast('', 'info', `Sign ${data.transactions.length} transaction(s) in your wallet`)

  // Build all transactions
  const transactions: VersionedTransaction[] = []
  const ephemeralSignersPerTx: Keypair[][] = []

  for (let i = 0; i < data.transactions.length; i++) {
    const txData = data.transactions[i]
    const messageBuffer = Buffer.from(txData.message, 'base64')
    const message = MessageV0.deserialize(messageBuffer)
    const transaction = new VersionedTransaction(message)
    transactions.push(transaction)

    const ephemeralSigners = (txData.signers || []).map((signerBase64: string) => {
      const secretKey = Buffer.from(signerBase64, 'base64')
      return Keypair.fromSecretKey(secretKey)
    })
    ephemeralSignersPerTx.push(ephemeralSigners)
  }

  // Sign all (single popup)
  let signedTransactions: VersionedTransaction[]
  if (wallet.signAllTransactions) {
    signedTransactions = await wallet.signAllTransactions(transactions)
  } else {
    signedTransactions = []
    for (const tx of transactions) {
      signedTransactions.push(await wallet.signTransaction(tx))
    }
  }

  // Add ephemeral signatures
  for (let i = 0; i < signedTransactions.length; i++) {
    if (ephemeralSignersPerTx[i].length > 0) {
      signedTransactions[i].sign(ephemeralSignersPerTx[i])
    }
  }

  // Send all back-to-back
  const signatures: string[] = []
  for (let i = 0; i < signedTransactions.length; i++) {
    try {
      const signature = await connection.sendRawTransaction(
        signedTransactions[i].serialize(),
        { skipPreflight: true, maxRetries: 3 }
      )
      signatures.push(signature)
      if (i === signedTransactions.length - 1) {
        showTransactionToast(signature, 'sent')
      }
    } catch (error) {
      console.error(`[pyth-pull] Degen tx ${i + 1} failed to send:`, error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      showTransactionToast('', 'error', errorStr)
      throw error
    }
  }

  // Confirm all
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')

  for (let i = 0; i < signatures.length; i++) {
    try {
      const result = await connection.confirmTransaction(
        { signature: signatures[i], blockhash, lastValidBlockHeight },
        'confirmed'
      )
      if (result.value.err) {
        console.error(`[pyth-pull] Degen tx ${i + 1} confirmed with error:`, result.value.err)
        throw new Error(`Transaction failed: ${JSON.stringify(result.value.err)}`)
      }
    } catch (error) {
      console.error(`[pyth-pull] Degen tx ${i + 1} failed to confirm:`, error)
      const errorStr = error instanceof Error ? error.message : JSON.stringify(error)
      showTransactionToast('', 'error', errorStr)
      throw error
    }
  }

  showTransactionToast(signatures[signatures.length - 1], 'confirmed')
  return signatures
}

/**
 * Build and execute a grid bet transaction via API (v3: finalizationTs + column based)
 */
export async function executeGridBetTransaction(
  connection: Connection,
  wallet: BrowserWallet,
  params: {
    assetId: number
    targetRow: number
    wagerUsd: string // microUSD as string
    finalizationTs: number
    columnIndex: number
    numColumns: number
  }
): Promise<string[]> {
  const response = await fetch(`${BACKEND_URL}/grid/build-place-bet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userPublicKey: wallet.publicKey.toBase58(),
      assetId: params.assetId,
      rowIndex: params.targetRow,
      wagerUsd: params.wagerUsd,
      finalizationTs: params.finalizationTs,
      columnIndex: params.columnIndex,
      numColumns: params.numColumns,
    }),
  })

  const data: BuildTransactionResponse = await response.json()

  if (!response.ok || data.error) {
    throw new Error(data.error || 'Failed to build grid bet transaction')
  }

  if (!data.transactions || data.transactions.length === 0) {
    throw new Error('No transactions returned from API')
  }

  showTransactionToast('', 'info', 'Sign grid bet in your wallet')

  const transactions: VersionedTransaction[] = []
  const ephemeralSignersPerTx: Keypair[][] = []

  for (const txData of data.transactions) {
    const messageBuffer = Buffer.from(txData.message, 'base64')
    const message = MessageV0.deserialize(messageBuffer)
    transactions.push(new VersionedTransaction(message))
    ephemeralSignersPerTx.push(
      (txData.signers || []).map((s: string) => Keypair.fromSecretKey(Buffer.from(s, 'base64')))
    )
  }

  let signedTransactions: VersionedTransaction[]
  if (wallet.signAllTransactions) {
    signedTransactions = await wallet.signAllTransactions(transactions)
  } else {
    signedTransactions = []
    for (const tx of transactions) {
      signedTransactions.push(await wallet.signTransaction(tx))
    }
  }

  for (let i = 0; i < signedTransactions.length; i++) {
    if (ephemeralSignersPerTx[i].length > 0) {
      signedTransactions[i].sign(ephemeralSignersPerTx[i])
    }
  }

  const signatures: string[] = []
  for (let i = 0; i < signedTransactions.length; i++) {
    const signature = await connection.sendRawTransaction(
      signedTransactions[i].serialize(),
      { skipPreflight: true, maxRetries: 3 }
    )
    signatures.push(signature)
    if (i === signedTransactions.length - 1) {
      showTransactionToast(signature, 'sent')
    }
  }

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
  for (const sig of signatures) {
    const result = await connection.confirmTransaction(
      { signature: sig, blockhash, lastValidBlockHeight },
      'confirmed'
    )
    if (result.value.err) {
      throw new Error(`Grid bet failed: ${JSON.stringify(result.value.err)}`)
    }
  }

  showTransactionToast(signatures[signatures.length - 1], 'confirmed')
  return signatures
}

/**
 * Create a wallet adapter
 */
export function createWalletForPyth(
  publicKey: PublicKey,
  signTransaction: (tx: VersionedTransaction) => Promise<VersionedTransaction>,
  signAllTransactions?: (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>
): BrowserWallet {
  return {
    publicKey,
    signTransaction,
    ...(signAllTransactions ? { signAllTransactions } : {}),
  }
}

/**
 * Initialize a grid session (user signs once, then all grid bets are relayer-signed)
 */
export async function initializeGridSession(
  connection: Connection,
  wallet: BrowserWallet,
  depositLamports: bigint
): Promise<string> {
  const response = await fetch(`${BACKEND_URL}/grid/initialize-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userPublicKey: wallet.publicKey.toBase58(),
      depositLamports: depositLamports.toString(),
    }),
  })

  const data: BuildTransactionResponse = await response.json()
  if (!response.ok || data.error) {
    throw new Error(data.error || 'Failed to build session initialization transaction')
  }
  if (!data.transactions || data.transactions.length === 0) {
    throw new Error('No transactions returned from API')
  }

  const txData = data.transactions[0]
  const messageBuffer = Buffer.from(txData.message, 'base64')
  const message = MessageV0.deserialize(messageBuffer)
  const tx = new VersionedTransaction(message)

  const signedTx = await wallet.signTransaction(tx)
  const signature = await connection.sendRawTransaction(signedTx.serialize(), {
    skipPreflight: true,
    maxRetries: 3,
  })

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
  const result = await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    'confirmed'
  )
  if (result.value.err) {
    throw new Error(`Session initialization failed: ${JSON.stringify(result.value.err)}`)
  }

  showTransactionToast(signature, 'confirmed')
  return signature
}

/**
 * Top up an existing grid session with more SOL
 */
export async function topUpGridSession(
  connection: Connection,
  wallet: BrowserWallet,
  amount: bigint
): Promise<string> {
  const response = await fetch(`${BACKEND_URL}/grid/top-up-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userPublicKey: wallet.publicKey.toBase58(),
      amount: amount.toString(),
    }),
  })

  const data: BuildTransactionResponse = await response.json()
  if (!response.ok || data.error) {
    throw new Error(data.error || 'Failed to build top-up transaction')
  }
  if (!data.transactions || data.transactions.length === 0) {
    throw new Error('No transactions returned from API')
  }

  const txData = data.transactions[0]
  const messageBuffer = Buffer.from(txData.message, 'base64')
  const message = MessageV0.deserialize(messageBuffer)
  const tx = new VersionedTransaction(message)

  const signedTx = await wallet.signTransaction(tx)
  const signature = await connection.sendRawTransaction(signedTx.serialize(), {
    skipPreflight: true,
    maxRetries: 3,
  })

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
  const result = await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    'confirmed'
  )
  if (result.value.err) {
    throw new Error(`Session top-up failed: ${JSON.stringify(result.value.err)}`)
  }

  showTransactionToast(signature, 'confirmed')
  return signature
}
