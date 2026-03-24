import {
  Connection,
  PublicKey,
  Keypair,
  TransactionMessage,
  TransactionInstruction,
  VersionedTransaction,
  ComputeBudgetProgram,
} from '@solana/web3.js'
import { HermesClient } from '@pythnetwork/hermes-client'
import { config } from '../config.js'
import { deriveGridSessionPDA } from '../lib/constants.js'
import { assetCache } from './asset-cache.js'
import {
  buildOpenPositionInstruction,
  buildClosePositionInstruction,
  buildLiquidatePositionInstruction,
  buildDepositInsuranceInstruction,
  buildWithdrawInsuranceInstruction,
  buildPlaceGridBetInstruction,
  buildInitializeGridSessionInstruction,
  buildPlaceGridBetSessionInstruction,
  buildCloseGridSessionInstruction,
  buildTopUpGridSessionInstruction,
  type PositionSide,
  type AmountTier,
  type LeverageTier,
} from '../lib/instructions.js'

// Dynamically import Pyth SDK to work around ESM/CJS issues
let PythSolanaReceiverClass: any = null

async function loadPythReceiver() {
  if (!PythSolanaReceiverClass) {
    const pythModule = await import('@pythnetwork/pyth-solana-receiver')
    // Handle ESM/CJS interop - module might be wrapped in default
    const exports = (pythModule as any).default || pythModule
    PythSolanaReceiverClass = exports.PythSolanaReceiver
  }
  return PythSolanaReceiverClass
}

// Create connection singleton
let connection: Connection | null = null

function getConnection(): Connection {
  if (!connection) {
    connection = new Connection(config.rpcEndpoint, 'confirmed')
  }
  return connection
}

// Create Hermes client singleton
let hermesClient: HermesClient | null = null

function getHermesClient(): HermesClient {
  if (!hermesClient) {
    hermesClient = new HermesClient(config.hermesEndpoint, {})
  }
  return hermesClient
}

/**
 * Create a Pyth receiver for a specific fee payer
 * Uses a random treasury ID to ensure fresh price accounts (avoids stale account reuse)
 */
async function createPythReceiver(feePayer: PublicKey): Promise<any> {
  const PythSolanaReceiver = await loadPythReceiver()
  const conn = getConnection()
  // Create a wallet adapter with the fee payer's public key
  const walletAdapter = {
    publicKey: feePayer,
    signTransaction: async (tx: any) => tx,
    signAllTransactions: async (txs: any[]) => txs,
  }
  // Use random treasury ID (0-255) to avoid reusing stale price accounts
  const randomTreasuryId = Math.floor(Math.random() * 256)
  console.log(`[pyth-builder] Using treasury ID: ${randomTreasuryId}`)
  return new PythSolanaReceiver({
    connection: conn,
    wallet: walletAdapter,
    treasuryId: randomTreasuryId,
  })
}

export interface BuildTransactionParams {
  action: 'open' | 'close'
  userPublicKey: string
  assetId?: number
  side?: PositionSide
  size?: AmountTier
  leverage?: LeverageTier
  nonce?: number
  gridBudgetLamports?: number
}

export interface BuildTransactionResult {
  transactions: {
    message: string   // base64 encoded message bytes (NOT full transaction)
    signers: string[] // base64 encoded secret keys for ephemeral signers
  }[]
  currentPrice: number | null
  message: string
}

/**
 * Build position transaction with Pyth price update
 *
 * Strategy: Build 2 transactions but don't wait for TX1 confirmation.
 * Send both back-to-back and let Solana order them. With 10-second staleness,
 * this should work as long as both land within ~10 seconds.
 *
 * TX1: PostUpdateAtomic (posts price to ephemeral account)
 * TX2: OpenPosition + CloseAccount (consumes price, closes account)
 */
