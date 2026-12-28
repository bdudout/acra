// « Suppr. » sur une action partagée : elle est seulement retirée de ce risque, la question le dit.
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RiskActionsPanel from '@/components/RiskActionsPanel'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const action = { id: 'p1', intitule: 'Déployer le MFA', responsable: null, echeance: null, statut: 'A_FAIRE', statutEffectif: 'A_FAIRE', priorite: 'MAJEUR' }
const question = vi.fn(() => false)
beforeEach(() => { question.mockClear(); vi.stubGlobal('confirm', question) })
const servir = (partagee: boolean) => vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => (url.endsWith('/actions') ? { actions: [{ ...action, partagee }] } : {}) })))

describe('RiskActionsPanel — retirer ou supprimer', () => {
  it.each([[true, fr.riskActions.confirmDetach], [false, fr.riskActions.confirmDelete]])('partagée : %s', async (partagee, texte) => {
    servir(partagee)
    render(<RiskActionsPanel riskId="r1" canEdit onChange={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: fr.riskActions.delete }))
    expect(question).toHaveBeenCalledWith(texte)
  })
})
