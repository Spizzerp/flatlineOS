'use client'

import dynamic from 'next/dynamic'

// Dynamically import the entire client app to avoid SSR issues with Solana packages
const ClientApp = dynamic(
  () => import('@/components/ClientApp'),
  { ssr: false }
)

export default function Home() {
  return <ClientApp />
}