export async function buildPositionTransaction(
  params: BuildTransactionParams
): Promise<BuildTransactionResult> {
  const { action, userPublicKey, assetId = 0, side, size, leverage, nonce = 0, gridBudgetLamports } = params

  // Validate params
  const user = new PublicKey(userPublicKey)

  if (action === 'open' && (!side || !size || !leverage)) {
    throw new Error('Missing required parameters for open position: side, size, leverage')
  }

  // Look up asset from cache
  const asset = assetCache.getAsset(assetId)
  if (!asset) {
    throw new Error(`Unknown asset ID: ${assetId}`)
  }
  if (!asset.isEnabled) {
    throw new Error(`Asset ${asset.symbol} (id=${assetId}) is not enabled for trading`)
  }

  const feedId = asset.feedId

  const conn = getConnection()
  const hermesClient = getHermesClient()

  console.log(`[pyth-builder] Building transactions for ${action} ${asset.symbol} (id=${assetId}) position`)

  // Fetch latest price from Hermes with base64 encoding
  const priceUpdates = await hermesClient.getLatestPriceUpdates([feedId], {
    encoding: 'base64',
    parsed: true,
  })
  if (!priceUpdates?.binary?.data?.[0]) {
    throw new Error('Failed to fetch price update from Hermes')
  }

  // Parse price for response
  let currentPrice: number | null = null
  if (priceUpdates.parsed?.[0]) {
    const parsed = priceUpdates.parsed[0]
    currentPrice = parseFloat(parsed.price.price) * Math.pow(10, parsed.price.expo)
  }

  // Get the base64-encoded update data for on-chain posting
  const priceUpdateData = priceUpdates.binary.data

  // Build atomic instructions
  const pythReceiver = await createPythReceiver(user)
  const { postInstructions, priceFeedIdToPriceUpdateAccount, closeInstructions } =
    await pythReceiver.buildPostPriceUpdateAtomicInstructions(priceUpdateData)

  const priceUpdateAccount = priceFeedIdToPriceUpdateAccount[feedId]
  if (!priceUpdateAccount) {
    throw new Error(`Failed to get price update account for ${asset.symbol} (id=${assetId})`)
  }

  console.log(`[pyth-builder] Price update account: ${priceUpdateAccount.toBase58()}`)

  // Build position instruction
  const positionInstruction = action === 'open'
    ? buildOpenPositionInstruction(user, priceUpdateAccount, side!, size!, leverage!, nonce, assetId)
    : buildClosePositionInstruction(user, priceUpdateAccount, nonce, assetId)

  // Optionally append grid session init for open positions
  const gridSessionInstructions: { instruction: any; signers: any[] }[] = []
  if (action === 'open' && gridBudgetLamports && gridBudgetLamports > 0) {
    const gridSessionIx = buildInitializeGridSessionInstruction(
      user,
      BigInt(gridBudgetLamports)
    )
    gridSessionInstructions.push({ instruction: gridSessionIx, signers: [] })
    console.log(`[pyth-builder] Appending grid session init with budget ${gridBudgetLamports} lamports`)
  }

  // Combine all instructions: post price + position + (optional grid session) + close price account
  const allInstructions = [
    ...postInstructions,
    { instruction: positionInstruction, signers: [] },
    ...gridSessionInstructions,
    ...closeInstructions,
  ]

  // Build versioned transactions
  const { blockhash } = await conn.getLatestBlockhash('confirmed')
  const txBuilderResult = await pythReceiver.batchIntoVersionedTransactions(
    allInstructions,
    { tightComputeBudget: false }
  )

  console.log(`[pyth-builder] Built ${txBuilderResult.length} transaction(s) for ${action} position`)

  const result: BuildTransactionResult = {
    transactions: [],
    currentPrice,
    message: `Built ${txBuilderResult.length} transaction(s) for ${action} position`,
  }

  for (const { tx, signers } of txBuilderResult) {
    tx.message.recentBlockhash = blockhash
    const messageBytes = tx.message.serialize()
    const messageBase64 = Buffer.from(messageBytes).toString('base64')
    const signerSecrets = signers.map((s: Keypair) => Buffer.from(s.secretKey).toString('base64'))

    result.transactions.push({
      message: messageBase64,
      signers: signerSecrets,
    })
  }

  return result
}

