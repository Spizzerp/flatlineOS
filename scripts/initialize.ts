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

  console.log("Initializing FLAT LINE protocol...");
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
  console.log("Config:", configPda.toBase58());
  console.log("LP Pool:", lpPoolPda.toBase58());
  console.log("LP Vault:", lpVaultPda.toBase58());

  // For now, use admin as treasury and insurance fund
  // In production, these would be separate accounts
  const treasury = admin;
  const insuranceFund = admin;

  try {
    const tx = await program.methods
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

    console.log("\nInitialization successful!");
    console.log("Transaction signature:", tx);
    console.log(`\nView on explorer: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
  } catch (error: any) {
    if (error.message?.includes("already in use")) {
      console.log("\nProtocol already initialized!");

      // Fetch and display current config
      const config = await program.account.config.fetch(configPda) as any;
      console.log("\nCurrent Config:");
      console.log("  Admin:", config.admin.toBase58());
      console.log("  Treasury:", config.treasury.toBase58());
      console.log("  Max Position Size USD:", config.maxPositionSizeUsd.toString());
      console.log("  Trading Fee BPS:", config.tradingFeeBps);
      console.log("  Is Paused:", config.isPaused);
    } else {
      console.error("Error:", error);
      throw error;
    }
  }
}

main().catch(console.error);
