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

// ─── Category Mapping ────────────────────────────────────────────────────────

const CATEGORY_MAP: Record<string, number> = {
  crypto: 0,
  equity: 1,
  commodity: 2,
  forex: 3,
  index: 4,
};

// ─── Market Hours Parsing ────────────────────────────────────────────────────

const DAY_MAP: Record<string, number> = {
  mon: 1,
  tue: 2,
  wed: 4,
  thu: 8,
  fri: 16,
  sat: 32,
  sun: 64,
};

interface ParsedMarketHours {
  hasMarketHours: boolean;
  openHour: number;
  closeHour: number;
  tradingDays: number;
}

function parseMarketHours(input: string): ParsedMarketHours {
  const trimmed = input.trim().toLowerCase();

  if (trimmed === "24/7") {
    return {
      hasMarketHours: false,
      openHour: 0,
      closeHour: 0,
      tradingDays: 0,
    };
  }

  // Expected format: "14-21,Mon-Fri" or "14-21,Mon-Fri,Sat"
  const parts = trimmed.split(",");
  if (parts.length < 2) {
    throw new Error(
      `Invalid market hours format: "${input}". ` +
        `Expected "24/7" or "OPEN-CLOSE,DAYS" (e.g., "14-21,Mon-Fri")`
    );
  }

  // Parse hours
  const hourParts = parts[0].split("-");
  if (hourParts.length !== 2) {
    throw new Error(`Invalid hours format: "${parts[0]}". Expected "OPEN-CLOSE" (e.g., "14-21")`);
  }

  const openHour = parseInt(hourParts[0], 10);
  const closeHour = parseInt(hourParts[1], 10);

  if (isNaN(openHour) || isNaN(closeHour) || openHour < 0 || openHour > 23 || closeHour < 0 || closeHour > 23) {
    throw new Error(`Invalid hours: open=${openHour}, close=${closeHour}. Must be 0-23.`);
  }

  // Parse days - remaining parts after the hours
  let tradingDays = 0;
  for (let i = 1; i < parts.length; i++) {
    const dayStr = parts[i].trim();

    // Check for range (e.g., "Mon-Fri")
    if (dayStr.includes("-")) {
      const rangeParts = dayStr.split("-");
      if (rangeParts.length !== 2) {
        throw new Error(`Invalid day range: "${dayStr}"`);
      }

      const startDay = rangeParts[0].trim().toLowerCase();
      const endDay = rangeParts[1].trim().toLowerCase();

      if (!DAY_MAP[startDay] || !DAY_MAP[endDay]) {
        throw new Error(
          `Unknown day in range: "${dayStr}". ` +
            `Valid days: Mon, Tue, Wed, Thu, Fri, Sat, Sun`
        );
      }

      // Build the range by iterating through days in order
      const orderedDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
      const startIdx = orderedDays.indexOf(startDay);
      const endIdx = orderedDays.indexOf(endDay);

      if (startIdx <= endIdx) {
        for (let j = startIdx; j <= endIdx; j++) {
          tradingDays |= DAY_MAP[orderedDays[j]];
        }
      } else {
        // Wrap around (e.g., "Fri-Mon")
        for (let j = startIdx; j < orderedDays.length; j++) {
          tradingDays |= DAY_MAP[orderedDays[j]];
        }
        for (let j = 0; j <= endIdx; j++) {
          tradingDays |= DAY_MAP[orderedDays[j]];
        }
      }
    } else {
      // Single day
      const day = dayStr.toLowerCase();
      if (!DAY_MAP[day]) {
        throw new Error(
          `Unknown day: "${dayStr}". Valid days: Mon, Tue, Wed, Thu, Fri, Sat, Sun`
        );
      }
      tradingDays |= DAY_MAP[day];
    }
  }

  return {
    hasMarketHours: true,
    openHour,
    closeHour,
    tradingDays,
  };
}

// ─── CLI Argument Parsing ────────────────────────────────────────────────────