export interface BuildDegenParams {
  action: 'open' | 'close'
  userPublicKey: string
  positions: {
    assetId: number
    side: PositionSide
    size?: AmountTier
    leverage?: LeverageTier
    nonce: number
  }[]
}

/**
 * Build batch degen transaction with Pyth price updates for multiple positions.
 *
 * Collects unique feed IDs, fetches all prices at once,
 * builds price update + position instructions for each, then batches.
 */
export async function buildDegenTransaction(
  params: BuildDegenParams
): Promise<BuildTransactionResult> {
  const { action, userPublicKey, positions } = params
  const user = new PublicKey(userPublicKey)
  const conn = getConnection()
  const hermesClient = getHermesClient()

  // Collect unique feed IDs from all positions' assets
  const feedIdMap = new Map<string, number[]>() // feedId -> [assetIds]
  const assetMap = new Map<number, any>() // assetId -> asset cache entry

  for (const pos of positions) {
    const asset = assetCache.getAsset(pos.assetId)
    if (!asset) throw new Error(`Unknown asset ID: ${pos.assetId}`)
    if (!asset.isEnabled) throw new Error(`Asset ${asset.symbol} (id=${pos.assetId}) is not enabled`)
    assetMap.set(pos.assetId, asset)

    if (!feedIdMap.has(asset.feedId)) {
      feedIdMap.set(asset.feedId, [])
    }
    feedIdMap.get(asset.feedId)!.push(pos.assetId)
  }

  const uniqueFeedIds = Array.from(feedIdMap.keys())

  console.log(`[pyth-builder] Degen batch: ${action} ${positions.length} positions, ${uniqueFeedIds.length} unique feeds`)

  // Fetch all prices at once
  const priceUpdates = await hermesClient.getLatestPriceUpdates(uniqueFeedIds, {
    encoding: 'base64',
    parsed: true,
  })
  if (!priceUpdates?.binary?.data?.length) {
    throw new Error('Failed to fetch price updates from Hermes')
  }

  const priceUpdateData = priceUpdates.binary.data

  // Build atomic instructions for all feeds
  const pythReceiver = await createPythReceiver(user)
  const { postInstructions, priceFeedIdToPriceUpdateAccount, closeInstructions } =
    await pythReceiver.buildPostPriceUpdateAtomicInstructions(priceUpdateData)

  // Build position instructions for each position
  const positionInstructions: { instruction: any; signers: any[] }[] = []

  for (const pos of positions) {
    const asset = assetMap.get(pos.assetId)!
    const priceUpdateAccount = priceFeedIdToPriceUpdateAccount[asset.feedId]
    if (!priceUpdateAccount) {
      throw new Error(`Failed to get price update account for ${asset.symbol}`)
    }

    if (action === 'open') {
      if (!pos.side || !pos.size || !pos.leverage) {
        throw new Error(`Missing open params for asset ${asset.symbol}`)
      }
      const ix = buildOpenPositionInstruction(
        user, priceUpdateAccount, pos.side, pos.size, pos.leverage, pos.nonce, pos.assetId
      )
      positionInstructions.push({ instruction: ix, signers: [] })
    } else {
      const ix = buildClosePositionInstruction(
        user, priceUpdateAccount, pos.nonce, pos.assetId
      )
      positionInstructions.push({ instruction: ix, signers: [] })
    }
  }

  // Combine: price updates + all position instructions + close price accounts
  const allInstructions = [
    ...postInstructions,
    ...positionInstructions,
    ...closeInstructions,
  ]

  // Build versioned transactions
  const { blockhash } = await conn.getLatestBlockhash('confirmed')
  const txBuilderResult = await pythReceiver.batchIntoVersionedTransactions(
    allInstructions,
    { tightComputeBudget: false }
  )

  console.log(`[pyth-builder] Built ${txBuilderResult.length} transaction(s) for degen ${action}`)

  const result: BuildTransactionResult = {
    transactions: [],
    currentPrice: null,
    message: `Built ${txBuilderResult.length} transaction(s) for degen ${action} (${positions.length} positions)`,
  }

  for (const { tx, signers } of txBuilderResult) {
    tx.message.recentBlockhash = blockhash
    const messageBytes = tx.message.serialize()
    const messageBase64 = Buffer.from(messageBytes).toString('base64')
    const signerSecrets = signers.map((s: Keypair) => Buffer.from(s.secretKey).toString('base64'))

    result.transactions.push({
      message: messageBase64,
      signers: signerSecrets,
    })
  }

  return result
}

