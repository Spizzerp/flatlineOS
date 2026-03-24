const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

/**
 * Record a transaction signature with the backend for leaderboard tracking.
 * Fire-and-forget: errors are silently caught (sync worker catches missed events).
 */
export async function recordTransaction(signature: string): Promise<void> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/positions/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signature }),
    })
    if (res.status === 202) {
      // Not confirmed yet, retry once after 3s
      setTimeout(() => {
        fetch(`${BACKEND_URL}/api/positions/record`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signature }),
        }).catch(() => {})
      }, 3000)
    }
  } catch {
    // Fire-and-forget: sync worker catches missed events
  }
}
