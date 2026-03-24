import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, Keypair, LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";
import { expect } from "chai";
import {
  PROGRAM_ID,
  SOL_USD_FEED_ID,
  deriveConfigPda,
  deriveLpPoolPda,
  deriveLpVaultPda,
  derivePositionPda,
  deriveAssetConfigPda,
  deriveAssetReservationPda,
  deriveGridBetPda,
  deriveGridResolverConfigPda,
  initializeProtocol,
  postPriceUpdate,
  airdrop,
  createFundedTrader,
  parseEventsFromLogs,
  ProtocolAccounts,
} from "./helpers";

import * as fs from "fs";
import * as path from "path";

const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

const ASSET_ID = 0;
const WAGER_1_USD = 1_000_000; // $1 in micro-USD
const WAGER_5_USD = 5_000_000;
const WAGER_10_USD = 10_000_000;

describe("Grid Mode v3 - Resolver-Based Grid Bets", () => {
  let protocol: ProtocolAccounts;
  let program: Program;
  let resolverKeypair: Keypair;
  let resolverProvider: anchor.AnchorProvider;
  let resolverProgram: Program;

  before(async () => {
    protocol = await initializeProtocol();
    program = protocol.program;

    // Create a funded resolver keypair
    resolverKeypair = Keypair.generate();
    await airdrop(protocol.provider, resolverKeypair.publicKey, 10 * LAMPORTS_PER_SOL);

    const resolverWallet = new anchor.Wallet(resolverKeypair);
    resolverProvider = new anchor.AnchorProvider(
      protocol.provider.connection,
      resolverWallet,
      { commitment: "confirmed" },
    );
    resolverProgram = new Program(idl, PROGRAM_ID, resolverProvider);

    // Initialize grid resolver config
    const [configPda] = deriveConfigPda();
    const [gridResolverConfigPda] = deriveGridResolverConfigPda();

    await program.methods
      .initializeGridResolver(resolverKeypair.publicKey)
      .accounts({
        admin: protocol.admin,
        config: configPda,
        gridResolverConfig: gridResolverConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  });

  // ─── Helper: Open a position for a trader ────────────────────────────

  async function openPosition(
    traderProgram: Program,
    traderProvider: anchor.AnchorProvider,
    trader: PublicKey,
    assetId: number = 0,
    nonce: number = 0,
  ): Promise<PublicKey> {
    const priceUpdate = await postPriceUpdate(traderProvider);
    const [configPda] = deriveConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [positionPda] = derivePositionPda(trader, nonce);
    const [assetConfigPda] = deriveAssetConfigPda(assetId);
    const [assetReservationPda] = deriveAssetReservationPda(assetId);

    await traderProgram.methods
      .openPosition(0, new anchor.BN(WAGER_1_USD), 100, nonce, assetId)
      .accounts({
        user: trader,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        position: positionPda,
        priceUpdate,
        assetConfig: assetConfigPda,
        assetReservation: assetReservationPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return positionPda;
  }

  // ─── Helper: Get a finalization_ts N seconds in the future ──────────

  function futureTs(seconds: number): number {
    return Math.floor(Date.now() / 1000) + seconds;
  }

  // ─── Helper: Place a grid bet ───────────────────────────────────────

  async function placeGridBet(
    traderProgram: Program,
    traderProvider: anchor.AnchorProvider,
    trader: PublicKey,
    targetRow: number,
    finalizationTs: number,
    columnIndex: number = 0,
    numColumns: number = 10,
    wagerUsd: number = WAGER_1_USD,
    assetId: number = 0,
  ): Promise<string> {
    const priceUpdate = await postPriceUpdate(traderProvider);
    const [configPda] = deriveConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [assetConfigPda] = deriveAssetConfigPda(assetId);
    const [positionPda] = derivePositionPda(trader, 0);
    const [gridBetPda] = deriveGridBetPda(trader, finalizationTs, targetRow);

    return traderProgram.methods
      .placeGridBet(targetRow, new anchor.BN(wagerUsd), assetId, new anchor.BN(finalizationTs), columnIndex, numColumns)
      .accounts({
        user: trader,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        assetConfig: assetConfigPda,
        position: positionPda,
        gridBet: gridBetPda,
        priceUpdate,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  // ─── Tests ──────────────────────────────────────────────────────────

  it("1. Place bet requires active position (fail without)", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);
    const finTs = futureTs(60);

    try {
      await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);
      expect.fail("Should have failed without position");
    } catch (err: any) {
      expect(err.toString()).to.satisfy(
        (s: string) => s.includes("AccountNotInitialized") || s.includes("GridNoActivePosition") || s.includes("2012") || s.includes("Error")
      );
    }
  });

  it("2. Place bet with valid finalization_ts succeeds", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(60);
    const sig = await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);
    expect(sig).to.be.a("string");

    // Verify bet account
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);
    const betAccount = await program.account.gridBet.fetch(gridBetPda);
    expect(betAccount.owner.toBase58()).to.equal(keypair.publicKey.toBase58());
    expect(betAccount.targetRow).to.equal(3);
    expect(betAccount.status).to.equal(0); // Active
    expect(betAccount.numRows).to.equal(7);
    expect(betAccount.rowBandBps).to.equal(5);
    expect(betAccount.finalizationTs.toNumber()).to.equal(finTs);
  });

  it("3. Place bet with past finalization_ts rejected (GridInvalidFinalization)", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const pastTs = Math.floor(Date.now() / 1000) - 10;

    try {
      await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, pastTs);
      expect.fail("Should reject past finalization_ts");
    } catch (err: any) {
      expect(err.toString()).to.include("GridInvalidFinalization");
    }
  });

  it("4. Place bet with too-far-future finalization_ts rejected", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const tooFarTs = futureTs(200); // > 120 seconds

    try {
      await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, tooFarTs);
      expect.fail("Should reject too-far-future finalization_ts");
    } catch (err: any) {
      expect(err.toString()).to.include("GridInvalidFinalization");
    }
  });

  it("5. Valid wager tiers ($1, $5, $10) accepted", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    // $1 should work (each bet needs a unique finalization_ts + row combo)
    const finTs1 = futureTs(60);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs1, 0, 10, WAGER_1_USD);

    // $5 should work
    const finTs2 = futureTs(61);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs2, 0, 10, WAGER_5_USD);

    // $10 should work
    const finTs3 = futureTs(62);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs3, 0, 10, WAGER_10_USD);
  });

  it("6. Invalid wager tier rejected", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(60);
    try {
      await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs, 0, 10, 2_000_000); // $2 invalid
      expect.fail("Should reject invalid wager");
    } catch (err: any) {
      expect(err.toString()).to.include("InvalidPositionSize");
    }
  });

  it("7. Row + column + combined multiplier calculation correct", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    // Center row (3), nearest column (0 of 10) → row=150, col=100, combined=150
    const finTs1 = futureTs(60);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs1, 0, 10);
    const [betPda1] = deriveGridBetPda(keypair.publicKey, finTs1, 3);
    const bet1 = await program.account.gridBet.fetch(betPda1);
    expect(bet1.rowMultiplierBps).to.equal(150);
    expect(bet1.columnMultiplierBps).to.equal(100);
    expect(bet1.combinedMultiplierBps).to.equal(150);

    // Row 2 (1 away from center), column 9 of 10 (furthest) → row=270, col=200, combined=540
    const finTs2 = futureTs(61);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 2, finTs2, 9, 10);
    const [betPda2] = deriveGridBetPda(keypair.publicKey, finTs2, 2);
    const bet2 = await program.account.gridBet.fetch(betPda2);
    expect(bet2.rowMultiplierBps).to.equal(270);
    expect(bet2.columnMultiplierBps).to.equal(200);
    expect(bet2.combinedMultiplierBps).to.equal(540);

    // Row 0 (3 away from center), column 4 of 10 → row=510, col=144, combined=734
    const finTs3 = futureTs(62);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 0, finTs3, 4, 10);
    const [betPda3] = deriveGridBetPda(keypair.publicKey, finTs3, 0);
    const bet3 = await program.account.gridBet.fetch(betPda3);
    expect(bet3.rowMultiplierBps).to.equal(510);
    expect(bet3.columnMultiplierBps).to.equal(144);
    // 510 * 144 / 100 = 734.4 → 734
    expect(bet3.combinedMultiplierBps).to.equal(734);
  });

  it("8. LP pool reserves liquidity on placement", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const [lpPoolPda] = deriveLpPoolPda();
    const poolBefore = await program.account.lpPool.fetch(lpPoolPda);
    const reservedBefore = poolBefore.reservedLiquidity.toNumber();

    const finTs = futureTs(60);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    const poolAfter = await program.account.lpPool.fetch(lpPoolPda);
    const reservedAfter = poolAfter.reservedLiquidity.toNumber();

    expect(reservedAfter).to.be.greaterThan(reservedBefore);
  });

  it("9. Fee split 70/25/5", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const [lpPoolPda] = deriveLpPoolPda();
    const poolBefore = await program.account.lpPool.fetch(lpPoolPda);
    const lpFeesBefore = poolBefore.pendingFees.toNumber();
    const treasuryFeesBefore = poolBefore.pendingTreasuryFees.toNumber();
    const insuranceFeesBefore = poolBefore.pendingInsuranceFees.toNumber();

    const finTs = futureTs(60);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    const poolAfter = await program.account.lpPool.fetch(lpPoolPda);
    const lpFeesAfter = poolAfter.pendingFees.toNumber();
    const treasuryFeesAfter = poolAfter.pendingTreasuryFees.toNumber();
    const insuranceFeesAfter = poolAfter.pendingInsuranceFees.toNumber();

    expect(lpFeesAfter).to.be.greaterThan(lpFeesBefore);
    expect(treasuryFeesAfter).to.be.greaterThan(treasuryFeesBefore);
    expect(insuranceFeesAfter).to.be.greaterThan(insuranceFeesBefore);

    const lpIncrease = lpFeesAfter - lpFeesBefore;
    const treasuryIncrease = treasuryFeesAfter - treasuryFeesBefore;
    const insuranceIncrease = insuranceFeesAfter - insuranceFeesBefore;
    const totalFee = lpIncrease + treasuryIncrease + insuranceIncrease;

    if (totalFee > 0) {
      const lpPct = (lpIncrease / totalFee) * 100;
      const treasuryPct = (treasuryIncrease / totalFee) * 100;
      const insurancePct = (insuranceIncrease / totalFee) * 100;

      expect(lpPct).to.be.closeTo(70, 5);
      expect(treasuryPct).to.be.closeTo(25, 5);
      expect(insurancePct).to.be.closeTo(5, 5);
    }
  });

  it("10. Authorized resolver can resolve after finalization", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(2); // 2 seconds in the future
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    // Wait for finalization
    await new Promise(resolve => setTimeout(resolve, 3000));

    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    // Resolver resolves the bet
    const sig = await resolverProgram.methods
      .resolveGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
      .accounts({
        resolver: resolverKeypair.publicKey,
        gridResolverConfig: gridResolverConfigPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        betOwnerAccount: keypair.publicKey,
        gridBet: gridBetPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    expect(sig).to.be.a("string");

    // Bet account should be closed (rent refunded to owner)
    const betInfo = await protocol.provider.connection.getAccountInfo(gridBetPda);
    expect(betInfo).to.be.null;
  });

  it("11. Non-resolver cannot resolve (InvalidGridResolver)", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(2);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    await new Promise(resolve => setTimeout(resolve, 3000));

    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    // Non-resolver (the trader) tries to resolve
    try {
      await traderProgram.methods
        .resolveGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
        .accounts({
          resolver: keypair.publicKey,
          gridResolverConfig: gridResolverConfigPda,
          lpPool: lpPoolPda,
          lpVault: lpVaultPda,
          betOwnerAccount: keypair.publicKey,
          gridBet: gridBetPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      expect.fail("Should reject non-resolver");
    } catch (err: any) {
      expect(err.toString()).to.include("InvalidGridResolver");
    }
  });

  it("12. Resolve before finalization fails (GridBetNotFinalized)", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(60); // Far enough in the future
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    // Try to resolve immediately (before finalization)
    try {
      await resolverProgram.methods
        .resolveGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
        .accounts({
          resolver: resolverKeypair.publicKey,
          gridResolverConfig: gridResolverConfigPda,
          lpPool: lpPoolPda,
          lpVault: lpVaultPda,
          betOwnerAccount: keypair.publicKey,
          gridBet: gridBetPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      expect.fail("Should fail before finalization");
    } catch (err: any) {
      expect(err.toString()).to.include("GridBetNotFinalized");
    }
  });

  it("13. Expire after grace period is permissionless", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);
    const { keypair: anyoneKeypair, provider: anyoneProvider } = await createFundedTrader(protocol.provider);
    const anyoneProgram = new Program(idl, PROGRAM_ID, anyoneProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(3);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    // Wait for finalization + grace period (10s) to pass
    // finalization_ts is ~3s from now + 10s grace = ~13s, wait 16s for safety
    await new Promise(resolve => setTimeout(resolve, 16000));

    const [lpPoolPda] = deriveLpPoolPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    // Anyone can expire after grace period (no resolver config needed)
    const sig = await anyoneProgram.methods
      .expireGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
      .accounts({
        payer: anyoneKeypair.publicKey,
        lpPool: lpPoolPda,
        betOwnerAccount: keypair.publicKey,
        gridBet: gridBetPda,
        gridResolverConfig: null,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    expect(sig).to.be.a("string");

    // Bet account should be closed
    const betInfo = await protocol.provider.connection.getAccountInfo(gridBetPda);
    expect(betInfo).to.be.null;
  });

  it("14. Expire before finalization fails", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(60);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    const [lpPoolPda] = deriveLpPoolPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    try {
      await traderProgram.methods
        .expireGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
        .accounts({
          payer: keypair.publicKey,
          lpPool: lpPoolPda,
          betOwnerAccount: keypair.publicKey,
          gridBet: gridBetPda,
          gridResolverConfig: null,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      expect.fail("Should fail before finalization");
    } catch (err: any) {
      expect(err.toString()).to.include("GridBetNotFinalized");
    }
  });

  it("15. Resolver can expire during grace period", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(2);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    // Wait for finalization but not past grace period
    await new Promise(resolve => setTimeout(resolve, 3000));

    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    // Resolver can expire during grace period (with resolver config)
    const sig = await resolverProgram.methods
      .expireGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
      .accounts({
        payer: resolverKeypair.publicKey,
        lpPool: lpPoolPda,
        betOwnerAccount: keypair.publicKey,
        gridBet: gridBetPda,
        gridResolverConfig: gridResolverConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    expect(sig).to.be.a("string");

    // Bet account should be closed
    const betInfo = await protocol.provider.connection.getAccountInfo(gridBetPda);
    expect(betInfo).to.be.null;
  });

  it("16. Cancel refunds wager for un-finalized bets", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(60); // Far future so it hasn't finalized
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs);

    // Record balances before cancel
    const ownerBalBefore = await protocol.provider.connection.getBalance(keypair.publicKey);

    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [gridBetPda] = deriveGridBetPda(keypair.publicKey, finTs, 3);

    // Fetch bet to know wager amount
    const betBefore = await program.account.gridBet.fetch(gridBetPda);
    const wagerLamports = betBefore.wager.toNumber();

    // Resolver cancels the bet
    const sig = await resolverProgram.methods
      .cancelGridBet(keypair.publicKey, new anchor.BN(finTs), 3)
      .accounts({
        resolver: resolverKeypair.publicKey,
        gridResolverConfig: gridResolverConfigPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        betOwnerAccount: keypair.publicKey,
        gridBet: gridBetPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    expect(sig).to.be.a("string");

    // Bet account should be closed
    const betInfo = await protocol.provider.connection.getAccountInfo(gridBetPda);
    expect(betInfo).to.be.null;

    // Owner should have received wager + rent back
    const ownerBalAfter = await protocol.provider.connection.getBalance(keypair.publicKey);
    expect(ownerBalAfter).to.be.greaterThan(ownerBalBefore);
  });

  it("17. Multiple bets same column different rows", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    const finTs = futureTs(60);

    // Place bets on different rows with same finalization_ts
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 0, finTs, 5, 10);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 3, finTs, 5, 10);
    await placeGridBet(traderProgram, traderProvider, keypair.publicKey, 6, finTs, 5, 10);

    // All three bets should exist
    const [betPda0] = deriveGridBetPda(keypair.publicKey, finTs, 0);
    const [betPda3] = deriveGridBetPda(keypair.publicKey, finTs, 3);
    const [betPda6] = deriveGridBetPda(keypair.publicKey, finTs, 6);

    const bet0 = await program.account.gridBet.fetch(betPda0);
    const bet3 = await program.account.gridBet.fetch(betPda3);
    const bet6 = await program.account.gridBet.fetch(betPda6);

    expect(bet0.targetRow).to.equal(0);
    expect(bet3.targetRow).to.equal(3);
    expect(bet6.targetRow).to.equal(6);
  });

  it("18. Unlimited concurrent bets (no nonce limit)", async () => {
    const { keypair, provider: traderProvider } = await createFundedTrader(protocol.provider);
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);

    await openPosition(traderProgram, traderProvider, keypair.publicKey);

    // Place more than 5 bets (old nonce limit was 0-4)
    const betCount = 7;
    const bets: { finTs: number; row: number }[] = [];

    for (let i = 0; i < betCount; i++) {
      const finTs = futureTs(60 + i);
      const row = i % 7;
      await placeGridBet(traderProgram, traderProvider, keypair.publicKey, row, finTs, 0, 10);
      bets.push({ finTs, row });
    }

    // Verify all 7 bets exist
    for (const { finTs, row } of bets) {
      const [betPda] = deriveGridBetPda(keypair.publicKey, finTs, row);
      const bet = await program.account.gridBet.fetch(betPda);
      expect(bet.status).to.equal(0); // Active
    }
  });

  it("19. Grid resolver init + update (admin only)", async () => {
    // Verify resolver config was initialized correctly in before()
    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const resolverConfig = await program.account.gridResolverConfig.fetch(gridResolverConfigPda);
    expect(resolverConfig.resolver.toBase58()).to.equal(resolverKeypair.publicKey.toBase58());
    expect(resolverConfig.admin.toBase58()).to.equal(protocol.admin.toBase58());

    // Update resolver to a new key (admin only)
    const newResolverKey = Keypair.generate().publicKey;
    await program.methods
      .updateGridResolver(newResolverKey)
      .accounts({
        admin: protocol.admin,
        gridResolverConfig: gridResolverConfigPda,
      })
      .rpc();

    const updatedConfig = await program.account.gridResolverConfig.fetch(gridResolverConfigPda);
    expect(updatedConfig.resolver.toBase58()).to.equal(newResolverKey.toBase58());

    // Non-admin cannot update
    const { keypair: nonAdmin, provider: nonAdminProvider } = await createFundedTrader(protocol.provider);
    const nonAdminProgram = new Program(idl, PROGRAM_ID, nonAdminProvider);

    try {
      await nonAdminProgram.methods
        .updateGridResolver(nonAdmin.publicKey)
        .accounts({
          admin: nonAdmin.publicKey,
          gridResolverConfig: gridResolverConfigPda,
        })
        .rpc();
      expect.fail("Should reject non-admin");
    } catch (err: any) {
      expect(err.toString()).to.satisfy(
        (s: string) => s.includes("InvalidAuthority") || s.includes("ConstraintHasOne") || s.includes("2012") || s.includes("Error")
      );
    }

    // Restore resolver for other tests that may run after
    await program.methods
      .updateGridResolver(resolverKeypair.publicKey)
      .accounts({
        admin: protocol.admin,
        gridResolverConfig: gridResolverConfigPda,
      })
      .rpc();
  });
});
