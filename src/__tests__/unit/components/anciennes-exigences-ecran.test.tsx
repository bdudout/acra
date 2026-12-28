// Référentiel livré mis à jour (ReCyF v2.5) : l'écran de conformité garde les évaluations faites sur les anciennes
// références, avec leur libellé d'origine et la mention « ancienne version ».
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OrgConformiteEditor from '@/components/OrgConformiteEditor'
import { getFrameworkControles } from '@/lib/frameworks-data'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/conformite/socle' }))

let entries: { ref: string; statut: string; commentaire?: string }[] = []
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, json: async () =>
    u.includes('/referentiels/exigences') ? { exigences: getFrameworkControles('RECYF', undefined, 'fr') }
    : u.includes('/conformite?') ? { entries } : {} })))
})
const ouvrir = () => render(<OrgConformiteEditor orgId="o1" orgNom="Régie" initialRef="RECYF" referentiels={[{ code: 'RECYF', nom: 'ReCyF' }]} />)

describe('conformité ReCyF : anciennes évaluations', () => {
  it('ancienne évaluation : visible, marquée, comptée', async () => {
    entries = [{ ref: 'RECYF-7', statut: 'partiel', commentaire: 'MFA à finir' }]
    ouvrir()
    expect(await screen.findByText('Gestion des identités et des accès (ancienne version)')).toBeInTheDocument()
    expect(screen.getByText('RECYF-OS1')).toBeInTheDocument()
    expect(screen.queryByText('RECYF-8')).toBeNull()
    expect(screen.getByDisplayValue('MFA à finir')).toBeInTheDocument()
  })
  it('sans ancienne évaluation : seulement les 20 objectifs', async () => {
    entries = []
    ouvrir()
    expect(await screen.findByText('RECYF-OS20')).toBeInTheDocument()
    expect(screen.queryByText(/ancienne version/)).toBeNull()
  })
})
