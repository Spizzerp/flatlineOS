'use client'

import { useState } from 'react'
import { useAudioStore } from '@/hooks/usePositionAudio'

export function AudioControl() {
  const { isPlaying, volume, isMuted, setVolume, toggleMute } = useAudioStore()
  const [showSlider, setShowSlider] = useState(false)

  if (!isPlaying) return null

  return (
    <div className="fixed bottom-4 left-4 z-40 flex items-center gap-3">
      {/* Audio icon */}
      <button
        onClick={() => setShowSlider(!showSlider)}
        onDoubleClick={toggleMute}
        className="text-white transition-all hover:drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]"
        title="Click to adjust volume, double-click to mute"
      >
        {isMuted ? (
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        )}
      </button>

      {/* Volume slider */}
      {showSlider && (
        <div className="flex items-center gap-2 animate-popup">
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={isMuted ? 0 : volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className="w-20 h-1 bg-text-muted rounded-lg appearance-none cursor-pointer
              [&::-webkit-slider-thumb]:appearance-none
              [&::-webkit-slider-thumb]:w-3
              [&::-webkit-slider-thumb]:h-3
              [&::-webkit-slider-thumb]:rounded-full
              [&::-webkit-slider-thumb]:bg-white
              [&::-webkit-slider-thumb]:cursor-pointer
            "
          />
        </div>
      )}
    </div>
  )
}
