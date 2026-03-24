import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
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

  console.log("=== FLAT LINE LP Pool Diagnostic ===\n");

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

  console.log("PDAs:");
  console.log("  Config:", configPda.toBase58());
  console.log("  LP Pool:", lpPoolPda.toBase58());
  console.log("  LP Vault:", lpVaultPda.toBase58());
  console.log();

  // Fetch LP Pool state
  const lpPool = await program.account.lpPool.fetch(lpPoolPda) as any;

  // Fetch actual vault balance
  const vaultBalance = await provider.connection.getBalance(lpVaultPda);

  // Calculate available liquidity
  const totalLiquidity = lpPool.totalLiquidity.toNumber();
  const reservedLiquidity = lpPool.reservedLiquidity.toNumber();
  const available = totalLiquidity - reservedLiquidity;

  // Typical position requirement (approx)
  const typicalPositionReq = 0.035 * LAMPORTS_PER_SOL; // ~0.035 SOL for $5 at 100x

  console.log("=== LP Pool State ===");
  console.log(`  Total Liquidity:    ${(totalLiquidity / LAMPORTS_PER_SOL).toFixed(4)} SOL (${totalLiquidity} lamports)`);
  console.log(`  Reserved Liquidity: ${(reservedLiquidity / LAMPORTS_PER_SOL).toFixed(4)} SOL (${reservedLiquidity} lamports)`);
  console.log(`  Available:          ${(available / LAMPORTS_PER_SOL).toFixed(4)} SOL (${available} lamports)`);
  console.log(`  Open Positions:     ${lpPool.openPositions}`);
  console.log(`  Total Shares:       ${lpPool.totalShares.toString()}`);
  console.log();

  console.log("=== Vault Balance ===");
  console.log(`  Actual Balance:     ${(vaultBalance / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
  console.log(`  Difference from Total: ${((vaultBalance - totalLiquidity) / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
  console.log();

  console.log("=== Fee Tracking ===");
  console.log(`  Pending LP Fees:        ${(lpPool.pendingFees.toNumber() / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
  console.log(`  Pending Treasury Fees:  ${(lpPool.pendingTreasuryFees.toNumber() / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
  console.log(`  Pending Insurance Fees: ${(lpPool.pendingInsuranceFees.toNumber() / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
  console.log(`  Cumulative LP Fees:     ${(lpPool.cumulativeLpFees.toNumber() / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
  console.log(`  Total Volume USD:       $${(Number(lpPool.totalVolumeUsd) / 1_000_000).toFixed(2)}`);
  console.log();

  console.log("=== Capacity Analysis ===");
  // Get current SOL price estimate (use config's price or default)
  const estimatedSolPrice = 150; // Approximate current price

  // Calculate max_potential_payout requirements for each leverage tier
  // collateral = size_usd / sol_price, max_payout = collateral * leverage
  const sizes = [1, 5, 10];
  const leverages = [100, 500, 1000];

  console.log(`  Assuming SOL price: ~$${estimatedSolPrice}`);
  console.log();
  console.log("  Max Potential Payout Requirements (SOL):");
  console.log("  ┌─────────┬─────────┬─────────┬─────────┐");
  console.log("  │ Size    │  100x   │  500x   │  1000x  │");
  console.log("  ├─────────┼─────────┼─────────┼─────────┤");

  for (const size of sizes) {
    const collateral = size / estimatedSolPrice;
    const row = leverages.map(lev => {
      const maxPayout = collateral * lev;
      const canOpen = maxPayout * LAMPORTS_PER_SOL <= available;
      const payoutStr = maxPayout.toFixed(2).padStart(5);
      return canOpen ? `  ${payoutStr} ✓` : `  ${payoutStr} ✗`;
    });
    console.log(`  │ $${size.toString().padStart(2)}     │${row[0]} │${row[1]} │${row[2]} │`);
  }
  console.log("  └─────────┴─────────┴─────────┴─────────┘");
  console.log(`  ✓ = Can open, ✗ = Insufficient liquidity`);
  console.log();

  // Health check
  console.log("=== Health Check ===");
  if (available < typicalPositionReq) {
    console.log("  ❌ INSUFFICIENT LIQUIDITY - Cannot open new positions!");
    console.log(`     Need to add at least ${((typicalPositionReq - available) / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    console.log(`     Run: npm run deposit-lp -- 10`);
  } else if (available < typicalPositionReq * 5) {
    console.log("  ⚠️  LOW LIQUIDITY - Can only support a few more positions");
    console.log(`     Consider adding more LP: npm run deposit-lp -- 10`);
  } else {
    console.log("  ✅ Healthy - Sufficient liquidity for new positions");
  }

  // Check if reserved exceeds expectations
  if (lpPool.openPositions > 0) {
    const avgReservedPerPosition = reservedLiquidity / lpPool.openPositions;
    console.log(`  Average reserved per position: ${(avgReservedPerPosition / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
  }

  // Check accounting consistency
  const totalPendingFees = lpPool.pendingFees.toNumber() +
                           lpPool.pendingTreasuryFees.toNumber() +
                           lpPool.pendingInsuranceFees.toNumber();
  console.log();
  console.log("=== Accounting Consistency ===");
  console.log(`  Vault - (Total + Pending Fees): ${((vaultBalance - totalLiquidity - totalPendingFees) / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
  console.log(`  (Should be close to sum of open position collaterals)`);
}

main().catch(console.error);