interface CliArgs {
  symbol: string;
  name: string;
  feedId: string;
  category: string;
  maxExposure: number;
  maxLeverage: number;
  maxConfidence: number;
  tradingFeeOverride: number;
  marketHours: string;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const parsed: Partial<CliArgs> = {};

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--symbol":
        parsed.symbol = args[++i];
        break;
      case "--name":
        parsed.name = args[++i];
        break;
      case "--feed-id":
        parsed.feedId = args[++i];
        break;
      case "--category":
        parsed.category = args[++i];
        break;
      case "--max-exposure":
        parsed.maxExposure = parseInt(args[++i], 10);
        break;
      case "--max-leverage":
        parsed.maxLeverage = parseInt(args[++i], 10);
        break;
      case "--max-confidence":
        parsed.maxConfidence = parseInt(args[++i], 10);
        break;
      case "--trading-fee-override":
        parsed.tradingFeeOverride = parseInt(args[++i], 10);
        break;
      case "--market-hours":
        parsed.marketHours = args[++i];
        break;
      case "--help":
      case "-h":
        printUsage();
        process.exit(0);
      default:
        console.error(`Unknown argument: ${args[i]}`);
        printUsage();
        process.exit(1);
    }
  }

  // Validate required args
  if (!parsed.symbol) {
    console.error("Error: --symbol is required");
    printUsage();
    process.exit(1);
  }
  if (!parsed.name) {
    console.error("Error: --name is required");
    printUsage();
    process.exit(1);
  }
  if (!parsed.feedId) {
    console.error("Error: --feed-id is required");
    printUsage();
    process.exit(1);
  }
  if (!parsed.category) {
    console.error("Error: --category is required");
    printUsage();
    process.exit(1);
  }

  const categoryLower = parsed.category.toLowerCase();
  if (!(categoryLower in CATEGORY_MAP)) {
    console.error(
      `Error: Invalid category "${parsed.category}". ` +
        `Valid: ${Object.keys(CATEGORY_MAP).join(", ")}`
    );
    process.exit(1);
  }

  // Validate symbol length
  if (Buffer.from(parsed.symbol, "utf8").length > 8) {
    console.error("Error: --symbol must be 8 bytes or less");
    process.exit(1);
  }

  // Validate name length
  if (Buffer.from(parsed.name, "utf8").length > 32) {
    console.error("Error: --name must be 32 bytes or less");
    process.exit(1);
  }

  // Validate feed ID length (should be 32 bytes = 64 hex chars)
  const cleanFeedId = parsed.feedId.startsWith("0x") ? parsed.feedId.slice(2) : parsed.feedId;
  if (cleanFeedId.length !== 64) {
    console.error("Error: --feed-id must be 32 bytes (64 hex characters)");
    process.exit(1);
  }

  return {
    symbol: parsed.symbol,
    name: parsed.name,
    feedId: parsed.feedId,
    category: categoryLower,
    maxExposure: parsed.maxExposure ?? 2000,
    maxLeverage: parsed.maxLeverage ?? 500,
    maxConfidence: parsed.maxConfidence ?? 100,
    tradingFeeOverride: parsed.tradingFeeOverride ?? 0,
    marketHours: parsed.marketHours ?? "24/7",
  };
}