export interface BuildLiquidationParams {
  liquidatorPublicKey: string
  positionOwner: string
  nonce: number
  assetId?: number
}

/**
 * Build liquidation transaction with Pyth price update
 *
 * Called by the keeper service to build versioned transactions
 * that include atomic Pyth price posting + liquidation instruction.
 */
export async function buildLiquidationTransaction(
  params: BuildLiquidationParams
): Promise<BuildTransactionResult> {
  const { liquidatorPublicKey, positionOwner, nonce, assetId = 0 } = params

  const liquidator = new PublicKey(liquidatorPublicKey)
  const owner = new PublicKey(positionOwner)

  // Look up asset from cache
  const asset = assetCache.getAsset(assetId)
  if (!asset) {
    throw new Error(`Unknown asset ID: ${assetId}`)
  }

  const feedId = asset.feedId

  const conn = getConnection()
  const hermesClient = getHermesClient()

  console.log(`[pyth-builder] Building liquidation tx for ${asset.symbol} (id=${assetId}), owner=${positionOwner}, nonce=${nonce}`)

  // Fetch latest price from Hermes with base64 encoding
  const priceUpdates = await hermesClient.getLatestPriceUpdates([feedId], {
    encoding: 'base64',
    parsed: true,
  })
  if (!priceUpdates?.binary?.data?.[0]) {
    throw new Error('Failed to fetch price update from Hermes')
  }

  // Parse price for response
  let currentPrice: number | null = null
  if (priceUpdates.parsed?.[0]) {
    const parsed = priceUpdates.parsed[0]
    currentPrice = parseFloat(parsed.price.price) * Math.pow(10, parsed.price.expo)
  }

  // Get the base64-encoded update data for on-chain posting
  const priceUpdateData = priceUpdates.binary.data

  // Build atomic instructions using liquidator as fee payer
  const pythReceiver = await createPythReceiver(liquidator)
  const { postInstructions, priceFeedIdToPriceUpdateAccount, closeInstructions } =
    await pythReceiver.buildPostPriceUpdateAtomicInstructions(priceUpdateData)

  const priceUpdateAccount = priceFeedIdToPriceUpdateAccount[feedId]
  if (!priceUpdateAccount) {
    throw new Error(`Failed to get price update account for ${asset.symbol} (id=${assetId})`)
  }

  console.log(`[pyth-builder] Price update account: ${priceUpdateAccount.toBase58()}`)

  // Build liquidation instruction
  const liquidateInstruction = buildLiquidatePositionInstruction(
    liquidator,
    owner,
    priceUpdateAccount,
    nonce,
    assetId
  )

  // Combine all instructions: post price + liquidation + close price account
  const allInstructions = [
    ...postInstructions,
    { instruction: liquidateInstruction, signers: [] },
    ...closeInstructions,
  ]

  // Build versioned transactions
  const { blockhash } = await conn.getLatestBlockhash('confirmed')
  const txBuilderResult = await pythReceiver.batchIntoVersionedTransactions(
    allInstructions,
    { tightComputeBudget: false }
  )

  console.log(`[pyth-builder] Built ${txBuilderResult.length} transaction(s) for liquidation`)

  const result: BuildTransactionResult = {
    transactions: [],
    currentPrice,
    message: `Built ${txBuilderResult.length} transaction(s) for liquidation`,
  }

  for (const { tx, signers } of txBuilderResult) {
    tx.message.recentBlockhash = blockhash
    const messageBytes = tx.message.serialize()
    const messageBase64 = Buffer.from(messageBytes).toString('base64')
    const signerSecrets = signers.map((s: Keypair) => Buffer.from(s.secretKey).toString('base64'))

    result.transactions.push({
      message: messageBase64,
      signers: signerSecrets,
    })
  }

  return result
}

