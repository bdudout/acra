// Recette 2026-12-16, C-5 : le registre des traitements d'écart affiche l'état « en attente de validation »
// d'une dérogation ou d'une acceptation soumise à validation (jamais présentée comme active).
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import TraitementsRegistre from '@/components/TraitementsRegistre'

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({
    t: {
      conformite: {
        registreTitre: 'Traitements', registreDelete: 'Supprimer ?', registreNiveauMaintenu: 'Niveau maintenu',
        traitements: { plan_action: 'Plan', derogation: 'Dérogation', acceptation_risque: 'Acceptation' },
        traitementStatuts: { EN_ATTENTE_VALIDATION: 'En attente de validation', REJETE: 'Refusé', EXPIRE: 'Expiré' },
        traitementUI: { covers: '{n} exigence(s)', responsable: 'Responsable', cancel: 'Annuler' },
      },
    },
  }),
}))

describe('TraitementsRegistre — état de validation', () => {
  it('badge « En attente de validation » pour la dérogation en revue, rien pour l’acceptation active', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ traitements: [
      { id: 't1', type: 'DEROGATION', intitule: 'Dérogation 5.15', refs: ['5.15'], statut: 'EN_ATTENTE_VALIDATION', responsable: null, echeance: null, niveauRisqueMaintenu: false, niveauRisque: null },
      { id: 't2', type: 'ACCEPTATION_RISQUE', intitule: 'Acceptation 5.16', refs: ['5.16'], statut: 'ACTIVE', responsable: null, echeance: null, niveauRisqueMaintenu: false, niveauRisque: null },
    ] }) })) as unknown as typeof fetch
    render(<TraitementsRegistre orgId="o" referentiel="ISO27001" entite="" locale="fr" canEdit={false} />)
    expect(await screen.findByText('Dérogation 5.15')).toBeTruthy()
    expect(screen.getAllByText('En attente de validation')).toHaveLength(1)
  })
})
