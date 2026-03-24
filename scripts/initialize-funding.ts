import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

// Load IDL
const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

// ── PDA derivation ──────────────────────────────────────────────────────────

function deriveConfigPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
}

function deriveAssetRegistryPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from("asset_registry")], PROGRAM_ID);
}

function deriveAssetReservationPda(assetId: number): [PublicKey, number] {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(assetId);
  return PublicKey.findProgramAddressSync([Buffer.from("asset_reservation"), buf], PROGRAM_ID);
}

function derivePositionPda(user: PublicKey, nonce: number): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), user.toBuffer(), Buffer.from([nonce])],
    PROGRAM_ID,
  );
}

// ── Position struct offsets (after 8-byte discriminator) ─────────────────────

const DISC = 8;
const POS_OWNER_OFFSET = DISC;         // Pubkey (32)
const POS_NONCE_OFFSET = DISC + 32;    // u8 (1)
const POS_SIDE_OFFSET = DISC + 33;     // u8 (1)
const POS_SIZE_USD_OFFSET = DISC + 34; // u64 (8)
const POS_LEVERAGE_OFFSET = DISC + 42; // u16 (2)
// entry_price i64, price_expo i32, liquidation_price i64, collateral u64, max_potential_payout u64, open_timestamp i64
const POS_IS_ACTIVE_OFFSET = DISC + 42 + 2 + 8 + 4 + 8 + 8 + 8 + 8; // = DISC + 88
const POS_COLLATERAL_OFFSET = DISC + 34 + 8 + 2 + 8 + 4 + 8; // = DISC + 64
const POS_ASSET_ID_OFFSET = POS_IS_ACTIVE_OFFSET + 1 + 1; // skip is_active (1) + bump (1) → u16

interface ParsedPosition {
  owner: PublicKey;
  nonce: number;
  side: number; // 0=long, 1=short
  sizeUsd: bigint;
  leverage: number;
  collateral: bigint;
  isActive: boolean;
  assetId: number;
}

