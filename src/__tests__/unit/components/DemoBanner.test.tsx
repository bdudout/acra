import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import DemoBanner from '@/components/DemoBanner'
import { fr } from '@/lib/i18n'

vi.mock('next/link', () => ({ default: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a> }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: fr }) }))

describe('DemoBanner', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ demo: true, daysUntilPurge: 30 }) } as Response)) as unknown as typeof fetch
  })

  it('garde les informations et actions centrées, même sur petit écran', () => {
    render(<DemoBanner />)
    expect(screen.getByTestId('demo-banner')).toHaveClass('bg-linear-to-r')
    expect(screen.getByTestId('demo-banner-content')).toHaveClass('justify-center')
    expect(screen.getByTestId('demo-banner-actions')).toHaveClass('justify-center')
  })

  // Audit UX 2026-12-23, n° 8 : 206 px sur 844 en mobile → une ligne, le reste sous « En savoir plus ».
  it('mobile : une ligne, détail et actions masqués jusqu’à « En savoir plus »', () => {
    render(<DemoBanner />)
    const plus = screen.getByRole('button', { name: fr.cookieBanner.more })
    expect(plus).toHaveClass('sm:hidden')
    expect(plus).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('demo-banner-actions')).toHaveClass('hidden', 'sm:flex')
    expect(screen.getByText(fr.demo.notice)).toHaveClass('hidden', 'sm:inline')
    fireEvent.click(plus)
    expect(plus).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('demo-banner-actions')).not.toHaveClass('hidden')
    expect(screen.getByText(fr.demo.notice)).not.toHaveClass('hidden')
  })
})
