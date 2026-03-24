import { Connection, PublicKey, TransactionInstruction } from '@solana/web3.js'
import { AnchorProvider, Program, Idl, BN } from '@coral-xyz/anchor'
import {
  PROGRAM_ID,
  CONFIG_SEED,
  LP_POOL_SEED,
  LP_VAULT_SEED,
  LP_SHARE_SEED,
  POSITION_SEED,
  ASSET_CONFIG_SEED,
  ASSET_REGISTRY_SEED,
  ASSET_RESERVATION_SEED,
  RPC_ENDPOINT,
} from './constants'

// IDL will be generated when Anchor builds - for now we define the interface
// In production, import from: import idl from '../target/idl/flatline.json'
export interface FlatlineIDL extends Idl {
  version: string
  name: string
  instructions: any[]
  accounts: any[]
  events: any[]
  errors: any[]
}

// Placeholder IDL - replace with generated IDL after anchor build
const IDL = {
  version: '0.1.0',
  name: 'flatline',
  address: PROGRAM_ID.toBase58(),
  metadata: {
    address: PROGRAM_ID.toBase58(),
  },
  instructions: [
    {
      name: 'initializeConfig',
      accounts: [
        { name: 'admin', isMut: true, isSigner: true },
        { name: 'config', isMut: true, isSigner: false },
        { name: 'lpPool', isMut: true, isSigner: false },
        { name: 'lpVault', isMut: false, isSigner: false },
        { name: 'treasury', isMut: false, isSigner: false },
        { name: 'insuranceFund', isMut: false, isSigner: false },
        { name: 'pythSolUsdFeed', isMut: false, isSigner: false },
        { name: 'systemProgram', isMut: false, isSigner: false },
      ],
      args: [],
    },
    {
      name: 'depositLp',
      accounts: [
        { name: 'user', isMut: true, isSigner: true },
        { name: 'config', isMut: false, isSigner: false },
        { name: 'lpPool', isMut: true, isSigner: false },
        { name: 'lpVault', isMut: true, isSigner: false },
        { name: 'lpShare', isMut: true, isSigner: false },
        { name: 'systemProgram', isMut: false, isSigner: false },
      ],
      args: [{ name: 'amount', type: 'u64' }],
    },
    {
      name: 'withdrawLp',
      accounts: [
        { name: 'user', isMut: true, isSigner: true },
        { name: 'config', isMut: false, isSigner: false },
        { name: 'lpPool', isMut: true, isSigner: false },
        { name: 'lpVault', isMut: true, isSigner: false },
        { name: 'lpShare', isMut: true, isSigner: false },
        { name: 'systemProgram', isMut: false, isSigner: false },
      ],
      args: [{ name: 'sharesToBurn', type: 'u64' }],
    },
    {
      name: 'openPosition',
      accounts: [
        { name: 'user', isMut: true, isSigner: true },
        { name: 'config', isMut: false, isSigner: false },
        { name: 'lpPool', isMut: true, isSigner: false },
        { name: 'lpVault', isMut: true, isSigner: false },
        { name: 'position', isMut: true, isSigner: false },
        { name: 'priceUpdate', isMut: false, isSigner: false },
        { name: 'systemProgram', isMut: false, isSigner: false },
      ],
      args: [
        { name: 'side', type: 'u8' },
        { name: 'sizeUsd', type: 'u64' },
        { name: 'leverage', type: 'u16' },
        { name: 'nonce', type: 'u8' },
      ],
    },
    {
      name: 'closePosition',
      accounts: [
        { name: 'user', isMut: true, isSigner: true },
        { name: 'config', isMut: false, isSigner: false },
        { name: 'lpPool', isMut: true, isSigner: false },
        { name: 'lpVault', isMut: true, isSigner: false },
        { name: 'position', isMut: true, isSigner: false },
        { name: 'priceUpdate', isMut: false, isSigner: false },
        { name: 'systemProgram', isMut: false, isSigner: false },
      ],
      args: [{ name: 'nonce', type: 'u8' }],
    },
    {
      name: 'liquidatePosition',
      accounts: [
        { name: 'liquidator', isMut: true, isSigner: true },
        { name: 'config', isMut: false, isSigner: false },
        { name: 'lpPool', isMut: true, isSigner: false },
        { name: 'lpVault', isMut: true, isSigner: false },
        { name: 'position', isMut: true, isSigner: false },
        { name: 'positionOwner', isMut: true, isSigner: false },
        { name: 'priceUpdate', isMut: false, isSigner: false },
        { name: 'systemProgram', isMut: false, isSigner: false },
      ],
      args: [
        { name: 'user', type: 'publicKey' },
        { name: 'nonce', type: 'u8' },
      ],
    },
  ],
  accounts: [
    { name: 'Config', type: { kind: 'struct', fields: [] } },
    { name: 'LpPool', type: { kind: 'struct', fields: [] } },
    { name: 'LpShare', type: { kind: 'struct', fields: [] } },
    { name: 'Position', type: { kind: 'struct', fields: [] } },
  ],
  events: [],
  errors: [],
}

