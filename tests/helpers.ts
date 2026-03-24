import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, Keypair, LAMPORTS_PER_SOL, Transaction } from "@solana/web3.js";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import * as fs from "fs";
import * as path from "path";

// ─── Program Setup ─────────────────────────────────────────────────────────

const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

export const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

// SOL/USD Pyth feed ID (devnet / mainnet)
export const SOL_USD_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

// Pyth Receiver program ID (devnet)
export const PYTH_RECEIVER_PROGRAM_ID = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");

// ─── PDA Derivation Helpers ────────────────────────────────────────────────

export function deriveConfigPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );
}

export function deriveLpPoolPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("lp_pool")],
    PROGRAM_ID
  );
}

export function deriveLpVaultPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("lp_vault")],
    PROGRAM_ID
  );
}

export function derivePositionPda(user: PublicKey, nonce: number): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), user.toBuffer(), Buffer.from([nonce])],
    PROGRAM_ID
  );
}

export function deriveAssetConfigPda(assetId: number): [PublicKey, number] {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(assetId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("asset_config"), buf],
    PROGRAM_ID
  );
}

export function deriveAssetReservationPda(assetId: number): [PublicKey, number] {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(assetId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("asset_reservation"), buf],
    PROGRAM_ID
  );
}

export function deriveAssetRegistryPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("asset_registry")],
    PROGRAM_ID
  );
}

export function deriveLpSharePda(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("lp_share"), user.toBuffer()],
    PROGRAM_ID
  );
}

export function deriveGridBetPda(user: PublicKey, finalizationTs: number, targetRow: number): [PublicKey, number] {
  const tsBuf = Buffer.alloc(8);
  tsBuf.writeBigInt64LE(BigInt(finalizationTs));
  return PublicKey.findProgramAddressSync(
    [Buffer.from("grid_bet"), user.toBuffer(), tsBuf, Buffer.from([targetRow])],
    PROGRAM_ID
  );
}

export function deriveGridResolverConfigPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("grid_resolver_config")],
    PROGRAM_ID
  );
}

export function deriveGridSessionPda(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("grid_session"), user.toBuffer()],
    PROGRAM_ID
  );
}

// ─── Utility Helpers ───────────────────────────────────────────────────────

export function hexToBytes(hex: string): number[] {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 2) {
    bytes.push(parseInt(clean.substr(i, 2), 16));
  }
  return bytes;
}

export function stringToBytes(str: string, length: number): number[] {
  const bytes = Buffer.from(str, "utf8");
  const padded = Buffer.alloc(length);
  bytes.copy(padded, 0, 0, Math.min(bytes.length, length));
  return [...padded];
}

// ─── UpdateConfig Params Builder ───────────────────────────────────────────

export interface UpdateConfigOverrides {
  maxPriceStalenessSecs?: number;
  maxPositionSizeUsd?: anchor.BN;
  tradingFeeBps?: number;
  liquidatorRewardBps?: number;
  isPaused?: boolean;
  newAdmin?: PublicKey;
  newTreasury?: PublicKey;
  spreadBps?: number;
  dynamicFeeEnabled?: boolean;
  minDynamicFeeBps?: number;
  maxDynamicFeeBps?: number;
  lowUtilThresholdBps?: number;
  highUtilThresholdBps?: number;
  fundingRateEnabled?: boolean;
  maxFundingRateBps?: number;
  fundingIntervalSecs?: number;
  feeAdjustor?: PublicKey;
}

export function buildUpdateConfigParams(overrides: UpdateConfigOverrides = {}) {
  return {
    maxPriceStalenessSecs: overrides.maxPriceStalenessSecs ?? null,
    maxPositionSizeUsd: overrides.maxPositionSizeUsd ?? null,
    tradingFeeBps: overrides.tradingFeeBps ?? null,
    liquidatorRewardBps: overrides.liquidatorRewardBps ?? null,
    isPaused: overrides.isPaused ?? null,
    newAdmin: overrides.newAdmin ?? null,
    newTreasury: overrides.newTreasury ?? null,
    spreadBps: overrides.spreadBps ?? null,
    dynamicFeeEnabled: overrides.dynamicFeeEnabled ?? null,
    minDynamicFeeBps: overrides.minDynamicFeeBps ?? null,
    maxDynamicFeeBps: overrides.maxDynamicFeeBps ?? null,
    lowUtilThresholdBps: overrides.lowUtilThresholdBps ?? null,
    highUtilThresholdBps: overrides.highUtilThresholdBps ?? null,
    fundingRateEnabled: overrides.fundingRateEnabled ?? null,
    maxFundingRateBps: overrides.maxFundingRateBps ?? null,
    fundingIntervalSecs: overrides.fundingIntervalSecs ?? null,
    feeAdjustor: overrides.feeAdjustor ?? null,
  };
}

