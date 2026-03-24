'use client'

import { useEffect, useRef, useCallback } from 'react'
import { Howl } from 'howler'
import { create } from 'zustand'

const SONGS = [
  '/audio/song1.mp3',
  '/audio/song2.mp3',
  '/audio/song3.mp3',
  '/audio/song4.mp3',
  '/audio/song5.mp3',
]

// Audio state store
interface AudioState {
  isPlaying: boolean
  volume: number
  isMuted: boolean
  setIsPlaying: (playing: boolean) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
}

export const useAudioStore = create<AudioState>((set) => ({
  isPlaying: false,
  volume: 0.5,
  isMuted: false,
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setVolume: (volume) => set({ volume, isMuted: false }),
  toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),
}))

// Global ref for howl instance so volume can be controlled externally
let globalHowl: Howl | null = null

export function setGlobalVolume(volume: number) {
  if (globalHowl) {
    globalHowl.volume(volume)
  }
}

export function usePositionAudio(position: { side: string } | null) {
  const howlRef = useRef<Howl | null>(null)
  const currentIndexRef = useRef(0)
  const { setIsPlaying, volume, isMuted } = useAudioStore()

  // Update volume when it changes
  useEffect(() => {
    if (howlRef.current) {
      howlRef.current.volume(isMuted ? 0 : volume)
    }
  }, [volume, isMuted])

  const playNextSong = useCallback(() => {
    // Clean up previous sound
    if (howlRef.current) {
      howlRef.current.unload()
    }

    const currentVolume = useAudioStore.getState()

    // Create new Howl for current song
    howlRef.current = new Howl({
      src: [SONGS[currentIndexRef.current]],
      volume: currentVolume.isMuted ? 0 : currentVolume.volume,
      onend: () => {
        // Move to next song (cycle back to start)
        currentIndexRef.current = (currentIndexRef.current + 1) % SONGS.length
        playNextSong()
      },
    })

    globalHowl = howlRef.current
    howlRef.current.play()
    setIsPlaying(true)
  }, [setIsPlaying])

  useEffect(() => {
    if (position) {
      // Position opened - start playing music
      // Start with a random song
      currentIndexRef.current = Math.floor(Math.random() * SONGS.length)
      playNextSong()

      return () => {
        // Position closed - stop and clean up
        if (howlRef.current) {
          howlRef.current.stop()
          howlRef.current.unload()
          howlRef.current = null
          globalHowl = null
        }
        setIsPlaying(false)
      }
    } else {
      // No position - ensure audio is stopped
      if (howlRef.current) {
        howlRef.current.stop()
        howlRef.current.unload()
        howlRef.current = null
        globalHowl = null
      }
      setIsPlaying(false)
    }
  }, [!!position, playNextSong, setIsPlaying])

  return null
}