// PDA Derivation Functions
export function deriveConfigPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(CONFIG_SEED)],
    PROGRAM_ID
  )
}

export function deriveLpPoolPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(LP_POOL_SEED)],
    PROGRAM_ID
  )
}

export function deriveLpVaultPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(LP_VAULT_SEED)],
    PROGRAM_ID
  )
}

export function deriveLpSharePDA(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(LP_SHARE_SEED), user.toBuffer()],
    PROGRAM_ID
  )
}

export function derivePositionPDA(user: PublicKey, nonce: number): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(POSITION_SEED), user.toBuffer(), Buffer.from([nonce])],
    PROGRAM_ID
  )
}

export function deriveAssetConfigPDA(assetId: number): [PublicKey, number] {
  const assetIdBuf = Buffer.alloc(2)
  assetIdBuf.writeUInt16LE(assetId)
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_CONFIG_SEED), assetIdBuf],
    PROGRAM_ID
  )
}

export function deriveAssetRegistryPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_REGISTRY_SEED)],
    PROGRAM_ID
  )
}

export function deriveAssetReservationPDA(assetId: number): [PublicKey, number] {
  const assetIdBuf = Buffer.alloc(2)
  assetIdBuf.writeUInt16LE(assetId)
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_RESERVATION_SEED), assetIdBuf],
    PROGRAM_ID
  )
}

// Create connection
export function createConnection(): Connection {
  return new Connection(RPC_ENDPOINT, {
    commitment: 'confirmed',
    wsEndpoint: RPC_ENDPOINT.replace('https', 'wss'),
  })
}

// Create Anchor program instance
export function createProgram(provider: AnchorProvider): Program<FlatlineIDL> {
  return new Program(IDL as any, provider)
}

// Account Types (matching Rust structs)
export interface ConfigAccount {
  admin: PublicKey
  treasury: PublicKey
  insuranceFund: PublicKey
  pythSolUsdFeed: PublicKey
  maxPriceStalenessSecs: number
  maxPositionSizeUsd: BN
  lpFeeBps: number
  treasuryFeeBps: number
  insuranceFeeBps: number
  tradingFeeBps: number
  liquidatorRewardBps: number
  isPaused: boolean
  bump: number
}

export interface LpPoolAccount {
  totalLiquidity: BN
  totalShares: BN
  unrealizedPnl: BN
  pendingFees: BN
  cumulativeLpFees: BN
  openPositions: number
  totalVolumeUsd: BN
  bump: number
}

export interface LpShareAccount {
  owner: PublicKey
  shares: BN
  lastDeposit: BN
  cumulativeDeposits: BN
  cumulativeWithdrawals: BN
  bump: number
}

export interface PositionAccount {
  owner: PublicKey
  nonce: number
  side: { long: {} } | { short: {} }
  sizeUsd: BN
  leverage: number
  entryPrice: BN
  priceExpo: number
  liquidationPrice: BN
  collateral: BN
  openTimestamp: BN
  isActive: boolean
  bump: number
}

// Helper to check if position is long
export function isLongPosition(position: PositionAccount): boolean {
  return 'long' in position.side
}

// Helper to get position side as string
export function getPositionSide(position: PositionAccount): 'long' | 'short' {
  return isLongPosition(position) ? 'long' : 'short'
}

// Fetch account helpers
export async function fetchConfig(connection: Connection): Promise<ConfigAccount | null> {
  const [configPDA] = deriveConfigPDA()
  const accountInfo = await connection.getAccountInfo(configPDA)
  if (!accountInfo) return null
  // Decode using Anchor (requires program instance)
  return null // Implement with actual Anchor decoding
}

export async function fetchLpPool(connection: Connection): Promise<LpPoolAccount | null> {
  const [lpPoolPDA] = deriveLpPoolPDA()
  const accountInfo = await connection.getAccountInfo(lpPoolPDA)
  if (!accountInfo) return null
  return null // Implement with actual Anchor decoding
}

export async function fetchPosition(
  connection: Connection,
  user: PublicKey,
  nonce: number
): Promise<PositionAccount | null> {
  const [positionPDA] = derivePositionPDA(user, nonce)
  const accountInfo = await connection.getAccountInfo(positionPDA)
  if (!accountInfo) return null
  return null // Implement with actual Anchor decoding
}

// Find user's active position (tries nonce 0-255)
export async function findActivePosition(
  connection: Connection,
  user: PublicKey
): Promise<{ position: PositionAccount; nonce: number } | null> {
  // For simplicity, we only check nonce 0 (single position per user for now)
  const position = await fetchPosition(connection, user, 0)
  if (position && position.isActive) {
    return { position, nonce: 0 }
  }
  return null
}

// Get next available nonce for new position
export async function getNextNonce(
  connection: Connection,
  user: PublicKey
): Promise<number> {
  // For simplicity, always use nonce 0 (single position per user)
  // In a full implementation, scan through nonces to find unused one
  const position = await fetchPosition(connection, user, 0)
  if (!position || !position.isActive) {
    return 0
  }
  // Position exists and is active - can't open another
  throw new Error('User already has an active position')
}
