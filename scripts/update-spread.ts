import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

// Load IDL
const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

// Program ID
const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );

  console.log("=== Update spread_bps to 2 (0.02%) ===");
  console.log("Admin:", admin.toBase58());
  console.log("Config PDA:", configPda.toBase58());

  // Read current config
  const currentConfig = await program.account.config.fetch(configPda) as any;
  console.log("\nCurrent spread_bps:", currentConfig.spreadBps);

  if (currentConfig.spreadBps === 2) {
    console.log("spread_bps is already 2. No update needed.");
    return;
  }

  // Call update_config with only spread_bps changed
  const tx = await program.methods
    .updateConfig({
      maxPriceStalenessSecs: null,
      maxPositionSizeUsd: null,
      tradingFeeBps: null,
      liquidatorRewardBps: null,
      isPaused: null,
      newAdmin: null,
      newTreasury: null,
      spreadBps: 2,
      dynamicFeeEnabled: null,
      minDynamicFeeBps: null,
      maxDynamicFeeBps: null,
      lowUtilThresholdBps: null,
      highUtilThresholdBps: null,
      fundingRateEnabled: null,
      maxFundingRateBps: null,
      fundingIntervalSecs: null,
      feeAdjustor: null,
    })
    .accounts({
      admin: admin,
      config: configPda,
    })
    .rpc();

  console.log("\nTransaction signature:", tx);
  console.log(`View: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

  // Verify
  const updatedConfig = await program.account.config.fetch(configPda) as any;
  console.log("\nUpdated spread_bps:", updatedConfig.spreadBps);
  console.log("Done!");
}

main().catch((error) => {
  console.error("Failed to update spread:", error);
  process.exit(1);
});
