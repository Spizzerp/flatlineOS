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

// Pyth SOL/USD price account on devnet
const PYTH_SOL_USD_DEVNET = new PublicKey("J83w4HKfqxwcq3BEMMkPFSppX3gqekLyLJBexebFVkix");

async function main() {
  // Set up provider
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  console.log("=== FLAT LINE Protocol Migration ===");
  console.log("Admin:", admin.toBase58());
  console.log("Program ID:", PROGRAM_ID.toBase58());

  // Derive PDAs
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );
  const [lpPoolPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("lp_pool")],
    PROGRAM_ID
  );
  const [lpVaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("lp_vault")],
    PROGRAM_ID
  );

  console.log("\nPDAs:");
  console.log("  Config:", configPda.toBase58());
  console.log("  LP Pool:", lpPoolPda.toBase58());
  console.log("  LP Vault:", lpVaultPda.toBase58());

  // Check if accounts exist
  const configAccount = await provider.connection.getAccountInfo(configPda);
  const lpPoolAccount = await provider.connection.getAccountInfo(lpPoolPda);
  const lpVaultAccount = await provider.connection.getAccountInfo(lpVaultPda);

  console.log("\n--- Current State ---");
  console.log("Config exists:", !!configAccount);
  console.log("LP Pool exists:", !!lpPoolAccount);
  console.log("LP Vault balance:", lpVaultAccount ? lpVaultAccount.lamports / 1e9 : 0, "SOL");

  if (!configAccount || !lpPoolAccount) {
    console.log("\nAccounts don't exist. Skipping migration, proceeding to initialization...");
  } else {
    // Step 1: Close old accounts
    console.log("\n--- Step 1: Closing old accounts ---");

    try {
      const closeTx = await program.methods
        .migrateCloseAccounts()
        .accounts({
          admin: admin,
          config: configPda,
          lpPool: lpPoolPda,
          lpVault: lpVaultPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log("Close transaction:", closeTx);
      console.log(`View: https://explorer.solana.com/tx/${closeTx}?cluster=devnet`);

      // Wait for confirmation
      await provider.connection.confirmTransaction(closeTx, "confirmed");
      console.log("Accounts closed successfully!");

    } catch (error: any) {
      if (error.message?.includes("MigrationBlockedByOpenPositions")) {
        console.error("\nERROR: Cannot migrate - there are open positions!");
        console.error("Please close all positions before running migration.");
        process.exit(1);
      }
      throw error;
    }
  }

  // Wait a moment for state to propagate
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Step 2: Reinitialize with new struct layout
  console.log("\n--- Step 2: Reinitializing protocol ---");

  // For now, use admin as treasury and insurance fund
  const treasury = admin;
  const insuranceFund = admin;

  try {
    const initTx = await program.methods
      .initializeConfig()
      .accounts({
        admin: admin,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        treasury: treasury,
        insuranceFund: insuranceFund,
        pythSolUsdFeed: PYTH_SOL_USD_DEVNET,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("Initialize transaction:", initTx);
    console.log(`View: https://explorer.solana.com/tx/${initTx}?cluster=devnet`);

    // Wait for confirmation
    await provider.connection.confirmTransaction(initTx, "confirmed");
    console.log("Protocol reinitialized successfully!");

  } catch (error: any) {
    console.error("Initialization error:", error);
    throw error;
  }

  // Step 3: Verify new state
  console.log("\n--- Step 3: Verifying new state ---");

  const newConfig = await program.account.config.fetch(configPda) as any;
  const newLpPool = await program.account.lpPool.fetch(lpPoolPda) as any;

  console.log("\nNew Config:");
  console.log("  Admin:", newConfig.admin.toBase58());
  console.log("  Treasury:", newConfig.treasury.toBase58());
  console.log("  Max Position Size USD:", newConfig.maxPositionSizeUsd.toString());
  console.log("  Trading Fee BPS:", newConfig.tradingFeeBps);
  console.log("  Is Paused:", newConfig.isPaused);

  console.log("\nNew LP Pool:");
  console.log("  Total Liquidity:", newLpPool.totalLiquidity.toString());
  console.log("  Total Shares:", newLpPool.totalShares.toString());
  console.log("  Open Positions:", newLpPool.openPositions);
  console.log("  Reserved Liquidity:", newLpPool.reservedLiquidity.toString());
  console.log("  Pending Treasury Fees:", newLpPool.pendingTreasuryFees.toString());
  console.log("  Pending Insurance Fees:", newLpPool.pendingInsuranceFees.toString());

  console.log("\n=== Migration Complete ===");
  console.log("\nNext steps:");
  console.log("1. Deposit initial LP liquidity to enable trading");
  console.log("2. Test opening/closing positions");
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
