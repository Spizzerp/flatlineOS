import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { Connection, PublicKey } from '@solana/web3.js'
import { config } from '../config.js'
import { insuranceCache } from '../services/insurance-cache.js'
import { deriveInsuranceSharePDA } from '../lib/constants.js'

const LAMPORTS_PER_SOL = 1_000_000_000

// InsuranceShare account data layout (after 8-byte discriminator):
// owner: Pubkey (32)
// shares: u64 (8)
// last_deposit: i64 (8)
// cumulative_deposits: u64 (8)
// cumulative_withdrawals: u64 (8)
// bump: u8 (1)
// _reserved: [u8; 32] (32)

const DISCRIMINATOR_SIZE = 8
const WITHDRAWAL_COOLDOWN_SECS = 86400

function parseInsuranceShare(data: Buffer) {
  let offset = DISCRIMINATOR_SIZE

  const owner = new PublicKey(data.subarray(offset, offset + 32)); offset += 32
  const shares = data.readBigUInt64LE(offset); offset += 8
  const lastDeposit = data.readBigInt64LE(offset); offset += 8
  const cumulativeDeposits = data.readBigUInt64LE(offset); offset += 8
  const cumulativeWithdrawals = data.readBigUInt64LE(offset); offset += 8
  const bump = data.readUInt8(offset)

  return {
    owner: owner.toBase58(),
    shares,
    lastDeposit,
    cumulativeDeposits,
    cumulativeWithdrawals,
    bump,
  }
}

export async function insuranceRoutes(fastify: FastifyInstance) {
  const connection = new Connection(config.rpcEndpoint, 'confirmed')

  // GET /api/insurance/stats
  fastify.get('/stats', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const stats = insuranceCache.getStats()

    if (!stats) {
      return {
        totalDeposits: '0',
        totalDepositsSol: 0,
        totalShares: '0',
        sharePrice: 1.0,
        feeRatio: 0,
        cumulativeFeesReceived: '0',
        cumulativeFeesReceivedSol: 0,
      }
    }

    return {
      totalDeposits: stats.totalDeposits.toString(),
      totalDepositsSol: Number(stats.totalDeposits) / LAMPORTS_PER_SOL,
      totalShares: stats.totalShares.toString(),
      sharePrice: stats.sharePrice,
      feeRatio: stats.feeRatio,
      cumulativeFeesReceived: stats.cumulativeFeesReceived.toString(),
      cumulativeFeesReceivedSol: Number(stats.cumulativeFeesReceived) / LAMPORTS_PER_SOL,
    }
  })

  // GET /api/insurance/user/:address
  fastify.get('/user/:address', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { address: string }

    let userPubkey: PublicKey
    try {
      userPubkey = new PublicKey(params.address)
    } catch {
      return reply.status(400).send({ error: 'Invalid wallet address' })
    }

    const [insuranceSharePDA] = deriveInsuranceSharePDA(userPubkey)
    const accountInfo = await connection.getAccountInfo(insuranceSharePDA)

    if (!accountInfo) {
      return {
        shares: '0',
        shareValue: 0,
        shareValueSol: 0,
        cooldownRemaining: 0,
        cumulativeDeposits: '0',
        cumulativeDepositsSol: 0,
        cumulativeWithdrawals: '0',
        cumulativeWithdrawalsSol: 0,
        hasAccount: false,
      }
    }

    const share = parseInsuranceShare(accountInfo.data)
    const stats = insuranceCache.getStats()
    const sharePrice = stats?.sharePrice ?? 1.0

    // share_value = shares * share_price (in lamports)
    const shareValue = Number(share.shares) * sharePrice

    // cooldown_remaining = max(0, (last_deposit + 86400) - now)
    const now = Math.floor(Date.now() / 1000)
    const cooldownEnd = Number(share.lastDeposit) + WITHDRAWAL_COOLDOWN_SECS
    const cooldownRemaining = Math.max(0, cooldownEnd - now)

    return {
      shares: share.shares.toString(),
      shareValue: shareValue.toString(),
      shareValueSol: shareValue / LAMPORTS_PER_SOL,
      cooldownRemaining,
      cumulativeDeposits: share.cumulativeDeposits.toString(),
      cumulativeDepositsSol: Number(share.cumulativeDeposits) / LAMPORTS_PER_SOL,
      cumulativeWithdrawals: share.cumulativeWithdrawals.toString(),
      cumulativeWithdrawalsSol: Number(share.cumulativeWithdrawals) / LAMPORTS_PER_SOL,
      hasAccount: true,
    }
  })
}