function parsePosition(data: Buffer): ParsedPosition {
  return {
    owner: new PublicKey(data.subarray(POS_OWNER_OFFSET, POS_OWNER_OFFSET + 32)),
    nonce: data.readUInt8(POS_NONCE_OFFSET),
    side: data.readUInt8(POS_SIDE_OFFSET),
    sizeUsd: data.readBigUInt64LE(POS_SIZE_USD_OFFSET),
    leverage: data.readUInt16LE(POS_LEVERAGE_OFFSET),
    collateral: data.readBigUInt64LE(POS_COLLATERAL_OFFSET),
    isActive: data.readUInt8(POS_IS_ACTIVE_OFFSET) === 1,
    assetId: data.readUInt16LE(POS_ASSET_ID_OFFSET),
  };
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const connection = provider.connection;

  console.log("=== Funding Rate Migration Script ===");
  console.log("Cluster:", connection.rpcEndpoint);
  console.log("Admin:", provider.wallet.publicKey.toBase58());

  // 1. Scan all position accounts (filter by program owner)
  console.log("\n1. Scanning all Position accounts...");
  const positionAccounts = await connection.getProgramAccounts(PROGRAM_ID, {
    filters: [
      { dataSize: 130 }, // Position account size (discriminator included in data)
    ],
  });

  console.log(`   Found ${positionAccounts.length} Position accounts`);

  // 2. Parse and filter active positions
  const activePositions: ParsedPosition[] = [];
  for (const { pubkey, account } of positionAccounts) {
    try {
      const pos = parsePosition(account.data);
      if (pos.isActive) {
        activePositions.push(pos);
      }
    } catch (e) {
      console.warn(`   Skipping account ${pubkey.toBase58()}: parse error`);
    }
  }
  console.log(`   Active positions: ${activePositions.length}`);

  if (activePositions.length === 0) {
    console.log("\n   No active positions. Default zeros are correct for AssetReservation.");
    console.log("   Migration not needed.");
    return;
  }

  // 3. Aggregate exposure per asset per side
  const exposureMap = new Map<number, { longExposure: bigint; shortExposure: bigint }>();
  for (const pos of activePositions) {
    if (!exposureMap.has(pos.assetId)) {
      exposureMap.set(pos.assetId, { longExposure: 0n, shortExposure: 0n });
    }
    const entry = exposureMap.get(pos.assetId)!;
    if (pos.side === 0) {
      entry.longExposure += pos.collateral;
    } else {
      entry.shortExposure += pos.collateral;
    }
  }

  // 4. Print summary
  console.log("\n2. Exposure summary per asset:");
  console.log("   ┌─────────┬──────────────────┬──────────────────┐");
  console.log("   │ AssetID │  Long Exposure   │  Short Exposure  │");
  console.log("   ├─────────┼──────────────────┼──────────────────┤");
  for (const [assetId, exp] of exposureMap) {
    const longLamports = exp.longExposure.toString().padStart(16);
    const shortLamports = exp.shortExposure.toString().padStart(16);
    console.log(`   │ ${assetId.toString().padStart(7)} │ ${longLamports} │ ${shortLamports} │`);
  }
  console.log("   └─────────┴──────────────────┴──────────────────┘");

  // 5. Verify AssetReservation accounts exist
  console.log("\n3. Checking AssetReservation accounts...");
  for (const [assetId] of exposureMap) {
    const [reservationPda] = deriveAssetReservationPda(assetId);
    const info = await connection.getAccountInfo(reservationPda);
    if (!info) {
      console.error(`   ERROR: AssetReservation for asset ${assetId} not found at ${reservationPda.toBase58()}`);
      console.error("   You must add the asset before running this migration.");
      process.exit(1);
    }
    console.log(`   Asset ${assetId}: ${reservationPda.toBase58()} ✓`);
  }

  // NOTE: Currently there is no admin instruction to directly set long_exposure/short_exposure
  // on AssetReservation. The on-chain program tracks these automatically when positions are
  // opened/closed. This script serves as a VERIFICATION tool for post-migration consistency.
  //
  // If you need to manually set exposure values, you would need to add an admin instruction
  // to the program (e.g., `set_asset_exposure`). For a fresh deploy with funding rates enabled
  // from the start, the default zeros are correct since all new positions will increment
  // exposure as they open.

  console.log("\n4. Verification: Current on-chain AssetReservation state:");
  for (const [assetId, expectedExp] of exposureMap) {
    const [reservationPda] = deriveAssetReservationPda(assetId);
    const info = await connection.getAccountInfo(reservationPda);
    if (!info) continue;

    const data = info.data;
    const offset = 8; // discriminator
    // asset_id (2) + reserved_liquidity (8) + open_positions (4) + total_volume_usd (16) + bump (1) = 31
    const storedLong = data.readBigUInt64LE(offset + 2 + 8 + 4 + 16 + 1);
    const storedShort = data.readBigUInt64LE(offset + 2 + 8 + 4 + 16 + 1 + 8);

    const longMatch = storedLong === expectedExp.longExposure ? "✓" : "✗ MISMATCH";
    const shortMatch = storedShort === expectedExp.shortExposure ? "✓" : "✗ MISMATCH";

    console.log(`   Asset ${assetId}:`);
    console.log(`     Long:  stored=${storedLong} expected=${expectedExp.longExposure} ${longMatch}`);
    console.log(`     Short: stored=${storedShort} expected=${expectedExp.shortExposure} ${shortMatch}`);
  }

  console.log("\n=== Migration verification complete ===");
  console.log("If there are MISMATCH entries above, positions were opened before");
  console.log("funding rate tracking was deployed. The on-chain backward-compat");
  console.log("logic (entry_funding_index==0 skip) handles these gracefully.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
