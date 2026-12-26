// Vue 68 : la fiche d'une entité s'ouvre dans un volet, hors du tableau ; retour au fournisseur ; aucune saisie perdue sans prévenir.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TierIdentityPanel from '@/components/TierIdentityPanel'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const registre = {
  active: true, canManage: true, isAdmin: true, orgId: 'o1', proposals: [],
  tiers: [
    { id: 't1', nom: 'Nuagia Cloud', lei: '549300ABCDEFGHIJ1234', pays: 'FR', analysesCount: 0, arrangements: [{ id: 'a1', reference: 'TIC-1' }], coverage: 'TIC_ONLY' },
    { id: 't2', nom: 'Paylien Réseau', lei: null, pays: 'BE', analysesCount: 0, arrangements: [], coverage: 'UNUSED' },
  ],
  unlinkedArrangements: [{ id: 'a9', reference: 'TIC-9', prestataireNom: 'Libre', lei: null, candidates: [] }],
}
const fiche = {
  orgId: 'o1', canManage: true, isAdmin: true, contracts: [{ id: 'a1', reference: 'TIC-1', ownedHere: true, serviceIds: ['s1'] }], contractServices: [],
  tier: { derniereRevue: '2026-01-15', prochaineRevue: '2027-01-15', revueModifiable: true, createdAt: null },
  services: [{ id: 's1', nom: 'Hébergement', typeService: 'CLOUD', actif: true, coveredBy: [], usages: [{ id: 'u1', useCase: 'Banque en ligne', processusNom: null, contractServiceId: null, criticite: 'CRITIQUE', criticiteEcart: false, criticiteContrat: null, coverage: 'CONFIRMED' }] }],
}
const ok = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body } as Response)
const fetchMock = vi.fn()
let droits = true
beforeEach(() => {
  droits = true
  fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') return url === '/api/tier-registry/link' ? ok({ error: 'forbidden' }, 403) : ok({ ok: true })
    if (url === '/api/tier-registry') return ok({ ...registre, canManage: droits, isAdmin: droits })
    if (url.endsWith('/services-tiers')) return ok({ services: [] })
    if (url.startsWith('/api/processus')) return ok({ processus: [] })
    return ok({ ...fiche, canManage: droits, isAdmin: droits, tier: { ...fiche.tier, revueModifiable: droits } })
  })
})
const ouvrir = async () => {
  const bouton = await screen.findByRole('button', { name: 'Offres et usages — Nuagia Cloud' })
  bouton.focus(); fireEvent.click(bouton)
  const volet = screen.getByRole('dialog', { name: 'Nuagia Cloud' })
  await within(volet).findByText('Banque en ligne')
  return { bouton, volet }
}

describe('Entités de tiers : fiche dans un volet', () => {
  it('la fiche est hors du tableau ; à la fermeture, le focus revient au fournisseur', async () => {
    render(<TierIdentityPanel sansTitre />)
    const { bouton, volet } = await ouvrir()
    expect(screen.getByRole('table').contains(volet)).toBe(false)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull(); expect(bouton).toHaveFocus()
  })
  it('ouverte par un lien (?tier=) : la fermeture amène aussi au fournisseur dans la liste', async () => {
    render(<TierIdentityPanel sansTitre ouvrir="t2" />)
    const volet = await screen.findByRole('dialog', { name: 'Paylien Réseau' })
    fireEvent.click(within(volet).getByRole('button', { name: 'Fermer' }))
    expect(screen.getByRole('button', { name: 'Afficher les liens de Paylien Réseau' })).toHaveFocus()
  })
  it('cinq sélecteurs avec un libellé visible, nom accessible complet, enregistrement au changement', async () => {
    render(<TierIdentityPanel sansTitre />)
    const { volet } = await ouvrir()
    for (const [libelle, nom] of [['Criticité', 'Criticité de l’usage « Banque en ligne »'], ['Exposition à Internet', 'Exposition à Internet — Banque en ligne'], ['Périmètre PCI', 'Périmètre PCI — Banque en ligne'], ['Raccordement au SI', 'Raccordement au SI — Banque en ligne'], ['Interconnexion', 'Interconnexion — Banque en ligne']]) {
      expect(within(volet).getByRole('combobox', { name: nom }).parentElement).toHaveTextContent(libelle)
    }
    fireEvent.change(within(volet).getByRole('combobox', { name: 'Criticité de l’usage « Banque en ligne »' }), { target: { value: 'IMPORTANTE' } })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/tier-registry/usages/u1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ criticite: 'IMPORTANTE' }) })))
  })
  it('saisie en cours : la fermeture demande confirmation et garde la saisie si on annule', async () => {
    render(<TierIdentityPanel sansTitre />)
    const { volet } = await ouvrir()
    fireEvent.change(within(volet).getByLabelText('Nom de l’offre'), { target: { value: 'Sauvegarde' } })
    fireEvent.click(within(volet).getByRole('button', { name: 'Fermer' }))
    const alerte = screen.getByRole('dialog', { name: 'Modifications non enregistrées' })
    fireEvent.click(within(alerte).getByRole('button', { name: 'Annuler' }))
    expect(within(volet).getByLabelText('Nom de l’offre')).toHaveValue('Sauvegarde')
    fireEvent.click(within(volet).getByRole('button', { name: 'Fermer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fermer sans enregistrer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('un refus du serveur s’affiche dans le volet ouvert', async () => {
    render(<TierIdentityPanel sansTitre />)
    const { volet } = await ouvrir()
    fireEvent.change(within(volet).getByLabelText('Associer un contrat'), { target: { value: 'a9' } })
    expect(await within(volet).findByRole('alert')).toHaveTextContent('Droits insuffisants.')
  })
  it('toutes les actions restent présentes avec le droit de gestion', async () => {
    render(<TierIdentityPanel sansTitre />)
    const { volet } = await ouvrir()
    for (const nom of ['Créer l’entité', 'Fusionner — Nuagia Cloud']) expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Exporter les évaluations (Excel)' })).toHaveAttribute('href', '/api/tier-registry/export?lang=fr')
    expect(screen.getByText('Importer les points d’accès et la qualification des usages (CSV / XLSX)')).toBeInTheDocument()
    for (const nom of ['Détacher — TIC-1', 'Enregistrer la revue', 'Évaluer', 'Supprimer l’usage « Banque en ligne »', 'Ajouter l’usage', 'Ajouter l’offre', 'Enregistrer la couverture']) expect(within(volet).getByRole('button', { name: nom })).toBeInTheDocument()
    expect(within(volet).getByRole('img', { name: /Liens de l’entité/ })).toBeInTheDocument()
  })
  it('sans le droit de gestion : consultation seule, export et évaluation toujours visibles', async () => {
    droits = false
    render(<TierIdentityPanel sansTitre />)
    const { volet } = await ouvrir()
    expect(within(volet).queryAllByRole('combobox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Fusionner|Créer l’entité|Détacher|Supprimer l’usage|Ajouter|Enregistrer/ })).toBeNull()
    expect(screen.queryByText(/Importer les points d’accès/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Exporter les évaluations (Excel)' })).toBeInTheDocument()
    expect(within(volet).getByRole('button', { name: 'Évaluer' })).toBeInTheDocument()
  })
})
