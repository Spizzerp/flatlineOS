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

  console.log("Initializing Insurance Fund...");
  console.log("Admin:", admin.toBase58());
  console.log("Program ID:", PROGRAM_ID.toBase58());

  // Derive PDAs
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );
  const [insuranceFundPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("insurance_fund")],
    PROGRAM_ID
  );
  const [insuranceVaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("insurance_vault")],
    PROGRAM_ID
  );

  console.log("\nPDAs:");
  console.log("Config:", configPda.toBase58());
  console.log("Insurance Fund:", insuranceFundPda.toBase58());
  console.log("Insurance Vault:", insuranceVaultPda.toBase58());

  try {
    const tx = await program.methods
      .initializeInsuranceFund()
      .accounts({
        admin: admin,
        config: configPda,
        insuranceFund: insuranceFundPda,
        insuranceVault: insuranceVaultPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("\nInsurance fund initialization successful!");
    console.log("Transaction signature:", tx);
    console.log(`\nView on explorer: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
  } catch (error: any) {
    if (error.message?.includes("already in use")) {
      console.log("\nInsurance fund already initialized!");

      // Fetch and display current state
      try {
        const fund = await program.account.insuranceFund.fetch(insuranceFundPda) as any;
        console.log("\nCurrent Insurance Fund State:");
        console.log("  Total Deposits:", fund.totalDeposits.toString(), "lamports");
        console.log("  Total Shares:", fund.totalShares.toString());
        console.log("  Cumulative Fees Received:", fund.cumulativeFeesReceived.toString(), "lamports");
      } catch (fetchErr) {
        console.log("Could not fetch insurance fund state:", fetchErr);
      }
    } else {
      console.error("Error:", error);
      throw error;
    }
  }
}

main().catch(console.error);
