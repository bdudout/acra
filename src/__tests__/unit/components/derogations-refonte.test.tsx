// Refonte visuelle — vue 21 : les sept droits d'action restent distincts ; un seul titre ; ligne ouvrable au clavier.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DerogationsRegistre from '@/components/DerogationsRegistre'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/derogations' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))
// Chaque droit est piloté séparément : une action ne doit dépendre que du sien.
const droits = vi.hoisted(() => ({ avis: false, double: false, valider: false, cloturer: false, revoquer: false, modifier: false, retirer: false }))
vi.mock('@/lib/derogation', async orig => ({
  ...(await orig<typeof import('@/lib/derogation')>()),
  canAvisRssiDerogation: () => droits.avis, canDoubleRegardDerogation: () => droits.double, canValiderDerogation: () => droits.valider,
  canCloturerDerogation: () => droits.cloturer, canRevoquerDerogation: () => droits.revoquer, canModifierDerogation: () => droits.modifier, canRetirerDerogation: () => droits.retirer,
}))

const d = fr.derogations
let statut = 'ACTIVE'
const row = () => ({ id: 'd1', analyseId: null, analyseNom: null, portee: 'CONTROLE', referentiel: 'ISO27001', ref: '8.8', intitule: 'Correctifs différés', statut, dateFin: null })
beforeEach(() => {
  Object.assign(droits, { avis: false, double: false, valider: false, cloturer: false, revoquer: false, modifier: false, retirer: false })
  vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, json: async () => (u.startsWith('/api/derogations?')
    ? { rows: [row()], pagination: { page: 1, taille: 50, total: 1, pages: 1 }, synthese: { total: 1, compteurs: { EN_COURS_EXP: 2, EN_COURS: 2, EXPIREES: 0, EN_REVUE: 2, CLOTUREES: 2 } } }
    : { ...row(), motif: 'Contrainte', mesuresCompensatoires: 'Filtrage réseau', dateDebut: null, demandeurId: 'autre', avisRssiPar: null, createdAt: '2026-09-14T00:00:00.000Z' }) })))
})
const ouvrir = async (canCreate = false) => {
  render(<DerogationsRegistre locale="fr" canCreate={canCreate} userId="moi" userRole="ANALYSTE" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Correctifs différés' }))
  await screen.findByText('Filtrage réseau')
}

const CAS: [keyof typeof droits, string, string[]][] = [
  ['avis', 'DEMANDEE', [d.detail.avisFavorableBtn, d.detail.avisReservesBtn, d.detail.avisDefavorableBtn]],
  ['double', 'DOUBLE_REGARD', [d.detail.validerBtn, d.detail.rejeterBtn]],
  ['valider', 'VALIDATION_METIER', [d.detail.validerBtn, d.detail.rejeterBtn]],
  ['cloturer', 'ACTIVE', [d.detail.cloturerBtn]],
  ['revoquer', 'ACTIVE', [d.detail.revoquerBtn]],
  ['modifier', 'DEMANDEE', [d.detail.modifierBtn]],
  ['retirer', 'DEMANDEE', [d.detail.retirerBtn]],
]
const TOUTES = [...new Set(CAS.flatMap(c => c[2]))]

describe('21 — dérogations', () => {
  it.each(CAS)('droit « %s » : ses actions, et seulement les siennes', async (droit, s, attendues) => {
    statut = s; droits[droit] = true
    await ouvrir()
    for (const nom of TOUTES) {
      const presents = screen.queryAllByRole('button', { name: nom })
      expect(presents.length, nom).toBe(attendues.includes(nom) ? 1 : 0)
    }
  })
  it('aucun droit : aucune action, et c’est dit', async () => {
    statut = 'ACTIVE'
    await ouvrir()
    for (const nom of TOUTES) expect(screen.queryByRole('button', { name: nom }), nom).toBeNull()
    expect(screen.getByText(d.detail.aucuneAction)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(d.newBtn) })).toBeNull()
  })
  it('le bouton de ligne annonce l’ouverture et referme', async () => {
    statut = 'ACTIVE'
    await ouvrir(true)
    const bouton = screen.getByRole('button', { name: 'Correctifs différés' })
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(bouton)
    await waitFor(() => expect(bouton).toHaveAttribute('aria-expanded', 'false'))
    expect(screen.queryByText('Filtrage réseau')).toBeNull()
    expect(screen.getByRole('button', { name: new RegExp(d.newBtn) })).toBeInTheDocument()
  })
  it('un seul titre, indicateurs dessous, filtres avec compteurs et état actif annoncé, recherche', async () => {
    render(<DerogationsRegistre locale="fr" indicateurs={<p>Indicateurs</p>} />)
    await screen.findByRole('button', { name: 'Correctifs différés' })
    const titre = screen.getByRole('heading', { level: 1, name: d.title })
    expect(titre.compareDocumentPosition(screen.getByText('Indicateurs')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: `${d.filterCurrentExpired} (2)` })).toHaveAttribute('aria-pressed', 'true')
    for (const f of [d.filterCurrent, d.filterExpired, d.filterReview, d.filterClosed]) expect(screen.getByRole('button', { name: new RegExp(`^${f} \\(\\d\\)$`) })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByLabelText(fr.search)).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByRole('button', { name: d.colEcheance })).toBeInTheDocument()
  })
})
