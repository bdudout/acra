// Lot G2c-3 : badge qualité d'une fiche, demande de validation et signalement (motif obligatoire), erreurs traduites.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import QualiteDonnee from '@/components/QualiteDonnee'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))

const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset(); refresh.mockReset()
  fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ demandeId: 'd1', existante: false }) }))
  vi.stubGlobal('fetch', fetchMock)
})
const corps = () => JSON.parse(fetchMock.mock.calls[0][1].body)
const MENU = 'Actions sur la qualité de la donnée'
/** Ouvre le menu « ⋯ » puis choisit l'action. */
function choisir(nom: string) {
  fireEvent.click(screen.getByRole('button', { name: MENU }))
  fireEvent.click(screen.getByRole('menuitem', { name: nom }))
}
/** Libellés des actions proposées par le menu (menu ouvert puis refermé). */
function actions(): string[] {
  fireEvent.click(screen.getByRole('button', { name: MENU }))
  const noms = screen.queryAllByRole('menuitem').map(e => e.textContent ?? '')
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  return noms
}

describe('QualiteDonnee', () => {
  it('badge selon le statut, drapeau contestée', () => {
    const { rerender } = render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander />)
    expect(screen.getByText('Brouillon')).toBeInTheDocument()
    rerender(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="VALIDE" contestee={false} peutDemander />)
    expect(screen.getByText('Validé')).toBeInTheDocument()
    rerender(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="VALIDE_4_YEUX" contestee peutDemander />)
    expect(screen.getByText('Validé (quatre yeux)')).toBeInTheDocument()
    expect(screen.getByText('Contestée')).toBeInTheDocument()
  })
  it('« Demander la validation » : brouillon seulement, jamais pour un risque d’analyse isolé ni sans droit', () => {
    const { rerender } = render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="VALIDE" contestee={false} peutDemander />)
    expect(actions()).toEqual(['Signaler une erreur'])
    rerender(<QualiteDonnee cibleType="RISQUE" cibleId="r1" statut="BROUILLON" contestee={false} peutDemander />)
    expect(actions()).toEqual(['Signaler une erreur'])
    rerender(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander={false} />)
    expect(actions()).toEqual(['Signaler une erreur'])
  })
  it('demander la validation appelle la route et rappelle onChange', async () => {
    const onChange = vi.fn()
    render(<QualiteDonnee cibleType="ANALYSE" cibleId="a1" statut="BROUILLON" contestee={false} peutDemander onChange={onChange} />)
    choisir('Demander la validation')
    expect(await screen.findByRole('status')).toHaveTextContent('Demande de validation envoyée.')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/qualite/validations')
    expect(corps()).toEqual({ cibleType: 'ANALYSE', cibleId: 'a1' })
    expect(onChange).toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })
  it('signaler : motif obligatoire, commentaire facultatif, router.refresh sans onChange', async () => {
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="VALIDE" contestee={false} peutDemander={false} />)
    choisir('Signaler une erreur')
    const envoyer = screen.getByRole('button', { name: 'Envoyer le signalement' })
    expect(envoyer).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motif'), { target: { value: 'OBSOLETE' } })
    fireEvent.change(screen.getByLabelText('Commentaire (facultatif)'), { target: { value: 'Revu en mars' } })
    expect(envoyer).toBeEnabled()
    fireEvent.click(envoyer)
    expect(await screen.findByRole('status')).toHaveTextContent('contestée')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/qualite/signalements')
    expect(corps()).toEqual({ cibleType: 'RISK_ITEM', cibleId: 'k1', motif: 'OBSOLETE', commentaire: 'Revu en mars' })
    expect(refresh).toHaveBeenCalled()
  })
  it('erreur serveur traduite', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, json: async () => ({ error: 'risque_analyse_valide_au_global' }) }))
    render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander />)
    choisir('Demander la validation')
    expect(await screen.findByRole('alert')).toHaveTextContent('Les risques d’une analyse se valident avec l’analyse entière')
  })
  it('cible introuvable (404) traduite comme élément introuvable', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, json: async () => ({ error: 'not_found' }) }))
    render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander />)
    choisir('Demander la validation')
    expect(await screen.findByRole('alert')).toHaveTextContent('L’élément concerné n’existe plus')
  })
  it('code de garde d’API (rate_limited) → t.apiErrors ; code inconnu → message générique', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, json: async () => ({ error: 'rate_limited' }) }))
    const { unmount } = render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander />)
    choisir('Demander la validation')
    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de requêtes')
    unmount()
    fetchMock.mockImplementation(async () => ({ ok: false, json: async () => ({ error: 'code_mystere' }) }))
    render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander />)
    choisir('Demander la validation')
    expect(await screen.findByRole('alert')).toHaveTextContent('Opération impossible.')
  })

})

