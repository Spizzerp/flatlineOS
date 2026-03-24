import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));
const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);

  console.log("Current config:");
  const config = await (program.account as any).config.fetch(configPda);
  console.log("  max_price_staleness_secs:", config.maxPriceStalenessSecs);

  console.log("\nUpdating max_price_staleness_secs to 60...");

  const tx = await program.methods
    .updateConfig({
      maxPriceStalenessSecs: 60,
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

  console.log("Update tx:", tx);
  console.log(`View: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

  const updatedConfig = await (program.account as any).config.fetch(configPda);
  console.log("\nUpdated config:");
  console.log("  max_price_staleness_secs:", updatedConfig.maxPriceStalenessSecs);
}

main().catch(console.error);