/**
 * Get current price from Hermes for any supported asset
 */
export async function getCurrentPrice(assetId: number = 0): Promise<{
  price: number
  confidence: number
  publishTime: number
}> {
  const asset = assetCache.getAsset(assetId)
  if (!asset) {
    throw new Error(`Unknown asset ID: ${assetId}`)
  }

  const hermesClient = getHermesClient()
  const feedId = asset.feedId
  const priceUpdates = await hermesClient.getLatestPriceUpdates([feedId])

  if (!priceUpdates?.parsed?.[0]) {
    throw new Error('No price data received')
  }

  const parsed = priceUpdates.parsed[0]
  const price = parseFloat(parsed.price.price) * Math.pow(10, parsed.price.expo)
  const confidence = parseFloat(parsed.price.conf) * Math.pow(10, parsed.price.expo)
  const publishTime = parsed.price.publish_time

  return { price, confidence, publishTime }
}

export interface BuildInsuranceTransactionParams {
  action: 'deposit' | 'withdraw'
  userPublicKey: string
  amount: string // lamports for deposit, shares for withdraw
}

export interface BuildInsuranceTransactionResult {
  transactions: {
    message: string   // base64 encoded V0 message bytes
    signers: string[] // empty — user is sole signer
  }[]
}

/**
 * Build insurance fund deposit/withdraw transaction.
 * No Pyth price update needed — user is sole signer.
 */
export async function buildInsuranceTransaction(
  params: BuildInsuranceTransactionParams
): Promise<BuildInsuranceTransactionResult> {
  const { action, userPublicKey, amount } = params
  const user = new PublicKey(userPublicKey)
  const amountBigInt = BigInt(amount)

  const conn = getConnection()

  console.log(`[pyth-builder] Building insurance ${action} tx, amount=${amount}`)

  const instruction = action === 'deposit'
    ? buildDepositInsuranceInstruction(user, amountBigInt)
    : buildWithdrawInsuranceInstruction(user, amountBigInt)

  const { blockhash } = await conn.getLatestBlockhash('confirmed')

  const messageV0 = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
      instruction,
    ],
  }).compileToV0Message()

  const messageBase64 = Buffer.from(messageV0.serialize()).toString('base64')

  return {
    transactions: [{
      message: messageBase64,
      signers: [],
    }],
  }
}

// ── Grid Mode v3 Transaction Builders ────────────────────────────────────────

export interface BuildGridBetParams {
  userPublicKey: string
  assetId: number
  rowIndex: number
  wagerUsd: string // microUSD as string (e.g., "1000000" for $1)
  finalizationTs: number
  columnIndex: number
  numColumns: number
}

/**
 * Build place_grid_bet transaction with Pyth price update.
 * Requires active position on same asset.
 */
