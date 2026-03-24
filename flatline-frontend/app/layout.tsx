import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'FLAT-LINE - Micro-Leverage Trading',
  description: 'Solana micro-leverage betting platform with EKG-style visualization',
  manifest: '/manifest.json',
}

export const viewport: Viewport = {
  themeColor: '#101112',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-bg-primary min-h-screen`}>
        {children}
      </body>
    </html>
  )
}