// ─── Price Update Helper ───────────────────────────────────────────────────

/**
 * Fetch current price data from Pyth Hermes API and post it as a
 * PriceUpdateV2 account using the Pyth Solana Receiver SDK.
 *
 * Uses buildPostPriceUpdateAtomicInstructions (partial verification) —
 * same approach as the backend. Full Wormhole verification times out
 * on the local validator.
 *
 * Returns the PublicKey of the posted price update account.
 */
export async function postPriceUpdate(
  provider: anchor.AnchorProvider,
  feedId: string = SOL_USD_FEED_ID,
): Promise<PublicKey> {
  const cleanFeedId = feedId.startsWith("0x") ? feedId.slice(2) : feedId;

  // Fetch latest VAA from Hermes (base64 encoding — what the SDK expects)
  const hermesUrl = `https://hermes.pyth.network/v2/updates/price/latest?ids[]=${cleanFeedId}&encoding=base64`;
  const response = await fetch(hermesUrl);
  if (!response.ok) {
    throw new Error(`Hermes API error: ${response.status} ${response.statusText}`);
  }
  const hermesData = await response.json();

  if (!hermesData.binary?.data?.[0]) {
    throw new Error("No VAA data received from Hermes");
  }

  const priceUpdateDataArray: string[] = hermesData.binary.data;

  const pythReceiver = new PythSolanaReceiver({
    connection: provider.connection,
    wallet: provider.wallet as anchor.Wallet,
  });

  // Use buildPostPriceUpdateAtomicInstructions (partial verification, same as backend)
  const { postInstructions, priceFeedIdToPriceUpdateAccount } =
    await pythReceiver.buildPostPriceUpdateAtomicInstructions(priceUpdateDataArray);

  // Build a legacy transaction with all post instructions
  const tx = new Transaction();
  const allSigners: anchor.web3.Signer[] = [];
  for (const { instruction, signers } of postInstructions) {
    tx.add(instruction);
    allSigners.push(...signers);
  }

  await provider.sendAndConfirm(tx, allSigners, { commitment: "confirmed" });

  // Get the price update account for our feed (SDK may use different key formats)
  const priceUpdateAccount =
    priceFeedIdToPriceUpdateAccount[cleanFeedId] ||
    priceFeedIdToPriceUpdateAccount["0x" + cleanFeedId];
  if (!priceUpdateAccount) {
    const keys = Object.keys(priceFeedIdToPriceUpdateAccount);
    throw new Error(`No price update account for feed ${cleanFeedId}. Available keys: ${keys.join(", ")}`);
  }
  return priceUpdateAccount;
}

/**
 * Alternative: Post a price update using the atomic instructions approach.
 * Identical to postPriceUpdate — kept for backward compatibility.
 */
export const postPriceUpdateAtomic = postPriceUpdate;

// ─── Protocol Setup Helper ─────────────────────────────────────────────────

export interface ProtocolAccounts {
  program: Program;
  provider: anchor.AnchorProvider;
  admin: PublicKey;
  configPda: PublicKey;
  lpPoolPda: PublicKey;
  lpVaultPda: PublicKey;
  assetRegistryPda: PublicKey;
  assetConfigPda: PublicKey;
  assetReservationPda: PublicKey;
  lpSharePda: PublicKey;
}

/**
 * Initialize the full protocol for testing:
 * 1. initializeConfig
 * 2. initializeAssetRegistry
 * 3. addAsset (SOL with real feed ID)
 * 4. depositLp (5 SOL)
 *
 * Returns all relevant accounts for subsequent test operations.
 */
