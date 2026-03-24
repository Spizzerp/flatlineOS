'use client'

import { Logo } from './Logo'
import { HeaderActions } from './HeaderActions'

export function Header() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 h-16 px-6 flex items-center justify-between bg-bg-primary/80 backdrop-blur-sm">
      <Logo />
      <HeaderActions />
    </header>
  )
}
