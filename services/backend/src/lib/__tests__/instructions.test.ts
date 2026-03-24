import { describe, it, expect, vi } from 'vitest'

// Mock config before importing constants (which depends on config)
vi.mock('../../config.js', () => ({
  config: {
    programId: 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J',
    rpcEndpoint: 'https://api.devnet.solana.com',
    hermesEndpoint: 'https://hermes.pyth.network',
    relayerKeypair: null,
    port: 3002,
    host: '0.0.0.0',
    logLevel: 'info',
    corsOrigin: '*',
  },
}))

import { PublicKey, SystemProgram } from '@solana/web3.js'
import {
  buildOpenPositionInstruction,
  buildClosePositionInstruction,
  buildLiquidatePositionInstruction,
  buildComputeBudgetInstructions,
} from '../instructions.js'
import {
  PROGRAM_ID,
  SIDE_LONG,
  SIDE_SHORT,
  AMOUNT_TO_MICRO_USD,
  deriveConfigPDA,
  deriveLpPoolPDA,
  deriveLpVaultPDA,
  derivePositionPDA,
  deriveAssetConfigPDA,
  deriveAssetReservationPDA,
  deriveAssetRegistryPDA,
} from '../constants.js'

const TEST_USER = new PublicKey('8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3')
const TEST_PRICE_UPDATE = new PublicKey('4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4')
const TEST_LIQUIDATOR = new PublicKey('AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J')

// ---------------------------------------------------------------------------
// Instruction data layout verification
// ---------------------------------------------------------------------------

describe('buildOpenPositionInstruction', () => {
  it('encodes instruction data with correct layout (discriminator + side + size + leverage + nonce + assetId)', () => {
    const ix = buildOpenPositionInstruction(
      TEST_USER,
      TEST_PRICE_UPDATE,
      'long',
      '$5',
      500,
      3,
      2,
    )

    const data = ix.data
    // Total length: 8 (disc) + 1 (side) + 8 (size) + 2 (leverage) + 1 (nonce) + 2 (assetId) = 22
    expect(data.length).toBe(22)

    // Discriminator is first 8 bytes (just verify it's not all zeros)
    const disc = data.subarray(0, 8)
    expect(disc.some((b) => b !== 0)).toBe(true)

    // Side: long = 0
    expect(data.readUInt8(8)).toBe(SIDE_LONG)

    // Size: $5 = 5_000_000 as u64 LE
    expect(data.readBigUInt64LE(9)).toBe(BigInt(AMOUNT_TO_MICRO_USD['$5']))

    // Leverage: 500 as u16 LE
    expect(data.readUInt16LE(17)).toBe(500)

    // Nonce
    expect(data.readUInt8(19)).toBe(3)

    // Asset ID
    expect(data.readUInt16LE(20)).toBe(2)
  })

  it('encodes short side correctly', () => {
    const ix = buildOpenPositionInstruction(
      TEST_USER,
      TEST_PRICE_UPDATE,
      'short',
      '$1',
      100,
      0,
    )
    expect(ix.data.readUInt8(8)).toBe(SIDE_SHORT)
    expect(ix.data.readBigUInt64LE(9)).toBe(BigInt(AMOUNT_TO_MICRO_USD['$1']))
    expect(ix.data.readUInt16LE(17)).toBe(100)
  })

  it('includes correct account keys in order', () => {
    const nonce = 5
    const assetId = 1
    const ix = buildOpenPositionInstruction(
      TEST_USER,
      TEST_PRICE_UPDATE,
      'long',
      '$10',
      1000,
      nonce,
      assetId,
    )

    const [configPDA] = deriveConfigPDA()
    const [lpPoolPDA] = deriveLpPoolPDA()
    const [lpVaultPDA] = deriveLpVaultPDA()
    const [positionPDA] = derivePositionPDA(TEST_USER, nonce)
    const [assetConfigPDA] = deriveAssetConfigPDA(assetId)
    const [assetReservationPDA] = deriveAssetReservationPDA(assetId)

    expect(ix.keys[0].pubkey.equals(TEST_USER)).toBe(true)
    expect(ix.keys[0].isSigner).toBe(true)
    expect(ix.keys[1].pubkey.equals(configPDA)).toBe(true)
    expect(ix.keys[2].pubkey.equals(lpPoolPDA)).toBe(true)
    expect(ix.keys[3].pubkey.equals(lpVaultPDA)).toBe(true)
    expect(ix.keys[4].pubkey.equals(positionPDA)).toBe(true)
    expect(ix.keys[5].pubkey.equals(TEST_PRICE_UPDATE)).toBe(true)
    expect(ix.keys[6].pubkey.equals(assetConfigPDA)).toBe(true)
    expect(ix.keys[7].pubkey.equals(assetReservationPDA)).toBe(true)
    expect(ix.keys[8].pubkey.equals(SystemProgram.programId)).toBe(true)
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true)
  })
})