export async function buildGridBetTransaction(
  params: BuildGridBetParams
): Promise<BuildTransactionResult> {
  const { userPublicKey, assetId, rowIndex, wagerUsd, finalizationTs, columnIndex, numColumns } = params
  const user = new PublicKey(userPublicKey)
  const wagerUsdBigInt = BigInt(wagerUsd)

  const asset = assetCache.getAsset(assetId)
  if (!asset) throw new Error(`Unknown asset ID: ${assetId}`)
  if (!asset.isEnabled) throw new Error(`Asset ${asset.symbol} is not enabled`)

  const feedId = asset.feedId
  const conn = getConnection()
  const hermesClient = getHermesClient()

  console.log(`[pyth-builder] Building grid bet tx: asset=${asset.symbol}, row=${rowIndex}, finalizationTs=${finalizationTs}, col=${columnIndex}/${numColumns}`)

  const priceUpdates = await hermesClient.getLatestPriceUpdates([feedId], {
    encoding: 'base64',
    parsed: true,
  })
  if (!priceUpdates?.binary?.data?.[0]) {
    throw new Error('Failed to fetch price update from Hermes')
  }

  let currentPrice: number | null = null
  if (priceUpdates.parsed?.[0]) {
    const parsed = priceUpdates.parsed[0]
    currentPrice = parseFloat(parsed.price.price) * Math.pow(10, parsed.price.expo)
  }

  const priceUpdateData = priceUpdates.binary.data
  const pythReceiver = await createPythReceiver(user)
  const { postInstructions, priceFeedIdToPriceUpdateAccount, closeInstructions } =
    await pythReceiver.buildPostPriceUpdateAtomicInstructions(priceUpdateData)

  const priceUpdateAccount = priceFeedIdToPriceUpdateAccount[feedId]
  if (!priceUpdateAccount) {
    throw new Error(`Failed to get price update account for ${asset.symbol}`)
  }

  const gridBetInstruction = buildPlaceGridBetInstruction(
    user, priceUpdateAccount, rowIndex, wagerUsdBigInt, assetId, finalizationTs, columnIndex, numColumns
  )

  const allInstructions = [
    ...postInstructions,
    { instruction: gridBetInstruction, signers: [] },
    ...closeInstructions,
  ]

  const { blockhash } = await conn.getLatestBlockhash('confirmed')
  const txBuilderResult = await pythReceiver.batchIntoVersionedTransactions(
    allInstructions,
    { tightComputeBudget: false }
  )

  const result: BuildTransactionResult = {
    transactions: [],
    currentPrice,
    message: `Built ${txBuilderResult.length} transaction(s) for grid bet`,
  }

  for (const { tx, signers } of txBuilderResult) {
    tx.message.recentBlockhash = blockhash
    const messageBytes = tx.message.serialize()
    const messageBase64 = Buffer.from(messageBytes).toString('base64')
    const signerSecrets = signers.map((s: Keypair) => Buffer.from(s.secretKey).toString('base64'))
    result.transactions.push({ message: messageBase64, signers: signerSecrets })
  }

  return result
}

// ── Grid Session Transaction Builders ──────────────────────────────────────

export interface BuildGridBetSessionParams {
  userPublicKey: string
  assetId: number
  rowIndex: number
  wagerUsd: string
  finalizationTs: number
  columnIndex: number
  numColumns: number
}

/**
 * Build, sign, and send a place_grid_bet_session transaction.
 * The relayer signs — no user wallet popup needed.
 */
