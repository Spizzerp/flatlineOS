'use client'

interface LiveIndicatorProps {
  isConnected: boolean
}

export function LiveIndicator({ isConnected }: LiveIndicatorProps) {
  return (
    <span className="flex items-center gap-2 text-sm font-medium text-text-secondary">
      <span
        className={`w-2 h-2 rounded-full ${
          isConnected ? 'bg-positive animate-pulse-slow' : 'bg-negative'
        }`}
      />
      {isConnected ? 'LIVE' : 'OFFLINE'}
    </span>
  )
}
