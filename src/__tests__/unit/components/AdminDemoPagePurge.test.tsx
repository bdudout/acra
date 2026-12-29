/**
 * Écran /admin/demo — purge manuelle : quand des organisations n'ont pas pu être purgées
 * (`failed > 0`), un message traduit le signale au super-admin.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import AdminDemoPage from '@/app/admin/demo/page'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'SUPER_ADMIN' } }, status: 'authenticated' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const cfg = { inactivityDays: 30, hardCapDays: 90, warningDays: 7, maxAnalysesPerOrg: 50, maxActiveOrgs: 200 }
let purgeReponse: Record<string, unknown>

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
    const json = async () => {
      if (url === '/api/admin/demo-config' && init?.method === 'POST') return purgeReponse
      if (url === '/api/admin/demo-config') return { config: cfg, activeOrgs: 0, upcoming: [] }
      return {}
    }
    return { ok: true, json }
  }))
})

async function purger() {
  render(<AdminDemoPage />)
  fireEvent.click(await screen.findByRole('button', { name: fr.admin.demoConfig.purgeNow }))
  const dialogue = await screen.findByRole('dialog')
  fireEvent.change(within(dialogue).getByRole('textbox'), { target: { value: fr.admin.demoConfig.purgeConfirmWord } })
  fireEvent.click(within(dialogue).getByRole('button', { name: fr.admin.demoConfig.purgeNow }))
}

describe('/admin/demo — purge manuelle', () => {
  it('signale les organisations non purgées par un message traduit', async () => {
    purgeReponse = { ok: true, purged: 1, failed: 2, failedOrgIds: ['a', 'b'], activeOrgs: 0, upcoming: [] }
    await purger()
    await waitFor(() => expect(screen.getByText(fr.admin.demoConfig.purgeFailed.replace('{n}', '2'), { exact: false })).toBeInTheDocument())
  })

  it('aucun message d\'échec quand tout est purgé', async () => {
    purgeReponse = { ok: true, purged: 1, failed: 0, failedOrgIds: [], activeOrgs: 0, upcoming: [] }
    await purger()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/admin/demo-config', expect.objectContaining({ method: 'POST' })))
    expect(screen.queryByText(fr.admin.demoConfig.purgeFailed.replace('{n}', '0'), { exact: false })).not.toBeInTheDocument()
  })

  it('le message existe dans les cinq langues, avec le nombre d\'organisations', () => {
    for (const l of [fr, en, de, es, itLang]) expect(String((l.admin.demoConfig as Record<string, string>).purgeFailed)).toContain('{n}')
  })
})
