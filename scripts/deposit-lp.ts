import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

// Load IDL
const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

// Program ID
const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

async function main() {
  // Get amount from command line args (default 1 SOL)
  const amountSol = parseFloat(process.argv[2] || "1");
  const amountLamports = Math.floor(amountSol * LAMPORTS_PER_SOL);

  // Set up provider
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const user = provider.wallet.publicKey;

  console.log(`Depositing ${amountSol} SOL to LP Pool...`);
  console.log("User:", user.toBase58());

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
  const [lpSharePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("lp_share"), user.toBuffer()],
    PROGRAM_ID
  );

  console.log("\nPDAs:");
  console.log("Config:", configPda.toBase58());
  console.log("LP Pool:", lpPoolPda.toBase58());
  console.log("LP Vault:", lpVaultPda.toBase58());
  console.log("LP Share (user):", lpSharePda.toBase58());

  try {
    const tx = await program.methods
      .depositLp(new anchor.BN(amountLamports))
      .accounts({
        user: user,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        lpShare: lpSharePda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("\nDeposit successful!");
    console.log("Transaction signature:", tx);
    console.log(`\nView on explorer: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

    // Fetch updated LP Pool state
    const lpPool = await program.account.lpPool.fetch(lpPoolPda) as any;
    console.log("\nLP Pool State:");
    console.log("  Total Liquidity:", (lpPool.totalLiquidity.toNumber() / LAMPORTS_PER_SOL).toFixed(4), "SOL");
    console.log("  Total Shares:", lpPool.totalShares.toString());

    // Fetch user's LP shares
    const lpShare = await program.account.lpShare.fetch(lpSharePda) as any;
    console.log("\nYour LP Shares:", lpShare.shares.toString());

  } catch (error: any) {
    console.error("Error:", error.message || error);
    if (error.logs) {
      console.error("\nProgram logs:");
      error.logs.forEach((log: string) => console.error(log));
    }
  }
}

main().catch(console.error);