export async function initializeProtocol(
  provider?: anchor.AnchorProvider,
): Promise<ProtocolAccounts> {
  if (!provider) {
    provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);
  }

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  // Derive PDAs
  const [configPda] = deriveConfigPda();
  const [lpPoolPda] = deriveLpPoolPda();
  const [lpVaultPda] = deriveLpVaultPda();
  const [assetRegistryPda] = deriveAssetRegistryPda();
  const [assetConfigPda] = deriveAssetConfigPda(0);
  const [assetReservationPda] = deriveAssetReservationPda(0);
  const [lpSharePda] = deriveLpSharePda(admin);

  // Check if already initialized (idempotent — supports multiple test files sharing one validator)
  const existingConfig = await provider.connection.getAccountInfo(configPda);
  if (!existingConfig) {
    // 1. Initialize Config
    await program.methods
      .initializeConfig()
      .accounts({
        admin,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        treasury: admin,
        insuranceFund: admin,
        pythSolUsdFeed: admin, // placeholder, not used for trading
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // 2. Initialize Asset Registry
    await program.methods
      .initializeAssetRegistry()
      .accounts({
        admin,
        config: configPda,
        assetRegistry: assetRegistryPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // 3. Add SOL asset (asset_id = 0)
    const solFeedIdBytes = hexToBytes(SOL_USD_FEED_ID);
    await program.methods
      .addAsset({
        feedId: solFeedIdBytes,
        symbol: stringToBytes("SOL", 8),
        name: stringToBytes("Solana", 32),
        category: 0, // Crypto
        maxExposureBps: 5000, // 50%
        maxLeverage: 1000,
        maxConfidenceBps: 100, // 1%
        tradingFeeBpsOverride: 0, // use global
        marketHours: {
          hasMarketHours: false,
          openHour: 0,
          closeHour: 0,
          tradingDays: 0,
        },
      })
      .accounts({
        admin,
        config: configPda,
        assetRegistry: assetRegistryPda,
        assetConfig: assetConfigPda,
        assetReservation: assetReservationPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // 4. Deposit 50 SOL into LP pool (enough for all test suites sharing this validator)
    await program.methods
      .depositLp(new anchor.BN(50 * LAMPORTS_PER_SOL))
      .accounts({
        user: admin,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        lpShare: lpSharePda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  return {
    program,
    provider,
    admin,
    configPda,
    lpPoolPda,
    lpVaultPda,
    assetRegistryPda,
    assetConfigPda,
    assetReservationPda,
    lpSharePda,
  };
}

// ─── Event Parsing Helper ──────────────────────────────────────────────────

/**
 * Extract and decode Anchor events from a transaction's logs.
 * Returns an array of { name, data } for each event found.
 */
export function parseEventsFromLogs(
  program: Program,
  logs: string[],
): Array<{ name: string; data: any }> {
  const events: Array<{ name: string; data: any }> = [];
  const eventParser = new anchor.EventParser(program.programId, program.coder);

  // The EventParser.parseLogs returns an iterator
  const parsed = eventParser.parseLogs(logs);
  for (const event of parsed) {
    events.push({ name: event.name, data: event.data });
  }

  return events;
}

/**
 * Send a transaction and return its parsed events.
 */
export async function sendAndParseEvents(
  provider: anchor.AnchorProvider,
  program: Program,
  txSignature: string,
): Promise<Array<{ name: string; data: any }>> {
  const tx = await provider.connection.getTransaction(txSignature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });

  if (!tx?.meta?.logMessages) {
    return [];
  }

  return parseEventsFromLogs(program, tx.meta.logMessages);
}

// ─── Airdrop Helper ────────────────────────────────────────────────────────

/**
 * Airdrop SOL to a keypair and confirm.
 */
export async function airdrop(
  provider: anchor.AnchorProvider,
  to: PublicKey,
  amount: number = 10 * LAMPORTS_PER_SOL,
): Promise<void> {
  const sig = await provider.connection.requestAirdrop(to, amount);
  await provider.connection.confirmTransaction(sig, "confirmed");
}

// ─── Create Funded Trader ──────────────────────────────────────────────────

/**
 * Create a new keypair, airdrop SOL, and return a provider for it.
 */
export async function createFundedTrader(
  provider: anchor.AnchorProvider,
  amount: number = 10 * LAMPORTS_PER_SOL,
): Promise<{ keypair: Keypair; provider: anchor.AnchorProvider }> {
  const keypair = Keypair.generate();
  await airdrop(provider, keypair.publicKey, amount);

  const wallet = new anchor.Wallet(keypair);
  const traderProvider = new anchor.AnchorProvider(
    provider.connection,
    wallet,
    { commitment: "confirmed" },
  );

  return { keypair, provider: traderProvider };
}