describe('buildClosePositionInstruction', () => {
  it('encodes instruction data with discriminator + nonce only', () => {
    const ix = buildClosePositionInstruction(TEST_USER, TEST_PRICE_UPDATE, 7, 0)
    expect(ix.data.length).toBe(9) // 8 disc + 1 nonce
    expect(ix.data.readUInt8(8)).toBe(7)
  })

  it('includes correct 9 account keys', () => {
    const ix = buildClosePositionInstruction(TEST_USER, TEST_PRICE_UPDATE, 2, 3)
    expect(ix.keys).toHaveLength(9)
    expect(ix.keys[0].pubkey.equals(TEST_USER)).toBe(true)
    expect(ix.keys[0].isSigner).toBe(true)
    // price update is at index 5
    expect(ix.keys[5].pubkey.equals(TEST_PRICE_UPDATE)).toBe(true)
  })
})

describe('buildLiquidatePositionInstruction', () => {
  it('encodes instruction data: discriminator + owner pubkey + nonce', () => {
    const ix = buildLiquidatePositionInstruction(
      TEST_LIQUIDATOR,
      TEST_USER,
      TEST_PRICE_UPDATE,
      4,
      0,
    )
    // 8 disc + 32 pubkey + 1 nonce = 41
    expect(ix.data.length).toBe(41)
    // The pubkey at bytes 8-40 should be the position owner
    const ownerBytes = ix.data.subarray(8, 40)
    expect(Buffer.from(ownerBytes).equals(TEST_USER.toBuffer())).toBe(true)
    expect(ix.data.readUInt8(40)).toBe(4)
  })

  it('includes correct 10 account keys with liquidator as signer', () => {
    const ix = buildLiquidatePositionInstruction(
      TEST_LIQUIDATOR,
      TEST_USER,
      TEST_PRICE_UPDATE,
      1,
      0,
    )
    expect(ix.keys).toHaveLength(10)
    expect(ix.keys[0].pubkey.equals(TEST_LIQUIDATOR)).toBe(true)
    expect(ix.keys[0].isSigner).toBe(true)
    // position owner at index 5
    expect(ix.keys[5].pubkey.equals(TEST_USER)).toBe(true)
    expect(ix.keys[5].isSigner).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// PDA derivation
// ---------------------------------------------------------------------------

describe('PDA derivation', () => {
  it('derives config PDA deterministically', () => {
    const [pda1, bump1] = deriveConfigPDA()
    const [pda2, bump2] = deriveConfigPDA()
    expect(pda1.equals(pda2)).toBe(true)
    expect(bump1).toBe(bump2)
  })

  it('derives different position PDAs for different nonces', () => {
    const [pda0] = derivePositionPDA(TEST_USER, 0)
    const [pda1] = derivePositionPDA(TEST_USER, 1)
    expect(pda0.equals(pda1)).toBe(false)
  })

  it('derives different asset config PDAs for different asset IDs', () => {
    const [pda0] = deriveAssetConfigPDA(0)
    const [pda1] = deriveAssetConfigPDA(1)
    expect(pda0.equals(pda1)).toBe(false)
  })

  it('derives different asset reservation PDAs for different asset IDs', () => {
    const [pda0] = deriveAssetReservationPDA(0)
    const [pda1] = deriveAssetReservationPDA(1)
    expect(pda0.equals(pda1)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Compute budget
// ---------------------------------------------------------------------------

describe('buildComputeBudgetInstructions', () => {
  it('returns exactly 2 instructions (unit limit + priority fee)', () => {
    const ixs = buildComputeBudgetInstructions()
    expect(ixs).toHaveLength(2)
  })
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

describe('Constants', () => {
  it('SIDE_LONG is 0, SIDE_SHORT is 1', () => {
    expect(SIDE_LONG).toBe(0)
    expect(SIDE_SHORT).toBe(1)
  })

  it('AMOUNT_TO_MICRO_USD maps all tiers correctly', () => {
    expect(AMOUNT_TO_MICRO_USD['$1']).toBe(1_000_000)
    expect(AMOUNT_TO_MICRO_USD['$5']).toBe(5_000_000)
    expect(AMOUNT_TO_MICRO_USD['$10']).toBe(10_000_000)
    expect(AMOUNT_TO_MICRO_USD['$15']).toBe(15_000_000)
    expect(AMOUNT_TO_MICRO_USD['$20']).toBe(20_000_000)
    expect(AMOUNT_TO_MICRO_USD['$25']).toBe(25_000_000)
    expect(AMOUNT_TO_MICRO_USD['$50']).toBe(50_000_000)
  })

  it('PROGRAM_ID is the expected devnet address', () => {
    expect(PROGRAM_ID.toBase58()).toBe('AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J')
  })
})
