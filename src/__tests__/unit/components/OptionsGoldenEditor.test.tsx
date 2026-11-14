// D14 — options golden de l'organisation (ADMIN) : chaque réglage est enregistré par PUT (mise à jour optimiste,
// retour arrière en cas d'échec).
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OptionsGoldenEditor from '@/components/config/OptionsGoldenEditor'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
const corps = (i = 0) => JSON.parse(fetchMock.mock.calls[i][1].body)

describe('OptionsGoldenEditor', () => {
  it('affiche les défauts : qualification, statut, clôture cochés ; gravité non ; arrêté bloquant ; toutes les sections ; approbation non bloquée', () => {
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    expect(screen.getByLabelText('Changement de statut')).toBeChecked()
    expect(screen.getByLabelText('Gravité (impact estimé)')).not.toBeChecked()
    expect(screen.getByLabelText('Bloquer l’édition')).toBeChecked()
    expect(screen.getByLabelText('Conformité aux référentiels')).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Bloquer l’approbation d’une analyse/ })).not.toBeChecked()
  })
  it('coche un groupe neutre → PUT optionsGolden.champsNeutresIncident', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    fireEvent.click(screen.getByLabelText('Gravité (impact estimé)'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/organization-config')
    expect(fetchMock.mock.calls[0][1].method).toBe('PUT')
    expect(corps()).toEqual({ optionsGolden: { champsNeutresIncident: ['QUALIFICATION', 'STATUT', 'CLOTURE', 'GRAVITE'] } })
    expect(await screen.findByRole('status')).toHaveTextContent('Enregistré.')
  })
  it('avertissement seulement, section décochée, approbation bloquée : un PUT chacun', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    fireEvent.click(screen.getByLabelText('Avertissement seulement'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(corps(0)).toEqual({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })
    fireEvent.click(screen.getByLabelText('Incidents et pertes'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(corps(1).optionsGolden.sectionsComite).not.toContain('incidents')
    fireEvent.click(screen.getByRole('checkbox', { name: /Bloquer l’approbation d’une analyse/ }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(corps(2)).toEqual({ optionsGolden: { approbationApresValidationGlobale: true } })
  })
  it('échec de l\'enregistrement → retour à la valeur précédente et message d\'erreur', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) })
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    fireEvent.click(screen.getByLabelText('Avertissement seulement'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Échec de l’enregistrement.')
    expect(screen.getByLabelText('Bloquer l’édition')).toBeChecked()
  })
})

describe('OptionsGoldenEditor — Mes actions (G5a)', () => {
  it('défaut « nom ou e-mail » ; choisir « e-mail seul » → PUT optionsGolden.mesActions', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    expect(screen.getByLabelText('Nom complet ou adresse e-mail')).toBeChecked()
    fireEvent.click(screen.getByLabelText('Adresse e-mail seulement'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(corps()).toEqual({ optionsGolden: { mesActions: { correspondance: 'EMAIL_SEUL' } } })
  })
})

describe('OptionsGoldenEditor — récapitulatif « Mes actions » (G5b)', () => {
  it('défaut actif, 14 j, 20 éléments ; décocher → PUT recapActions complet', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    const actif = screen.getByRole('checkbox', { name: /Envoyer à chaque porteur un récapitulatif/ })
    expect(actif).toBeChecked()
    expect(screen.getByLabelText('Horizon d’échéance (jours)')).toHaveValue(14)
    expect(screen.getByLabelText('Éléments listés au plus')).toHaveValue(20)
    fireEvent.click(actif)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(corps()).toEqual({ optionsGolden: { recapActions: { actif: false, horizonJours: 14, plafond: 20 } } })
  })
  it('horizon et plafond bornés à la sortie du champ', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    render(<OptionsGoldenEditor initial={OPTIONS_GOLDEN_DEFAUT} />)
    const horizon = screen.getByLabelText('Horizon d’échéance (jours)')
    fireEvent.change(horizon, { target: { value: '200' } })
    fireEvent.blur(horizon)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(corps(0).optionsGolden.recapActions.horizonJours).toBe(90)
    const plafond = screen.getByLabelText('Éléments listés au plus')
    fireEvent.change(plafond, { target: { value: '1' } })
    fireEvent.blur(plafond)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(corps(1).optionsGolden.recapActions).toEqual({ actif: true, horizonJours: 90, plafond: 5 })
  })
})
