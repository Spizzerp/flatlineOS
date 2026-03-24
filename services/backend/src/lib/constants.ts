import { PublicKey } from '@solana/web3.js'
import { config } from '../config.js'

// Program ID - FLAT LINE on devnet
export const PROGRAM_ID = new PublicKey(config.programId)

// PDA Seeds
export const CONFIG_SEED = 'config'
export const LP_POOL_SEED = 'lp_pool'
export const LP_VAULT_SEED = 'lp_vault'
export const LP_SHARE_SEED = 'lp_share'
export const POSITION_SEED = 'position'
export const ASSET_CONFIG_SEED = 'asset_config'
export const ASSET_REGISTRY_SEED = 'asset_registry'
export const ASSET_RESERVATION_SEED = 'asset_reservation'
export const INSURANCE_FUND_SEED = 'insurance_fund'
export const INSURANCE_VAULT_SEED = 'insurance_vault'
export const INSURANCE_SHARE_SEED = 'insurance_share'
export const GRID_BET_SEED = 'grid_bet'
export const GRID_RESOLVER_CONFIG_SEED = 'grid_resolver_config'
export const GRID_SESSION_SEED = 'grid_session'

// Position size in microUSD (scaled by 1e6)
export const AMOUNT_TO_MICRO_USD: Record<string, number> = {
  '$1': 1_000_000,
  '$5': 5_000_000,
  '$10': 10_000_000,
  '$15': 15_000_000,
  '$20': 20_000_000,
  '$25': 25_000_000,
  '$50': 50_000_000,
}

// Position side enum values
export const SIDE_LONG = 0
export const SIDE_SHORT = 1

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
  const buf = Buffer.alloc(2)
  buf.writeUInt16LE(assetId)
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_CONFIG_SEED), buf],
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
  const buf = Buffer.alloc(2)
  buf.writeUInt16LE(assetId)
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_RESERVATION_SEED), buf],
    PROGRAM_ID
  )
}

export function deriveInsuranceFundPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(INSURANCE_FUND_SEED)],
    PROGRAM_ID
  )
}

export function deriveInsuranceVaultPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(INSURANCE_VAULT_SEED)],
    PROGRAM_ID
  )
}

export function deriveInsuranceSharePDA(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(INSURANCE_SHARE_SEED), user.toBuffer()],
    PROGRAM_ID
  )
}

export function deriveGridBetPDA(user: PublicKey, finalizationTs: number, targetRow: number): [PublicKey, number] {
  const tsBuf = Buffer.alloc(8)
  tsBuf.writeBigInt64LE(BigInt(finalizationTs))
  return PublicKey.findProgramAddressSync(
    [Buffer.from(GRID_BET_SEED), user.toBuffer(), tsBuf, Buffer.from([targetRow])],
    PROGRAM_ID
  )
}

export function deriveGridResolverConfigPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(GRID_RESOLVER_CONFIG_SEED)],
    PROGRAM_ID
  )
}

export function deriveGridSessionPDA(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(GRID_SESSION_SEED), user.toBuffer()],
    PROGRAM_ID
  )
}