describe('QualiteDonnee — audit UX B1 (une seule pastille, menu « ⋯ », état après demande)', () => {
  it('une seule pastille d’état et un seul bouton par ligne (menu fermé)', () => {
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander blocageDemande={null} />)
    expect(screen.getByText('Brouillon')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    const declencheur = screen.getByRole('button', { name: MENU })
    expect(declencheur).toHaveAttribute('aria-haspopup', 'menu')
    expect(declencheur).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).toBeNull()
  })
  it('menu au clavier : focus sur la 1re action, flèches, Échap referme et rend le focus', () => {
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander blocageDemande={null} />)
    const declencheur = screen.getByRole('button', { name: MENU })
    fireEvent.click(declencheur)
    expect(declencheur).toHaveAttribute('aria-expanded', 'true')
    const items = screen.getAllByRole('menuitem')
    expect(items[0]).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' })
    expect(items[1]).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' })
    expect(items[0]).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(declencheur).toHaveFocus()
  })
  it('quatre yeux inactif pour l’objet : pas de « Demander la validation », signalement conservé', () => {
    render(<QualiteDonnee cibleType="INCIDENT" cibleId="i1" statut="BROUILLON" contestee={false} peutDemander blocageDemande="quatre_yeux_inactif" />)
    expect(actions()).toEqual(['Signaler une erreur'])
  })
  it('aucun valideur éligible : action masquée, motif accessible sur le déclencheur', () => {
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander blocageDemande="aucun_valideur" />)
    expect(actions()).toEqual(['Signaler une erreur'])
    expect(screen.getByRole('button', { name: MENU })).toHaveAccessibleDescription(/aucune autre personne de l’organisation n’est habilitée/)
  })
  it('B-K8 : quatre yeux exigé mais un seul valideur : action masquée, motif « second valideur » accessible', () => {
    render(<QualiteDonnee cibleType="PROCESSUS" cibleId="p1" statut="BROUILLON" contestee={false} peutDemander blocageDemande="second_valideur_absent" />)
    expect(actions()).toEqual(['Signaler une erreur'])
    expect(screen.getByRole('button', { name: MENU })).toHaveAccessibleDescription(/une seule personne/)
  })
  it('demande en attente côté serveur : « En validation », pas de nouvelle demande', () => {
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander enValidation blocageDemande={null} />)
    expect(screen.getByText('En validation')).toBeInTheDocument()
    expect(screen.queryByText('Brouillon')).toBeNull()
    expect(actions()).toEqual(['Signaler une erreur'])
  })
  it('après la demande : « En validation » et action retirée (pas de renvoi)', async () => {
    const onChange = vi.fn()
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander blocageDemande={null} onChange={onChange} />)
    choisir('Demander la validation')
    expect(await screen.findByRole('status')).toHaveTextContent('Demande de validation envoyée.')
    expect(screen.getByText('En validation')).toBeInTheDocument()
    expect(actions()).toEqual(['Signaler une erreur'])
    expect(onChange).toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