function printUsage() {
  console.log(`
Usage: npm run add-asset -- [options]

Required:
  --symbol <SYM>          Asset symbol (max 8 chars, e.g., AAPL, GOLD, SOL)
  --name <NAME>           Full asset name (max 32 chars, e.g., "Apple Inc.")
  --feed-id <HEX>         Pyth price feed ID (0x-prefixed 64-char hex string)
  --category <CAT>        Asset category: crypto, equity, commodity, forex, index

Optional:
  --max-exposure <BPS>    Max LP exposure in basis points (default: 2000 = 20%)
  --max-leverage <N>      Max leverage multiplier (default: 500)
  --max-confidence <BPS>  Max oracle confidence in basis points (default: 100 = 1%)
  --trading-fee-override <BPS>  Override trading fee in bps (default: 0 = use global)
  --market-hours <HOURS>  Market hours (default: "24/7")
                          Format: "24/7" or "OPEN-CLOSE,DAYS"
                          Examples:
                            "24/7"            -> Always open (crypto)
                            "14-21,Mon-Fri"   -> US equity hours (UTC)
                            "22-21,Mon-Fri"   -> Near 24h weekday trading
                            "0-23,Mon-Sat"    -> 6 days a week

  -h, --help              Show this help message

Examples:
  # Add Apple stock (US equity hours)
  npm run add-asset -- --symbol AAPL --name "Apple Inc." \\
    --feed-id 0x49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688 \\
    --category equity --max-exposure 2000 --max-leverage 500 \\
    --max-confidence 50 --market-hours "14-21,Mon-Fri"

  # Add Gold (commodity, extended hours)
  npm run add-asset -- --symbol GOLD --name "Gold Spot" \\
    --feed-id 0x765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2 \\
    --category commodity --max-exposure 3000 --max-leverage 500 \\
    --market-hours "24/7"

Environment variables (required):
  ANCHOR_PROVIDER_URL     Solana RPC endpoint
  ANCHOR_WALLET           Path to admin wallet keypair
  `);
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const cliArgs = parseArgs();

  // Set up provider
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  console.log("=== FLAT LINE - Add Asset ===");
  console.log("Admin:", admin.toBase58());

  // Derive common PDAs
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );
  const [assetRegistryPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("asset_registry")],
    PROGRAM_ID
  );

  // Read current registry to get next_asset_id
  console.log("\nReading asset registry...");

  let registry: any;
  try {
    registry = await program.account.assetRegistry.fetch(assetRegistryPda);
  } catch (error: any) {
    console.error(
      "Failed to read asset registry. Has it been initialized?",
      "\nRun: npm run init-asset-registry"
    );
    process.exit(1);
  }

  const assetId: number = registry.nextAssetId;
  console.log("Registry state:");
  console.log("  Total Assets:", registry.totalAssets);
  console.log("  Next Asset ID:", assetId);
  console.log("  Enabled Assets:", registry.enabledAssets);

  // Parse market hours
  const marketHours = parseMarketHours(cliArgs.marketHours);
  const categoryNum = CATEGORY_MAP[cliArgs.category];

  // Derive PDAs for the new asset
  const assetIdBytes = Buffer.alloc(2);
  assetIdBytes.writeUInt16LE(assetId);

  const [assetConfigPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("asset_config"), assetIdBytes],
    PROGRAM_ID
  );
  const [assetReservationPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("asset_reservation"), assetIdBytes],
    PROGRAM_ID
  );

  console.log(`\nAdding asset: ${cliArgs.symbol} (${cliArgs.name})`);
  console.log("  Asset ID:", assetId);
  console.log("  Category:", cliArgs.category, `(${categoryNum})`);
  console.log("  Feed ID:", cliArgs.feedId);
  console.log("  Max Exposure:", cliArgs.maxExposure, `bps (${cliArgs.maxExposure / 100}%)`);
  console.log("  Max Leverage:", cliArgs.maxLeverage + "x");
  console.log("  Max Confidence:", cliArgs.maxConfidence, `bps (${cliArgs.maxConfidence / 100}%)`);
  console.log("  Trading Fee Override:", cliArgs.tradingFeeOverride, "bps");
  console.log(
    "  Market Hours:",
    marketHours.hasMarketHours
      ? `${marketHours.openHour}:00-${marketHours.closeHour}:00 UTC, days=${marketHours.tradingDays}`
      : "24/7"
  );
  console.log("  AssetConfig PDA:", assetConfigPda.toBase58());
  console.log("  AssetReservation PDA:", assetReservationPda.toBase58());

  // Build and send transaction
  const params = {
    feedId: hexToBytes(cliArgs.feedId),
    symbol: stringToBytes(cliArgs.symbol, 8),
    name: stringToBytes(cliArgs.name, 32),
    category: categoryNum,
    maxExposureBps: cliArgs.maxExposure,
    maxLeverage: cliArgs.maxLeverage,
    maxConfidenceBps: cliArgs.maxConfidence,
    tradingFeeBpsOverride: cliArgs.tradingFeeOverride,
    marketHours: {
      hasMarketHours: marketHours.hasMarketHours,
      openHour: marketHours.openHour,
      closeHour: marketHours.closeHour,
      tradingDays: marketHours.tradingDays,
    },
  };

  try {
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

    console.log("\nAsset added successfully!");
    console.log("Transaction:", tx);
    console.log(`View: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

    // Verify the created asset
    const config = await program.account.assetConfig.fetch(assetConfigPda) as any;
    const symbol = Buffer.from(config.symbol).toString("utf8").replace(/\0/g, "");
    const name = Buffer.from(config.name).toString("utf8").replace(/\0/g, "");

    console.log("\nCreated Asset:");
    console.log("  ID:", config.assetId);
    console.log("  Symbol:", symbol);
    console.log("  Name:", name);
    console.log("  Enabled:", config.isEnabled);
    console.log("  PDA:", assetConfigPda.toBase58());

    // Updated registry state
    const updatedRegistry = await program.account.assetRegistry.fetch(assetRegistryPda) as any;
    console.log("\nUpdated Registry:");
    console.log("  Total Assets:", updatedRegistry.totalAssets);
    console.log("  Next Asset ID:", updatedRegistry.nextAssetId);
    console.log("  Enabled Assets:", updatedRegistry.enabledAssets);
  } catch (error: any) {
    console.error("\nFailed to add asset:", error.message || error);
    if (error.logs) {
      console.error("\nProgram logs:");
      error.logs.forEach((log: string) => console.error("  " + log));
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Add asset failed:", error);
  process.exit(1);
});
