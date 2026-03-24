import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, Keypair } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

// Load IDL
const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

const PROGRAM_ID = new PublicKey("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl, PROGRAM_ID, provider);
  const admin = provider.wallet.publicKey;

  // Load relayer keypair as the resolver
  const relayerPath = path.join(__dirname, "../services/backend/relayer-keypair.json");
  const relayerSecret = JSON.parse(fs.readFileSync(relayerPath, "utf8"));
  const relayerKeypair = Keypair.fromSecretKey(Uint8Array.from(relayerSecret));
  const resolver = relayerKeypair.publicKey;

  console.log("Initializing Grid Resolver Config...");
  console.log("Admin:", admin.toBase58());
  console.log("Resolver (relayer):", resolver.toBase58());

  // Derive PDAs
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    PROGRAM_ID
  );
  const [gridResolverConfigPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("grid_resolver_config")],
    PROGRAM_ID
  );

  console.log("Config PDA:", configPda.toBase58());
  console.log("GridResolverConfig PDA:", gridResolverConfigPda.toBase58());

  // Check if already initialized
  const existing = await provider.connection.getAccountInfo(gridResolverConfigPda);
  if (existing) {
    console.log("GridResolverConfig already initialized!");
    // Fetch and display current resolver
    try {
      const config = await program.account.gridResolverConfig.fetch(gridResolverConfigPda);
      console.log("Current resolver:", (config as any).resolver.toBase58());
      console.log("Current admin:", (config as any).admin.toBase58());
    } catch (e) {
      console.log("Could not parse existing config");
    }
    return;
  }

  // Initialize
  const sig = await program.methods
    .initializeGridResolver(resolver)
    .accounts({
      admin,
      config: configPda,
      gridResolverConfig: gridResolverConfigPda,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  console.log("Grid resolver initialized! Signature:", sig);

  // Verify
  const config = await program.account.gridResolverConfig.fetch(gridResolverConfigPda);
  console.log("Verified resolver:", (config as any).resolver.toBase58());
  console.log("Verified admin:", (config as any).admin.toBase58());
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
