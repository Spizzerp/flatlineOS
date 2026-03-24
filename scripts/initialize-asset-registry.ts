import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

// Load IDL
const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

// Program ID
const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

// ─── Helper Functions ────────────────────────────────────────────────────────

function hexToBytes(hex: string): number[] {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 2) {
    bytes.push(parseInt(clean.substr(i, 2), 16));
  }
  return bytes;
}

function stringToBytes(str: string, length: number): number[] {
  const bytes = Buffer.from(str, "utf8");
  const padded = Buffer.alloc(length);
  bytes.copy(padded, 0, 0, Math.min(bytes.length, length));
  return [...padded];
}

// ─── Asset Definitions ──────────────────────────────────────────────────────

interface AssetDefinition {
  id: number;
  symbol: string;
  name: string;
  feedId: string;
  category: number;
  maxExposureBps: number;
  maxLeverage: number;
  maxConfidenceBps: number;
  tradingFeeBpsOverride: number;
  marketHours: {
    hasMarketHours: boolean;
    openHour: number;
    closeHour: number;
    tradingDays: number;
  };
}

const INITIAL_ASSETS: AssetDefinition[] = [
  {
    id: 0,
    symbol: "SOL",
    name: "Solana",
    feedId: "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    category: 0, // Crypto
    maxExposureBps: 4000, // 40%
    maxLeverage: 1000,
    maxConfidenceBps: 100, // 1%
    tradingFeeBpsOverride: 0, // Use global default
    marketHours: {
      hasMarketHours: false, // 24/7
      openHour: 0,
      closeHour: 0,
      tradingDays: 0,
    },
  },
  {
    id: 1,
    symbol: "ETH",
    name: "Ethereum",
    feedId: "0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
    category: 0, // Crypto
    maxExposureBps: 4000, // 40%
    maxLeverage: 1000,
    maxConfidenceBps: 100, // 1%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: false,
      openHour: 0,
      closeHour: 0,
      tradingDays: 0,
    },
  },
  {
    id: 2,
    symbol: "BTC",
    name: "Bitcoin",
    feedId: "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    category: 0, // Crypto
    maxExposureBps: 4000, // 40%
    maxLeverage: 1000,
    maxConfidenceBps: 100, // 1%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: false,
      openHour: 0,
      closeHour: 0,
      tradingDays: 0,
    },
  },
  {
    id: 3,
    symbol: "XAU",
    name: "Gold",
    feedId: "0x765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2",
    category: 2, // Commodity
    maxExposureBps: 3000, // 30%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0, // Use global default
    marketHours: {
      hasMarketHours: true,
      openHour: 23, // Sun 23:00 UTC
      closeHour: 22, // Fri 22:00 UTC
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  {
    id: 4,
    symbol: "XAG",
    name: "Silver",
    feedId: "0xf2fb02c32b055c805e7238d628e5e9dadef274376114eb1f012337cabe93871e",
    category: 2, // Commodity
    maxExposureBps: 3000, // 30%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 23,
      closeHour: 22,
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  {
    id: 5,
    symbol: "USOIL",
    name: "US Crude Oil",
    feedId: "0x925ca92ff005ae943c158e3563f59698ce7e75c5a8c8dd43303a0a154887b3e6",
    category: 2, // Commodity
    maxExposureBps: 3000, // 30%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 23,
      closeHour: 22,
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  // ─── Equity Assets ──────────────────────────────────────────────────────────
  {
    id: 6,
    symbol: "AAPL",
    name: "Apple",
    feedId: "0x49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688",
    category: 1, // Equity
    maxExposureBps: 2500, // 25%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 14, // 14:00 UTC = 9:00 AM ET
      closeHour: 21, // 21:00 UTC = 4:00 PM ET
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  {
    id: 7,
    symbol: "TSLA",
    name: "Tesla",
    feedId: "0x16dad506d7db8da01c87581c87ca897a012a153557d4d578c3b9c9e1bc0632f1",
    category: 1, // Equity
    maxExposureBps: 2500, // 25%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 14,
      closeHour: 21,
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  {
    id: 8,
    symbol: "AMZN",
    name: "Amazon",
    feedId: "0xb5d0e0fa58a1f8b81498ae670ce93c872d14434b72c364885d4fa1b257cbb07a",
    category: 1, // Equity
    maxExposureBps: 2500, // 25%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 14,
      closeHour: 21,
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  {
    id: 9,
    symbol: "GOOG",
    name: "Alphabet",
    feedId: "0xe65ff435be42630439c96396653a342829e877e2aafaeaf1a10d0ee5fd2cf3f2",
    category: 1, // Equity
    maxExposureBps: 2500, // 25%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 14,
      closeHour: 21,
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
  {
    id: 10,
    symbol: "NVDA",
    name: "NVIDIA",
    feedId: "0xb1073854ed24cbc755dc527418f52b7d271f6cc967bbf8d8129112b18860a593",
    category: 1, // Equity
    maxExposureBps: 2500, // 25%
    maxLeverage: 1000,
    maxConfidenceBps: 200, // 2%
    tradingFeeBpsOverride: 0,
    marketHours: {
      hasMarketHours: true,
      openHour: 14,
      closeHour: 21,
      tradingDays: 31, // Mon-Fri (1+2+4+8+16) on-chain encoding
    },
  },
];

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  // Set up provider
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  console.log("=== FLAT LINE Asset Registry Initialization ===");
  console.log("Admin:", admin.toBase58());
  console.log("Program ID:", PROGRAM_ID.toBase58());

  // Derive PDAs
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );
  const [assetRegistryPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("asset_registry")],
    PROGRAM_ID
  );

  console.log("\nPDAs:");
  console.log("  Config:", configPda.toBase58());
  console.log("  Asset Registry:", assetRegistryPda.toBase58());

  // ─── Step 1: Initialize Asset Registry ─────────────────────────────────────

  console.log("\n--- Step 1: Initialize Asset Registry ---");

  const registryAccount = await provider.connection.getAccountInfo(assetRegistryPda);

  if (registryAccount) {
    console.log("Asset registry already initialized. Skipping...");
  } else {
    try {
      const tx = await program.methods
        .initializeAssetRegistry()
        .accounts({
          admin: admin,
          config: configPda,
          assetRegistry: assetRegistryPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      await provider.connection.confirmTransaction(tx, "confirmed");
      console.log("Asset registry initialized!");
      console.log("Transaction:", tx);
      console.log(`View: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
    } catch (error: any) {
      if (error.message?.includes("already in use")) {
        console.log("Asset registry already initialized (account in use). Skipping...");
      } else {
        console.error("Failed to initialize asset registry:", error.message || error);
        throw error;
      }
    }
  }

  // Wait for state to propagate
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // ─── Step 2: Add Initial Assets ────────────────────────────────────────────

  console.log("\n--- Step 2: Register Initial Assets ---");

  for (const asset of INITIAL_ASSETS) {
    console.log(`\nAdding asset: ${asset.symbol} (id=${asset.id})...`);

    // Derive PDAs for this asset
    const assetIdBytes = Buffer.alloc(2);
    assetIdBytes.writeUInt16LE(asset.id);

    const [assetConfigPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("asset_config"), assetIdBytes],
      PROGRAM_ID
    );
    const [assetReservationPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("asset_reservation"), assetIdBytes],
      PROGRAM_ID
    );

    console.log("  AssetConfig PDA:", assetConfigPda.toBase58());
    console.log("  AssetReservation PDA:", assetReservationPda.toBase58());

    // Check if already registered
    const existingConfig = await provider.connection.getAccountInfo(assetConfigPda);
    if (existingConfig) {
      console.log(`  ${asset.symbol} already registered. Skipping...`);
      continue;
    }

    try {
      const params = {
        feedId: hexToBytes(asset.feedId),
        symbol: stringToBytes(asset.symbol, 8),
        name: stringToBytes(asset.name, 32),
        category: asset.category,
        maxExposureBps: asset.maxExposureBps,
        maxLeverage: asset.maxLeverage,
        maxConfidenceBps: asset.maxConfidenceBps,
        tradingFeeBpsOverride: asset.tradingFeeBpsOverride,
        marketHours: {
          hasMarketHours: asset.marketHours.hasMarketHours,
          openHour: asset.marketHours.openHour,
          closeHour: asset.marketHours.closeHour,
          tradingDays: asset.marketHours.tradingDays,
        },
      };

      const tx = await program.methods
        .addAsset(params)
        .accounts({
          admin: admin,
          config: configPda,
          assetRegistry: assetRegistryPda,
          assetConfig: assetConfigPda,
          assetReservation: assetReservationPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      await provider.connection.confirmTransaction(tx, "confirmed");
      console.log(`  ${asset.symbol} registered successfully!`);
      console.log("  Transaction:", tx);
      console.log(`  View: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
    } catch (error: any) {
      if (error.message?.includes("already in use")) {
        console.log(`  ${asset.symbol} already registered (account in use). Skipping...`);
      } else {
        console.error(`  Failed to add ${asset.symbol}:`, error.message || error);
        if (error.logs) {
          console.error("  Program logs:");
          error.logs.forEach((log: string) => console.error("    " + log));
        }
        throw error;
      }
    }

    // Brief pause between transactions
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  // ─── Step 3: Verify Registry State ─────────────────────────────────────────

  console.log("\n--- Step 3: Verify Registry State ---");

  try {
    const registry = await program.account.assetRegistry.fetch(assetRegistryPda) as any;
    console.log("\nAsset Registry:");
    console.log("  Total Assets:", registry.totalAssets);
    console.log("  Next Asset ID:", registry.nextAssetId);
    console.log("  Enabled Assets:", registry.enabledAssets);

    // Verify each asset
    for (const asset of INITIAL_ASSETS) {
      const assetIdBytes = Buffer.alloc(2);
      assetIdBytes.writeUInt16LE(asset.id);

      const [assetConfigPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("asset_config"), assetIdBytes],
        PROGRAM_ID
      );

      try {
        const config = await program.account.assetConfig.fetch(assetConfigPda) as any;
        const symbol = Buffer.from(config.symbol).toString("utf8").replace(/\0/g, "");
        const name = Buffer.from(config.name).toString("utf8").replace(/\0/g, "");
        console.log(`\n  Asset ${config.assetId}: ${symbol} (${name})`);
        console.log(`    Enabled: ${config.isEnabled}`);
        console.log(`    Category: ${config.category}`);
        console.log(`    Max Exposure: ${config.maxExposureBps} bps (${config.maxExposureBps / 100}%)`);
        console.log(`    Max Leverage: ${config.maxLeverage}x`);
        console.log(`    Max Confidence: ${config.maxConfidenceBps} bps (${config.maxConfidenceBps / 100}%)`);
        console.log(`    Trading Fee Override: ${config.tradingFeeBpsOverride} bps`);
        console.log(`    Market Hours: ${config.marketHours.hasMarketHours ? `${config.marketHours.openHour}:00-${config.marketHours.closeHour}:00 UTC` : "24/7"}`);
        console.log(`    PDA: ${assetConfigPda.toBase58()}`);
      } catch {
        console.log(`\n  Asset ${asset.id}: NOT FOUND`);
      }
    }
  } catch (error: any) {
    console.error("Failed to verify registry:", error.message || error);
  }

  console.log("\n=== Asset Registry Initialization Complete ===");
}

main().catch((error) => {
  console.error("Asset registry initialization failed:", error);
  process.exit(1);
});
