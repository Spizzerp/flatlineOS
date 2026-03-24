'use client'

import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { getExplorerUrl } from '@/lib/utils'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info'
  title: string
  message?: string
  link?: {
    url: string
    label: string
  }
  duration?: number
}

interface ToastStore {
  toasts: ToastMessage[]
  addToast: (toast: Omit<ToastMessage, 'id'>) => void
  removeToast: (id: string) => void
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  addToast: (toast) => {
    const id = Math.random().toString(36).substring(7)
    set((state) => ({
      toasts: [...state.toasts, { ...toast, id }],
    }))
    // Auto-remove after duration (default 8 seconds for signatures)
    setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }))
    }, toast.duration || 8000)
  },
  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }))
  },
}))

// Flatline program error codes (6000 + index)
const PROGRAM_ERROR_MESSAGES: Record<number, { title: string; message: string }> = {
  6000: { title: 'Invalid Leverage', message: 'Please select 100x, 500x, or 1000x leverage' },
  6001: { title: 'Invalid Position Size', message: 'Please select $1, $5, or $10' },
  6002: { title: 'Position Too Large', message: 'Position size exceeds maximum allowed' },
  6003: { title: 'Position Already Open', message: 'You already have an open position' },
  6004: { title: 'No Open Position', message: 'No position found to close' },
  6005: { title: 'Not Liquidatable', message: 'Position is not eligible for liquidation' },
  6006: { title: 'Stale Price Feed', message: 'Price data is too old. Please try again.' },
  6007: { title: 'Invalid Price', message: 'Could not get valid price from oracle' },
  6008: { title: 'Insufficient Liquidity', message: 'Not enough LP liquidity for this position. Try lower leverage or smaller size.' },
  6009: { title: 'Insufficient Balance', message: 'You don\'t have enough SOL for this position' },
  6010: { title: 'Zero LP Shares', message: 'Cannot withdraw zero shares' },
  6011: { title: 'Withdrawal Blocked', message: 'Withdrawal would cause insolvency' },
  6012: { title: 'Math Error', message: 'Calculation overflow occurred' },
  6013: { title: 'Math Error', message: 'Calculation underflow occurred' },
  6014: { title: 'Unauthorized', message: 'You are not authorized for this action' },
  6015: { title: 'Protocol Paused', message: 'Trading is temporarily paused' },
  6016: { title: 'Invalid Nonce', message: 'Invalid position nonce' },
  6017: { title: 'Position Expired', message: 'Position has expired' },
  6018: { title: 'Fee Error', message: 'Error calculating fees' },
  6019: { title: 'Price Confidence Too Wide', message: 'Price is too volatile right now. Try again shortly.' },
  6030: { title: 'Withdrawal Exceeds Fees', message: 'Withdrawal amount exceeds pending fees.' },
  6031: { title: 'Cooldown Active', message: 'You must wait 24 hours after depositing before withdrawing.' },
}

// Parse error to get user-friendly message
export function parseTransactionError(error: any): { title: string; message: string } {
  // Try to extract custom program error code
  const errorStr = typeof error === 'string' ? error : JSON.stringify(error)

  // Match patterns like "Custom: 6008" or "custom program error: 0x1778" (hex)
  const customMatch = errorStr.match(/Custom[:\s]+(\d+)/i)
  const hexMatch = errorStr.match(/custom program error: 0x([0-9a-fA-F]+)/i)

  let errorCode: number | null = null

  if (customMatch) {
    errorCode = parseInt(customMatch[1], 10)
  } else if (hexMatch) {
    errorCode = parseInt(hexMatch[1], 16)
  }

  if (errorCode !== null && PROGRAM_ERROR_MESSAGES[errorCode]) {
    return PROGRAM_ERROR_MESSAGES[errorCode]
  }

  // Check for common error patterns
  if (errorStr.includes('User rejected') || errorStr.includes('user rejected')) {
    return { title: 'Transaction Cancelled', message: 'You rejected the transaction' }
  }

  if (errorStr.includes('insufficient lamports') || errorStr.includes('Insufficient balance')) {
    return { title: 'Insufficient Balance', message: 'You don\'t have enough SOL' }
  }

  if (errorStr.includes('blockhash not found') || errorStr.includes('block height exceeded')) {
    return { title: 'Transaction Expired', message: 'Please try again' }
  }

  // Default error
  return { title: 'Transaction Failed', message: 'An error occurred. Please try again.' }
}

// Helper function to show transaction toast
export function showTransactionToast(signature: string, status: 'sent' | 'confirmed' | 'error' | 'info', message?: string) {
  const store = useToastStore.getState()

  if (status === 'error') {
    // Parse the error for a user-friendly message
    const parsed = message ? parseTransactionError(message) : { title: 'Error', message: 'Transaction failed' }
    store.addToast({
      type: 'error',
      title: parsed.title,
      message: parsed.message,
      duration: 8000,
    })
    return
  }

  // Only show toast for confirmed transactions (not sent/info)
  if (status !== 'confirmed') return

  const explorerUrl = signature ? getExplorerUrl(signature) : undefined

  store.addToast({
    type: 'success',
    title: 'Transaction Confirmed',
    // Just show truncated signature, no extra text
    message: signature ? `${signature.slice(0, 8)}...${signature.slice(-8)}` : undefined,
    link: explorerUrl ? { url: explorerUrl, label: 'View on Explorer' } : undefined,
    duration: 10000,
  })
}

function ToastItem({ toast, onClose }: { toast: ToastMessage; onClose: () => void }) {
  const borderColor = {
    success: 'border-l-positive',
    error: 'border-l-negative',
    info: 'border-l-text-secondary',
  }[toast.type]

  const iconColor = {
    success: 'text-positive',
    error: 'text-negative',
    info: 'text-text-secondary',
  }[toast.type]

  return (
    <div
      className={`
        bg-surface border border-border ${borderColor} border-l-2
        p-4 shadow-xl animate-popup max-w-sm w-full
      `}
    >
      <div className="flex items-start gap-3">
        <div className={`${iconColor} mt-0.5 flex-shrink-0`}>
          {toast.type === 'success' && (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          )}
          {toast.type === 'error' && (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          )}
          {toast.type === 'info' && (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-text-primary font-medium text-sm tracking-wide">{toast.title}</p>
          {toast.message && (
            <p className="text-text-secondary text-xs mt-1 break-all font-mono">{toast.message}</p>
          )}
          {toast.link && (
            <a
              href={toast.link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-positive hover:text-positive/80 text-xs mt-2 inline-flex items-center gap-1 font-medium transition-colors"
            >
              {toast.link.label}
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            </a>
          )}
        </div>
        <button
          onClick={onClose}
          className="text-text-muted hover:text-text-primary transition-colors flex-shrink-0"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  )
}

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts)
  const removeToast = useToastStore((state) => state.removeToast)

  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-3">
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onClose={() => removeToast(toast.id)}
        />
      ))}
    </div>
  )
}
