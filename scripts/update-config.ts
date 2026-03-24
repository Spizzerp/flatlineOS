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

async function main() {
  // Set up provider
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  console.log("Updating config...");
  console.log("Admin:", admin.toBase58());

  // Derive Config PDA
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );

  console.log("Config PDA:", configPda.toBase58());

  // Fetch current config
  const configBefore = await program.account.config.fetch(configPda) as any;
  console.log("\nCurrent Config:");
  console.log("  Max Price Staleness:", configBefore.maxPriceStalenessSecs, "seconds");
  console.log("  Max Position Size USD:", configBefore.maxPositionSizeUsd.toString());
  console.log("  Trading Fee BPS:", configBefore.tradingFeeBps);
  console.log("  Is Paused:", configBefore.isPaused);

  // Update config - increase staleness to 120 seconds for devnet
  const newStaleness = 120; // 2 minutes for devnet testing

  try {
    const tx = await program.methods
      .updateConfig({
        maxPriceStalenessSecs: newStaleness,
        maxPositionSizeUsd: null,
        tradingFeeBps: null,
        liquidatorRewardBps: null,
        isPaused: null,
        newAdmin: null,
        newTreasury: null,
      })
      .accounts({
        admin: admin,
        config: configPda,
      })
      .rpc();

    console.log("\nConfig updated!");
    console.log("Transaction:", tx);
    console.log(`View: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

    // Fetch updated config
    const configAfter = await program.account.config.fetch(configPda) as any;
    console.log("\nNew Config:");
    console.log("  Max Price Staleness:", configAfter.maxPriceStalenessSecs, "seconds");

  } catch (error: any) {
    console.error("Error:", error.message || error);
    if (error.logs) {
      console.error("\nProgram logs:");
      error.logs.forEach((log: string) => console.error(log));
    }
  }
}

main().catch(console.error);
