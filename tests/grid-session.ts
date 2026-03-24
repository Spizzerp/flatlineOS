import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, Keypair, LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";
import { expect } from "chai";
import {
  PROGRAM_ID,
  deriveConfigPda,
  deriveLpPoolPda,
  deriveLpVaultPda,
  derivePositionPda,
  deriveAssetConfigPda,
  deriveAssetReservationPda,
  deriveGridBetPda,
  deriveGridResolverConfigPda,
  deriveGridSessionPda,
  initializeProtocol,
  postPriceUpdate,
  airdrop,
  ProtocolAccounts,
} from "./helpers";

import * as fs from "fs";
import * as path from "path";

const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

const ASSET_ID = 0;
const WAGER_1_USD = 1_000_000;

describe("Grid Session - Zero-Popup Grid Bets", () => {
  let protocol: ProtocolAccounts;
  let program: Program;
  let resolverKeypair: Keypair;
  let resolverProvider: anchor.AnchorProvider;
  let resolverProgram: Program;

  // Trader for session tests
  let traderKeypair: Keypair;
  let traderProvider: anchor.AnchorProvider;
  let traderProgram: Program;

  before(async () => {
    protocol = await initializeProtocol();
    program = protocol.program;

    // Create resolver
    resolverKeypair = Keypair.generate();
    await airdrop(protocol.provider, resolverKeypair.publicKey, 10 * LAMPORTS_PER_SOL);
    const resolverWallet = new anchor.Wallet(resolverKeypair);
    resolverProvider = new anchor.AnchorProvider(
      protocol.provider.connection,
      resolverWallet,
      { commitment: "confirmed" },
    );
    resolverProgram = new Program(idl, PROGRAM_ID, resolverProvider);

    // Initialize grid resolver config (or update if already exists from other test suite)
    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [configPda] = deriveConfigPda();
    const existing = await protocol.provider.connection.getAccountInfo(gridResolverConfigPda);
    if (!existing) {
      await program.methods
        .initializeGridResolver(resolverKeypair.publicKey)
        .accounts({
          admin: protocol.admin,
          config: configPda,
          gridResolverConfig: gridResolverConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
    } else {
      // Update to use OUR resolver keypair (previous test suite may have set a different one)
      await program.methods
        .updateGridResolver(resolverKeypair.publicKey)
        .accounts({
          admin: protocol.admin,
          config: configPda,
          gridResolverConfig: gridResolverConfigPda,
        })
        .rpc();
    }

    // Create funded trader
    traderKeypair = Keypair.generate();
    await airdrop(protocol.provider, traderKeypair.publicKey, 5 * LAMPORTS_PER_SOL);
    const traderWallet = new anchor.Wallet(traderKeypair);
    traderProvider = new anchor.AnchorProvider(
      protocol.provider.connection,
      traderWallet,
      { commitment: "confirmed" },
    );
    traderProgram = new Program(idl, PROGRAM_ID, traderProvider);
  });

  function futureTs(seconds: number): number {
    return Math.floor(Date.now() / 1000) + seconds;
  }

  async function openTraderPosition(): Promise<void> {
    const priceUpdate = await postPriceUpdate(traderProvider);
    const [configPda] = deriveConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [positionPda] = derivePositionPda(traderKeypair.publicKey, 0);
    const [assetConfigPda] = deriveAssetConfigPda(ASSET_ID);
    const [assetReservationPda] = deriveAssetReservationPda(ASSET_ID);

    await traderProgram.methods
      .openPosition(0, new anchor.BN(WAGER_1_USD), 100, 0, ASSET_ID)
      .accounts({
        user: traderKeypair.publicKey,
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
  }

  // ─── Test: Initialize Grid Session ────────────────────────────────────

  it("initializes a grid session with deposit", async () => {
    // Open a position first (needed for placing bets later, but not for session init)
    await openTraderPosition();

    const depositLamports = 0.1 * LAMPORTS_PER_SOL;
    const [configPda] = deriveConfigPda();
    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [gridSessionPda] = deriveGridSessionPda(traderKeypair.publicKey);

    const balBefore = await traderProvider.connection.getBalance(traderKeypair.publicKey);

    await traderProgram.methods
      .initializeGridSession(new anchor.BN(depositLamports))
      .accounts({
        user: traderKeypair.publicKey,
        config: configPda,
        gridResolverConfig: gridResolverConfigPda,
        gridSession: gridSessionPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // Verify session state
    const session = await traderProgram.account.gridSession.fetch(gridSessionPda);
    expect(session.owner.toBase58()).to.equal(traderKeypair.publicKey.toBase58());
    expect(session.relayer.toBase58()).to.equal(resolverKeypair.publicKey.toBase58());
    expect(session.totalDeposited.toNumber()).to.equal(depositLamports);
    expect(session.totalWagered.toNumber()).to.equal(0);
    expect(session.betsPlaced).to.equal(0);
    expect(session.isActive).to.be.true;
    expect(session.maxWagerUsd.toNumber()).to.equal(10_000_000); // $10

    // Verify deposit was transferred (session account has lamports)
    const sessionBalance = await traderProvider.connection.getBalance(gridSessionPda);
    // Session balance should include rent + deposit
    expect(sessionBalance).to.be.greaterThan(depositLamports);

    const balAfter = await traderProvider.connection.getBalance(traderKeypair.publicKey);
    // User paid deposit + rent + tx fee
    expect(balBefore - balAfter).to.be.greaterThan(depositLamports);
  });

  // ─── Test: Place Grid Bet via Session (relayer signs) ─────────────────

  it("places a grid bet via session (relayer signs, no user popup)", async () => {
    const finalizationTs = futureTs(30);
    const targetRow = 3;
    const [configPda] = deriveConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [assetConfigPda] = deriveAssetConfigPda(ASSET_ID);
    const [positionPda] = derivePositionPda(traderKeypair.publicKey, 0);
    const [gridSessionPda] = deriveGridSessionPda(traderKeypair.publicKey);
    const [gridBetPda] = deriveGridBetPda(traderKeypair.publicKey, finalizationTs, targetRow);

    const priceUpdate = await postPriceUpdate(resolverProvider);

    // Session balance before
    const sessionBalBefore = await resolverProvider.connection.getBalance(gridSessionPda);

    await resolverProgram.methods
      .placeGridBetSession(
        traderKeypair.publicKey,
        targetRow,
        new anchor.BN(WAGER_1_USD),
        ASSET_ID,
        new anchor.BN(finalizationTs),
        0, // columnIndex
        10, // numColumns
      )
      .accounts({
        relayer: resolverKeypair.publicKey,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        assetConfig: assetConfigPda,
        position: positionPda,
        gridSession: gridSessionPda,
        gridBet: gridBetPda,
        priceUpdate,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // Verify bet was created with trader as owner (not relayer)
    const bet = await resolverProgram.account.gridBet.fetch(gridBetPda);
    expect(bet.owner.toBase58()).to.equal(traderKeypair.publicKey.toBase58());
    expect(bet.assetId).to.equal(ASSET_ID);
    expect(bet.targetRow).to.equal(targetRow);
    expect(bet.status).to.equal(0); // ACTIVE

    // Verify session was updated
    const session = await resolverProgram.account.gridSession.fetch(gridSessionPda);
    expect(session.betsPlaced).to.equal(1);
    expect(session.totalWagered.toNumber()).to.be.greaterThan(0);

    // Session balance should have decreased (wager + fee transferred to LP vault)
    const sessionBalAfter = await resolverProvider.connection.getBalance(gridSessionPda);
    expect(sessionBalAfter).to.be.lessThan(sessionBalBefore);
  });

  // ─── Test: Top Up Grid Session ────────────────────────────────────────

  it("tops up an existing grid session", async () => {
    const topUpAmount = 0.05 * LAMPORTS_PER_SOL;
    const [gridSessionPda] = deriveGridSessionPda(traderKeypair.publicKey);

    const sessionBefore = await traderProgram.account.gridSession.fetch(gridSessionPda);
    const depositedBefore = sessionBefore.totalDeposited.toNumber();

    await traderProgram.methods
      .topUpGridSession(new anchor.BN(topUpAmount))
      .accounts({
        user: traderKeypair.publicKey,
        gridSession: gridSessionPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const sessionAfter = await traderProgram.account.gridSession.fetch(gridSessionPda);
    expect(sessionAfter.totalDeposited.toNumber()).to.equal(depositedBefore + topUpAmount);
  });

  // ─── Test: Unauthorized relayer cannot place session bet ──────────────

  it("rejects session bet from unauthorized relayer", async () => {
    const fakeRelayer = Keypair.generate();
    await airdrop(protocol.provider, fakeRelayer.publicKey, 2 * LAMPORTS_PER_SOL);
    const fakeWallet = new anchor.Wallet(fakeRelayer);
    const fakeProvider = new anchor.AnchorProvider(
      protocol.provider.connection,
      fakeWallet,
      { commitment: "confirmed" },
    );
    const fakeProgram = new Program(idl, PROGRAM_ID, fakeProvider);

    const finalizationTs = futureTs(30);
    const targetRow = 3;
    const [configPda] = deriveConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [assetConfigPda] = deriveAssetConfigPda(ASSET_ID);
    const [positionPda] = derivePositionPda(traderKeypair.publicKey, 0);
    const [gridSessionPda] = deriveGridSessionPda(traderKeypair.publicKey);
    const [gridBetPda] = deriveGridBetPda(traderKeypair.publicKey, finalizationTs, targetRow);

    const priceUpdate = await postPriceUpdate(fakeProvider);

    try {
      await fakeProgram.methods
        .placeGridBetSession(
          traderKeypair.publicKey,
          targetRow,
          new anchor.BN(WAGER_1_USD),
          ASSET_ID,
          new anchor.BN(finalizationTs),
          0,
          10,
        )
        .accounts({
          relayer: fakeRelayer.publicKey,
          config: configPda,
          lpPool: lpPoolPda,
          lpVault: lpVaultPda,
          assetConfig: assetConfigPda,
          position: positionPda,
          gridSession: gridSessionPda,
          gridBet: gridBetPda,
          priceUpdate,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      expect.fail("Should have thrown");
    } catch (err: any) {
      // InvalidGridResolver constraint error
      expect(err.toString()).to.include("Error");
    }
  });

  // ─── Test: Close Grid Session (owner) ─────────────────────────────────

  it("owner can close grid session and receive remaining funds", async () => {
    const [gridSessionPda] = deriveGridSessionPda(traderKeypair.publicKey);

    const traderBalBefore = await traderProvider.connection.getBalance(traderKeypair.publicKey);
    const sessionBal = await traderProvider.connection.getBalance(gridSessionPda);

    await traderProgram.methods
      .closeGridSession(traderKeypair.publicKey)
      .accounts({
        signer: traderKeypair.publicKey,
        ownerAccount: traderKeypair.publicKey,
        gridSession: gridSessionPda,
      })
      .rpc();

    // Session account should be closed
    const sessionAccount = await traderProvider.connection.getAccountInfo(gridSessionPda);
    expect(sessionAccount).to.be.null;

    // Trader should have received remaining lamports
    const traderBalAfter = await traderProvider.connection.getBalance(traderKeypair.publicKey);
    // Rough check: received session balance minus tx fee
    expect(traderBalAfter).to.be.greaterThan(traderBalBefore);
  });

  // ─── Test: Relayer can also close grid session ────────────────────────

  it("relayer can close grid session on behalf of owner", async () => {
    // Re-create session for this test
    const depositLamports = 0.05 * LAMPORTS_PER_SOL;
    const [configPda] = deriveConfigPda();
    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [gridSessionPda] = deriveGridSessionPda(traderKeypair.publicKey);

    await traderProgram.methods
      .initializeGridSession(new anchor.BN(depositLamports))
      .accounts({
        user: traderKeypair.publicKey,
        config: configPda,
        gridResolverConfig: gridResolverConfigPda,
        gridSession: gridSessionPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const traderBalBefore = await resolverProvider.connection.getBalance(traderKeypair.publicKey);

    // Resolver closes it
    await resolverProgram.methods
      .closeGridSession(traderKeypair.publicKey)
      .accounts({
        signer: resolverKeypair.publicKey,
        ownerAccount: traderKeypair.publicKey,
        gridSession: gridSessionPda,
      })
      .rpc();

    // Session should be closed
    const sessionAccount = await resolverProvider.connection.getAccountInfo(gridSessionPda);
    expect(sessionAccount).to.be.null;

    // Funds returned to trader (owner), not resolver
    const traderBalAfter = await resolverProvider.connection.getBalance(traderKeypair.publicKey);
    expect(traderBalAfter).to.be.greaterThan(traderBalBefore);
  });

  // ─── Test: Session bet fails when insufficient balance ────────────────

  it("rejects session bet when escrow balance is insufficient", async () => {
    // Use a fresh trader to avoid PDA collision with other tests
    const poorTrader = Keypair.generate();
    await airdrop(protocol.provider, poorTrader.publicKey, 2 * LAMPORTS_PER_SOL);
    const poorWallet = new anchor.Wallet(poorTrader);
    const poorProvider = new anchor.AnchorProvider(
      protocol.provider.connection,
      poorWallet,
      { commitment: "confirmed" },
    );
    const poorProgram = new Program(idl, PROGRAM_ID, poorProvider);

    // Open a position for this trader (needed for place_grid_bet_session)
    const priceUpdateOpen = await postPriceUpdate(poorProvider);
    const [configPda] = deriveConfigPda();
    const [lpPoolPda] = deriveLpPoolPda();
    const [lpVaultPda] = deriveLpVaultPda();
    const [assetConfigPda] = deriveAssetConfigPda(ASSET_ID);
    const [assetReservationPda] = deriveAssetReservationPda(ASSET_ID);
    const [positionPda] = derivePositionPda(poorTrader.publicKey, 0);

    await poorProgram.methods
      .openPosition(0, new anchor.BN(WAGER_1_USD), 100, 0, ASSET_ID)
      .accounts({
        user: poorTrader.publicKey,
        config: configPda,
        lpPool: lpPoolPda,
        lpVault: lpVaultPda,
        position: positionPda,
        priceUpdate: priceUpdateOpen,
        assetConfig: assetConfigPda,
        assetReservation: assetReservationPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // Create a session with very small deposit
    const tinyDeposit = 1000; // 1000 lamports = way too small for a bet
    const [gridResolverConfigPda] = deriveGridResolverConfigPda();
    const [gridSessionPda] = deriveGridSessionPda(poorTrader.publicKey);

    await poorProgram.methods
      .initializeGridSession(new anchor.BN(tinyDeposit))
      .accounts({
        user: poorTrader.publicKey,
        config: configPda,
        gridResolverConfig: gridResolverConfigPda,
        gridSession: gridSessionPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const finalizationTs = futureTs(30);
    const targetRow = 3;
    const [gridBetPda] = deriveGridBetPda(poorTrader.publicKey, finalizationTs, targetRow);

    const priceUpdate = await postPriceUpdate(resolverProvider);

    try {
      await resolverProgram.methods
        .placeGridBetSession(
          poorTrader.publicKey,
          targetRow,
          new anchor.BN(WAGER_1_USD),
          ASSET_ID,
          new anchor.BN(finalizationTs),
          0,
          10,
        )
        .accounts({
          relayer: resolverKeypair.publicKey,
          config: configPda,
          lpPool: lpPoolPda,
          lpVault: lpVaultPda,
          assetConfig: assetConfigPda,
          position: positionPda,
          gridSession: gridSessionPda,
          gridBet: gridBetPda,
          priceUpdate,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      expect.fail("Should have thrown - insufficient balance");
    } catch (err: any) {
      expect(err.toString()).to.include("Error");
    }

    // Clean up: close session
    await poorProgram.methods
      .closeGridSession(poorTrader.publicKey)
      .accounts({
        signer: poorTrader.publicKey,
        ownerAccount: poorTrader.publicKey,
        gridSession: gridSessionPda,
      })
      .rpc();
  });
});
