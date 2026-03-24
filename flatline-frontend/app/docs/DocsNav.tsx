'use client'

import { useEffect, useState } from 'react'

interface Section {
  id: string
  label: string
  group: 'user' | 'dev'
}

const SECTIONS: Section[] = [
  { id: 'overview', label: 'Overview', group: 'user' },
  { id: 'how-it-works', label: 'How It Works', group: 'user' },
  { id: 'assets', label: 'Assets & Markets', group: 'user' },
  { id: 'fees', label: 'Fees & Costs', group: 'user' },
  { id: 'degen-mode', label: 'Degen Mode', group: 'user' },
  { id: 'smart-contract', label: 'Smart Contract', group: 'dev' },
  { id: 'accounts', label: 'Account Structures', group: 'dev' },
  { id: 'api', label: 'API Reference', group: 'dev' },
  { id: 'security', label: 'Security', group: 'dev' },
  { id: 'revenue', label: 'Revenue Protection', group: 'dev' },
]

export function DocsNav() {
  const [activeId, setActiveId] = useState('overview')
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      const offset = 100 // header + margin
      let current = SECTIONS[0].id
      for (const { id } of SECTIONS) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= offset) {
          current = id
        }
      }
      setActiveId(current)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const handleClick = (id: string) => {
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    setMobileOpen(false)
  }

  const userSections = SECTIONS.filter((s) => s.group === 'user')
  const devSections = SECTIONS.filter((s) => s.group === 'dev')

  const navLink = (section: Section) => (
    <button
      key={section.id}
      onClick={() => handleClick(section.id)}
      className={`
        block w-full text-left text-sm py-1.5 pl-3 border-l-2 transition-colors duration-150
        ${activeId === section.id
          ? 'text-positive border-positive font-medium'
          : 'text-text-secondary border-transparent hover:text-text-primary hover:border-text-muted'
        }
      `}
    >
      {section.label}
    </button>
  )

  return (
    <>
      {/* Mobile toggle */}
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-surface border border-border rounded-lg text-text-secondary hover:text-text-primary"
        aria-label="Toggle navigation"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          {mobileOpen ? (
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          ) : (
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          )}
        </svg>
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar — fixed on all sizes, hidden offscreen on mobile */}
      <nav
        className={`
          fixed top-16 left-0 z-40 w-56 h-[calc(100vh-4rem)]
          bg-bg-primary border-r border-border px-4 pt-8 pb-8 overflow-y-auto
          transition-transform duration-200
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        <div className="mb-4">
          <span className="text-[10px] font-bold tracking-widest text-text-muted uppercase">
            User Guide
          </span>
        </div>
        {userSections.map(navLink)}

        <div className="mt-6 mb-4 border-t border-border pt-4">
          <span className="text-[10px] font-bold tracking-widest text-text-muted uppercase">
            Developer
          </span>
        </div>
        {devSections.map(navLink)}
      </nav>
    </>
  )
}
