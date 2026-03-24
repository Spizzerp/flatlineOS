-- CreateEnum
CREATE TYPE "PositionSide" AS ENUM ('LONG', 'SHORT');

-- CreateEnum
CREATE TYPE "PositionStatus" AS ENUM ('OPEN', 'CLOSED', 'LIQUIDATED');

-- CreateEnum
CREATE TYPE "LeaderboardPeriod" AS ENUM ('DAILY', 'WEEKLY', 'ALL_TIME');

-- CreateEnum
CREATE TYPE "TournamentType" AS ENUM ('HOURLY', 'DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "TournamentStatus" AS ENUM ('UPCOMING', 'ACTIVE', 'FINALIZING', 'COMPLETED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_stats" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "total_trades" INTEGER NOT NULL DEFAULT 0,
    "win_count" INTEGER NOT NULL DEFAULT 0,
    "loss_count" INTEGER NOT NULL DEFAULT 0,
    "liquidation_count" INTEGER NOT NULL DEFAULT 0,
    "total_pnl" BIGINT NOT NULL DEFAULT 0,
    "best_pnl" BIGINT NOT NULL DEFAULT 0,
    "worst_pnl" BIGINT NOT NULL DEFAULT 0,
    "total_volume_usd" BIGINT NOT NULL DEFAULT 0,
    "first_trade_at" TIMESTAMP(3),
    "last_trade_at" TIMESTAMP(3),
    "current_streak" INTEGER NOT NULL DEFAULT 0,
    "best_streak" INTEGER NOT NULL DEFAULT 0,
    "streak_started_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "positions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "close_signature" TEXT,
    "nonce" INTEGER NOT NULL,
    "side" "PositionSide" NOT NULL,
    "size_usd" BIGINT NOT NULL,
    "leverage" INTEGER NOT NULL,
    "collateral" BIGINT NOT NULL,
    "entry_price" BIGINT NOT NULL,
    "exit_price" BIGINT,
    "liquidation_price" BIGINT NOT NULL,
    "price_expo" INTEGER NOT NULL,
    "pnl" BIGINT,
    "pnl_percent" INTEGER,
    "status" "PositionStatus" NOT NULL DEFAULT 'OPEN',
    "closed_at" TIMESTAMP(3),
    "opened_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "liquidation_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "liquidator_id" TEXT,
    "signature" TEXT NOT NULL,
    "nonce" INTEGER NOT NULL,
    "side" "PositionSide" NOT NULL,
    "size_usd" BIGINT NOT NULL,
    "leverage" INTEGER NOT NULL,
    "entry_price" BIGINT NOT NULL,
    "liquidation_price" BIGINT NOT NULL,
    "collateral_seized" BIGINT NOT NULL,
    "liquidator_reward" BIGINT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "liquidation_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lp_shares" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "shares" BIGINT NOT NULL DEFAULT 0,
    "cumulative_deposits" BIGINT NOT NULL DEFAULT 0,
    "cumulative_withdrawals" BIGINT NOT NULL DEFAULT 0,
    "last_deposit_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lp_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lp_pool_snapshots" (
    "id" TEXT NOT NULL,
    "total_liquidity" BIGINT NOT NULL,
    "total_shares" BIGINT NOT NULL,
    "unrealized_pnl" BIGINT NOT NULL,
    "pending_fees" BIGINT NOT NULL,
    "open_positions" INTEGER NOT NULL,
    "share_price" BIGINT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lp_pool_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leaderboard_cache" (
    "id" TEXT NOT NULL,
    "period" "LeaderboardPeriod" NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "pnl" BIGINT NOT NULL,
    "win_count" INTEGER NOT NULL,
    "loss_count" INTEGER NOT NULL,
    "trade_count" INTEGER NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leaderboard_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_state" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sync_state_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournaments" (
    "id" TEXT NOT NULL,
    "type" "TournamentType" NOT NULL,
    "status" "TournamentStatus" NOT NULL DEFAULT 'UPCOMING',
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "prize_pool" BIGINT NOT NULL DEFAULT 0,
    "prize_split_pct" TEXT NOT NULL DEFAULT '50,30,20',
    "participant_count" INTEGER NOT NULL DEFAULT 0,
    "total_trades" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournament_entries" (
    "id" TEXT NOT NULL,
    "tournament_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "pnl" BIGINT NOT NULL DEFAULT 0,
    "trade_count" INTEGER NOT NULL DEFAULT 0,
    "rank" INTEGER,
    "prize_won" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tournament_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_wallet_address_key" ON "users"("wallet_address");

-- CreateIndex
CREATE UNIQUE INDEX "user_stats_user_id_key" ON "user_stats"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "positions_signature_key" ON "positions"("signature");

-- CreateIndex
CREATE INDEX "positions_user_id_idx" ON "positions"("user_id");

-- CreateIndex
CREATE INDEX "positions_status_idx" ON "positions"("status");

-- CreateIndex
CREATE INDEX "positions_opened_at_idx" ON "positions"("opened_at");

-- CreateIndex
CREATE INDEX "positions_closed_at_idx" ON "positions"("closed_at");

-- CreateIndex
CREATE INDEX "positions_close_signature_idx" ON "positions"("close_signature");

-- CreateIndex
CREATE UNIQUE INDEX "liquidation_events_signature_key" ON "liquidation_events"("signature");

-- CreateIndex
CREATE INDEX "liquidation_events_user_id_idx" ON "liquidation_events"("user_id");

-- CreateIndex
CREATE INDEX "liquidation_events_liquidator_id_idx" ON "liquidation_events"("liquidator_id");

-- CreateIndex
CREATE INDEX "liquidation_events_timestamp_idx" ON "liquidation_events"("timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "lp_shares_user_id_key" ON "lp_shares"("user_id");

-- CreateIndex
CREATE INDEX "lp_pool_snapshots_timestamp_idx" ON "lp_pool_snapshots"("timestamp");

-- CreateIndex
CREATE INDEX "leaderboard_cache_period_rank_idx" ON "leaderboard_cache"("period", "rank");

-- CreateIndex
CREATE INDEX "leaderboard_cache_expires_at_idx" ON "leaderboard_cache"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "leaderboard_cache_period_wallet_address_key" ON "leaderboard_cache"("period", "wallet_address");

-- CreateIndex
CREATE UNIQUE INDEX "sync_state_key_key" ON "sync_state"("key");

-- CreateIndex
CREATE INDEX "tournaments_type_status_idx" ON "tournaments"("type", "status");

-- CreateIndex
CREATE INDEX "tournaments_start_time_idx" ON "tournaments"("start_time");

-- CreateIndex
CREATE INDEX "tournaments_end_time_idx" ON "tournaments"("end_time");

-- CreateIndex
CREATE INDEX "tournament_entries_tournament_id_pnl_idx" ON "tournament_entries"("tournament_id", "pnl");

-- CreateIndex
CREATE UNIQUE INDEX "tournament_entries_tournament_id_user_id_key" ON "tournament_entries"("tournament_id", "user_id");

-- AddForeignKey
ALTER TABLE "user_stats" ADD CONSTRAINT "user_stats_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidation_events" ADD CONSTRAINT "liquidation_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidation_events" ADD CONSTRAINT "liquidation_events_liquidator_id_fkey" FOREIGN KEY ("liquidator_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lp_shares" ADD CONSTRAINT "lp_shares_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_entries" ADD CONSTRAINT "tournament_entries_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

