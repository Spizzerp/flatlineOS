'use client'

import { useStreak } from '@/hooks/useStreak'

function getStreakTier(streak: number): { label: string; color: string } | null {
  if (streak >= 20) return { label: 'Legend', color: 'text-purple-400' }
  if (streak >= 10) return { label: 'Unstoppable', color: 'text-yellow-400' }
  if (streak >= 5) return { label: 'On Fire', color: 'text-orange-400' }
  if (streak >= 3) return { label: 'Hot Streak', color: 'text-red-400' }
  return null
}

export function StreakBadge() {
  const { streak } = useStreak()

  if (!streak || streak.currentStreak < 3) return null

  const tier = getStreakTier(streak.currentStreak)
  if (!tier) return null

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold ${tier.color}`}>
      <span>W{streak.currentStreak}</span>
      <span className="opacity-70">{tier.label}</span>
    </span>
  )
}
