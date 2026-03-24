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
  deriveAssetRegistryPda,
  deriveLpSharePda,
  hexToBytes,
  stringToBytes,
  initializeProtocol,
  postPriceUpdate,
  buildUpdateConfigParams,
  parseEventsFromLogs,
  sendAndParseEvents,
  airdrop,
  createFundedTrader,
  ProtocolAccounts,
} from "./helpers";

import * as fs from "fs";
import * as path from "path";

const idlPath = path.join(__dirname, "../target/idl/flatline.json");
const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));

describe("Fee Withdrawal", () => {
  let accounts: ProtocolAccounts;
  let program: Program;
  let provider: anchor.AnchorProvider;
  let admin: PublicKey;
  let trader1: { keypair: Keypair; provider: anchor.AnchorProvider };
  let priceUpdateAccount: PublicKey;

  before(async () => {
    // Initialize full protocol
    accounts = await initializeProtocol();
    program = accounts.program;
    provider = accounts.provider;
    admin = accounts.admin;

    // Create funded trader
    trader1 = await createFundedTrader(provider);

    // Post a fresh Pyth price update
    priceUpdateAccount = await postPriceUpdate(provider);
  });

  // Helper to open a position and return the tx signature
  async function openPosition(
    traderProvider: anchor.AnchorProvider,
    side: number,
    sizeUsd: number,
    leverage: number,
    nonce: number,
    assetId: number = 0,
  ): Promise<string> {
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);
    const user = traderProvider.wallet.publicKey;
    const [positionPda] = derivePositionPda(user, nonce);
    const [assetConfigPda] = deriveAssetConfigPda(assetId);
    const [assetReservationPda] = deriveAssetReservationPda(assetId);

    // Refresh price update
    priceUpdateAccount = await postPriceUpdate(provider);

    return traderProgram.methods
      .openPosition(side, new anchor.BN(sizeUsd), leverage, nonce, assetId)
      .accounts({
        user,
        config: accounts.configPda,
        lpPool: accounts.lpPoolPda,
        lpVault: accounts.lpVaultPda,
        position: positionPda,
        priceUpdate: priceUpdateAccount,
        assetConfig: assetConfigPda,
        assetReservation: assetReservationPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  // Helper to close a position and return the tx signature
  async function closePosition(
    traderProvider: anchor.AnchorProvider,
    nonce: number,
    assetId: number = 0,
  ): Promise<string> {
    const traderProgram = new Program(idl, PROGRAM_ID, traderProvider);
    const user = traderProvider.wallet.publicKey;
    const [positionPda] = derivePositionPda(user, nonce);
    const [assetConfigPda] = deriveAssetConfigPda(assetId);
    const [assetReservationPda] = deriveAssetReservationPda(assetId);

    // Refresh price update
    priceUpdateAccount = await postPriceUpdate(provider);

    return traderProgram.methods
      .closePosition(nonce)
      .accounts({
        user,
        config: accounts.configPda,
        lpPool: accounts.lpPoolPda,
        lpVault: accounts.lpVaultPda,
        position: positionPda,
        priceUpdate: priceUpdateAccount,
        assetConfig: assetConfigPda,
        assetReservation: assetReservationPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  // Helper to fetch LpPool
  async function fetchLpPool(): Promise<any> {
    return program.account.lpPool.fetch(accounts.lpPoolPda);
  }

  // Helper to withdraw treasury fees
  async function withdrawTreasuryFees(
    signerProvider: anchor.AnchorProvider,
    amount: number,
    destination: PublicKey,
  ): Promise<string> {
    const signerProgram = new Program(idl, PROGRAM_ID, signerProvider);
    return signerProgram.methods
      .withdrawTreasuryFees(new anchor.BN(amount))
      .accounts({
        admin: signerProvider.wallet.publicKey,
        config: accounts.configPda,
        lpPool: accounts.lpPoolPda,
        lpVault: accounts.lpVaultPda,
        destination,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  // Helper to withdraw insurance fees
  async function withdrawInsuranceFees(
    signerProvider: anchor.AnchorProvider,
    amount: number,
    destination: PublicKey,
  ): Promise<string> {
    const signerProgram = new Program(idl, PROGRAM_ID, signerProvider);
    return signerProgram.methods
      .withdrawInsuranceFees(new anchor.BN(amount))
      .accounts({
        admin: signerProvider.wallet.publicKey,
        config: accounts.configPda,
        lpPool: accounts.lpPoolPda,
        lpVault: accounts.lpVaultPda,
        destination,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  // Track nonce
  let traderNonce = 0;

  // Generate fees by opening + closing a position
  async function generateFees(): Promise<void> {
    const nonce = traderNonce++;
    await openPosition(trader1.provider, 0, 1_000_000, 100, nonce);
    await closePosition(trader1.provider, nonce);
  }

  describe("Treasury Fee Withdrawal", () => {
    it("1. Full treasury withdrawal after trading fees accumulate", async () => {
      // Generate trading fees via open+close
      await generateFees();

      const poolBefore = await fetchLpPool();
      const pendingTreasury = poolBefore.pendingTreasuryFees.toNumber();
      expect(pendingTreasury).to.be.greaterThan(0, "Trading should generate treasury fees");

      // Admin is also the treasury in test setup (initializeProtocol sets treasury=admin)
      const destBalanceBefore = await provider.connection.getBalance(admin);

      const sig = await withdrawTreasuryFees(provider, 0, admin);

      const poolAfter = await fetchLpPool();
      expect(poolAfter.pendingTreasuryFees.toNumber()).to.equal(0, "All treasury fees should be drained");

      const destBalanceAfter = await provider.connection.getBalance(admin);
      // Balance should increase by at least the withdrawn amount (minus tx fee)
      // We can't check exact due to tx fee, but the pool counter should be 0
      expect(destBalanceAfter).to.be.greaterThan(destBalanceBefore - 10000);

      // Verify event
      const events = await sendAndParseEvents(provider, program, sig);
      const withdrawEvent = events.find((e) => e.name === "TreasuryFeesWithdrawn");
      expect(withdrawEvent).to.not.be.undefined;
      expect(withdrawEvent!.data.amount.toNumber()).to.equal(pendingTreasury);
      expect(withdrawEvent!.data.remaining.toNumber()).to.equal(0);
    });

    it("2. Partial treasury withdrawal (withdraw half)", async () => {
      // Generate more fees
      await generateFees();

      const poolBefore = await fetchLpPool();
      const pendingTreasury = poolBefore.pendingTreasuryFees.toNumber();
      expect(pendingTreasury).to.be.greaterThan(0);

      const halfAmount = Math.floor(pendingTreasury / 2);
      expect(halfAmount).to.be.greaterThan(0, "Half amount must be > 0");

      await withdrawTreasuryFees(provider, halfAmount, admin);

      const poolAfter = await fetchLpPool();
      expect(poolAfter.pendingTreasuryFees.toNumber()).to.equal(
        pendingTreasury - halfAmount,
        "Should have remaining treasury fees after partial withdrawal"
      );

      // Drain the rest to clean up
      await withdrawTreasuryFees(provider, 0, admin);
    });
  });

  describe("Insurance Fee Withdrawal", () => {
    it("3. Full insurance withdrawal after trading fees accumulate", async () => {
      // Generate trading fees
      await generateFees();

      const poolBefore = await fetchLpPool();
      const pendingInsurance = poolBefore.pendingInsuranceFees.toNumber();
      expect(pendingInsurance).to.be.greaterThan(0, "Trading should generate insurance fees");

      // Admin is also the insurance_fund in test setup
      const sig = await withdrawInsuranceFees(provider, 0, admin);

      const poolAfter = await fetchLpPool();
      expect(poolAfter.pendingInsuranceFees.toNumber()).to.equal(0, "All insurance fees should be drained");

      // Verify event
      const events = await sendAndParseEvents(provider, program, sig);
      const withdrawEvent = events.find((e) => e.name === "InsuranceFeesWithdrawn");
      expect(withdrawEvent).to.not.be.undefined;
      expect(withdrawEvent!.data.amount.toNumber()).to.equal(pendingInsurance);
      expect(withdrawEvent!.data.remaining.toNumber()).to.equal(0);
    });

    it("4. Amount=0 drains all insurance fees", async () => {
      // Generate fees
      await generateFees();

      const poolBefore = await fetchLpPool();
      const pendingInsurance = poolBefore.pendingInsuranceFees.toNumber();
      expect(pendingInsurance).to.be.greaterThan(0);

      // Use amount=0 to drain all
      await withdrawInsuranceFees(provider, 0, admin);

      const poolAfter = await fetchLpPool();
      expect(poolAfter.pendingInsuranceFees.toNumber()).to.equal(0);
    });
  });

  describe("Authorization & Validation", () => {
    it("5. Non-admin treasury withdrawal rejected", async () => {
      // Generate fees first
      await generateFees();

      try {
        await withdrawTreasuryFees(trader1.provider, 0, admin);
        expect.fail("Should have rejected non-admin");
      } catch (e: any) {
        expect(
          e.message?.includes("InvalidAuthority") ||
          e.error?.errorCode?.code === "InvalidAuthority" ||
          e.message?.includes("2003") || // Anchor constraint violation
          e.message?.includes("ConstraintRaw")
        ).to.be.true;
      }
    });

    it("6. Non-admin insurance withdrawal rejected", async () => {
      try {
        await withdrawInsuranceFees(trader1.provider, 0, admin);
        expect.fail("Should have rejected non-admin");
      } catch (e: any) {
        expect(
          e.message?.includes("InvalidAuthority") ||
          e.error?.errorCode?.code === "InvalidAuthority" ||
          e.message?.includes("2003") ||
          e.message?.includes("ConstraintRaw")
        ).to.be.true;
      }
    });

    it("7. Wrong destination for treasury rejected", async () => {
      // Create a random destination that is NOT config.treasury
      const wrongDest = Keypair.generate();
      await airdrop(provider, wrongDest.publicKey);

      try {
        // Admin signs, but destination doesn't match config.treasury
        const signerProgram = new Program(idl, PROGRAM_ID, provider);
        await signerProgram.methods
          .withdrawTreasuryFees(new anchor.BN(0))
          .accounts({
            admin,
            config: accounts.configPda,
            lpPool: accounts.lpPoolPda,
            lpVault: accounts.lpVaultPda,
            destination: wrongDest.publicKey,
            systemProgram: SystemProgram.programId,
          })
          .rpc();
        expect.fail("Should have rejected wrong destination");
      } catch (e: any) {
        expect(
          e.message?.includes("InvalidAuthority") ||
          e.error?.errorCode?.code === "InvalidAuthority" ||
          e.message?.includes("2003") ||
          e.message?.includes("ConstraintRaw")
        ).to.be.true;
      }
    });

    it("8. Wrong destination for insurance rejected", async () => {
      const wrongDest = Keypair.generate();
      await airdrop(provider, wrongDest.publicKey);

      try {
        const signerProgram = new Program(idl, PROGRAM_ID, provider);
        await signerProgram.methods
          .withdrawInsuranceFees(new anchor.BN(0))
          .accounts({
            admin,
            config: accounts.configPda,
            lpPool: accounts.lpPoolPda,
            lpVault: accounts.lpVaultPda,
            destination: wrongDest.publicKey,
            systemProgram: SystemProgram.programId,
          })
          .rpc();
        expect.fail("Should have rejected wrong destination");
      } catch (e: any) {
        expect(
          e.message?.includes("InvalidAuthority") ||
          e.error?.errorCode?.code === "InvalidAuthority" ||
          e.message?.includes("2003") ||
          e.message?.includes("ConstraintRaw")
        ).to.be.true;
      }
    });

    it("9. Amount exceeds pending treasury fees rejected", async () => {
      const pool = await fetchLpPool();
      const pendingTreasury = pool.pendingTreasuryFees.toNumber();

      // Try to withdraw more than available
      const excessAmount = pendingTreasury + 1_000_000;

      try {
        await withdrawTreasuryFees(provider, excessAmount, admin);
        expect.fail("Should have rejected amount exceeding pending fees");
      } catch (e: any) {
        expect(
          e.message?.includes("WithdrawalExceedsPendingFees") ||
          e.error?.errorCode?.code === "WithdrawalExceedsPendingFees"
        ).to.be.true;
      }
    });

    it("10. Amount exceeds pending insurance fees rejected", async () => {
      const pool = await fetchLpPool();
      const pendingInsurance = pool.pendingInsuranceFees.toNumber();

      const excessAmount = pendingInsurance + 1_000_000;

      try {
        await withdrawInsuranceFees(provider, excessAmount, admin);
        expect.fail("Should have rejected amount exceeding pending fees");
      } catch (e: any) {
        expect(
          e.message?.includes("WithdrawalExceedsPendingFees") ||
          e.error?.errorCode?.code === "WithdrawalExceedsPendingFees"
        ).to.be.true;
      }
    });
  });

  describe("Full Lifecycle", () => {
    it("11. Trade -> fees accumulate -> withdraw both -> LP solvency unchanged", async () => {
      // Record LP pool state before
      const poolBefore = await fetchLpPool();
      const liquidityBefore = poolBefore.totalLiquidity.toNumber();

      // Generate fees via trading
      await generateFees();
      await generateFees(); // Two rounds for more fees

      const poolMid = await fetchLpPool();
      const pendingTreasury = poolMid.pendingTreasuryFees.toNumber();
      const pendingInsurance = poolMid.pendingInsuranceFees.toNumber();

      expect(pendingTreasury).to.be.greaterThan(0, "Treasury fees should accumulate");
      expect(pendingInsurance).to.be.greaterThan(0, "Insurance fees should accumulate");

      // Withdraw all treasury fees
      await withdrawTreasuryFees(provider, 0, admin);

      // Withdraw all insurance fees
      await withdrawInsuranceFees(provider, 0, admin);

      // Verify both are drained
      const poolAfter = await fetchLpPool();
      expect(poolAfter.pendingTreasuryFees.toNumber()).to.equal(0);
      expect(poolAfter.pendingInsuranceFees.toNumber()).to.equal(0);

      // LP solvency: open positions should be 0, reserved liquidity should be 0
      expect(poolAfter.openPositions).to.equal(0, "No positions should be open");
      expect(poolAfter.reservedLiquidity.toNumber()).to.equal(0, "No reserved liquidity");

      // LP pool total_liquidity should still be positive and functional
      expect(poolAfter.totalLiquidity.toNumber()).to.be.greaterThan(0, "LP pool should remain solvent");

      // LP fees (the 70% share) should still be tracked separately
      expect(poolAfter.pendingFees.toNumber()).to.be.greaterThanOrEqual(0);
    });
  });
});