export async function buildAndSendGridBetSessionTransaction(
  params: BuildGridBetSessionParams,
  relayerKeypair: Keypair
): Promise<{ signature: string }> {
  const { userPublicKey, assetId, rowIndex, wagerUsd, finalizationTs, columnIndex, numColumns } = params
  const betOwner = new PublicKey(userPublicKey)
  const wagerUsdBigInt = BigInt(wagerUsd)
  const relayer = relayerKeypair.publicKey

  const asset = assetCache.getAsset(assetId)
  if (!asset) throw new Error(`Unknown asset ID: ${assetId}`)
  if (!asset.isEnabled) throw new Error(`Asset ${asset.symbol} is not enabled`)

  const feedId = asset.feedId
  const conn = getConnection()
  const hermesClient = getHermesClient()

  console.log(`[pyth-builder] Building session grid bet: asset=${asset.symbol}, row=${rowIndex}, user=${userPublicKey}`)

  const priceUpdates = await hermesClient.getLatestPriceUpdates([feedId], {
    encoding: 'base64',
    parsed: true,
  })
  if (!priceUpdates?.binary?.data?.[0]) {
    throw new Error('Failed to fetch price update from Hermes')
  }

  const priceUpdateData = priceUpdates.binary.data

  // Build with relayer as fee payer
  const pythReceiver = await createPythReceiver(relayer)
  const { postInstructions, priceFeedIdToPriceUpdateAccount, closeInstructions } =
    await pythReceiver.buildPostPriceUpdateAtomicInstructions(priceUpdateData)

  const priceUpdateAccount = priceFeedIdToPriceUpdateAccount[feedId]
  if (!priceUpdateAccount) {
    throw new Error(`Failed to get price update account for ${asset.symbol}`)
  }

  const nowSecs = Math.floor(Date.now() / 1000)
  const colIdx = Math.max(0, Math.round((finalizationTs - nowSecs) / 6))

  const gridBetSessionIx = buildPlaceGridBetSessionInstruction(
    relayer,
    betOwner,
    priceUpdateAccount,
    rowIndex,
    wagerUsdBigInt,
    assetId,
    finalizationTs,
    columnIndex >= 0 ? columnIndex : colIdx,
    numColumns,
  )

  const allInstructions = [
    ...postInstructions,
    { instruction: gridBetSessionIx, signers: [] },
    ...closeInstructions,
  ]

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed')
  const txBuilderResult = await pythReceiver.batchIntoVersionedTransactions(
    allInstructions,
    { tightComputeBudget: false }
  )

  // Sign all transactions with relayer + ephemeral Pyth signers
  const signatures: string[] = []
  for (const { tx, signers } of txBuilderResult) {
    tx.message.recentBlockhash = blockhash
    // Sign with all ephemeral signers first
    for (const signer of signers) {
      tx.sign([signer])
    }
    // Sign with relayer
    tx.sign([relayerKeypair])

    const sig = await conn.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      preflightCommitment: 'processed',
      maxRetries: 3,
    })
    signatures.push(sig)

    // Confirm
    await conn.confirmTransaction(
      { signature: sig, blockhash, lastValidBlockHeight },
      'confirmed'
    )
  }

  const finalSig = signatures[signatures.length - 1]
  console.log(`[pyth-builder] Session grid bet confirmed: ${finalSig}`)
  return { signature: finalSig }
}

/**
 * Build initialize_grid_session as a standalone transaction (user signs).
 * If an old session PDA exists (e.g. expired), closes it first in the same tx.
 */
export async function buildInitializeGridSessionTransaction(
  userPublicKey: string,
  depositLamports: bigint
): Promise<{ transactions: { message: string; signers: string[] }[] }> {
  const user = new PublicKey(userPublicKey)
  const conn = getConnection()

  const instructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
  ]

  // Check if an old session PDA exists — if so, close it first
  const [sessionPDA] = deriveGridSessionPDA(user)
  const existingAccount = await conn.getAccountInfo(sessionPDA)
  if (existingAccount) {
    instructions.push(buildCloseGridSessionInstruction(user, user))
  }

  instructions.push(buildInitializeGridSessionInstruction(user, depositLamports))
  const { blockhash } = await conn.getLatestBlockhash('confirmed')

  const messageV0 = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message()

  return {
    transactions: [{
      message: Buffer.from(messageV0.serialize()).toString('base64'),
      signers: [],
    }],
  }
}

/**
 * Build top_up_grid_session as a standalone transaction (user signs).
 */
export async function buildTopUpGridSessionTransaction(
  userPublicKey: string,
  amount: bigint
): Promise<{ transactions: { message: string; signers: string[] }[] }> {
  const user = new PublicKey(userPublicKey)
  const conn = getConnection()

  const instruction = buildTopUpGridSessionInstruction(user, amount)
  const { blockhash } = await conn.getLatestBlockhash('confirmed')

  const messageV0 = new TransactionMessage({
    payerKey: user,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
      instruction,
    ],
  }).compileToV0Message()

  return {
    transactions: [{
      message: Buffer.from(messageV0.serialize()).toString('base64'),
      signers: [],
    }],
  }
}
