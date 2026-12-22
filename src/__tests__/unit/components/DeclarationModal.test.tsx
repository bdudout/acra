import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeclarationModal, { type DeclarationIncidentView } from '@/components/DeclarationModal'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const fetchMock = vi.fn()
const ok = (body: unknown = {}) => Promise.resolve({ ok: true, status: 200, json: async () => body } as Response)
const incident: DeclarationIncidentView = {
  id: 'i1', intitule: 'Rançongiciel sur le SI', attributs: { significatif: true },
  dora: { classe: 'MAJEUR', echeances: [
    { phase: 'INITIALE', echeance: '2026-10-05T11:00:00.000Z', statut: 'A_FAIRE', soumiseLe: null },
    { phase: 'INTERMEDIAIRE', echeance: null, statut: 'A_FAIRE', soumiseLe: null },
    { phase: 'FINALE', echeance: null, statut: 'A_FAIRE', soumiseLe: null },
  ] },
  horloges: [{ regime: 'NIS2', labelKey: 'notifRegimes.NIS2.label', phases: [
    { code: 'ALERTE_PRECOCE', labelKey: 'notifRegimes.NIS2.phases.ALERTE_PRECOCE', echeance: '2026-10-06T07:00:00.000Z', statut: 'A_FAIRE' as const, soumisLe: null, tardive: false },
    { code: 'NOTIFICATION', labelKey: 'notifRegimes.NIS2.phases.NOTIFICATION', echeance: '2026-10-08T07:00:00.000Z', statut: 'SOUMIS' as const, soumisLe: '2026-10-05T12:00:00.000Z', reference: 'ANSSI-42', tardive: false },
  ] }],
}
const available = [{ code: 'NIS2', labelKey: 'notifRegimes.NIS2.label' }, { code: 'CRA_14', labelKey: 'notifRegimes.CRA_14.label' }, { code: 'SEC_8K', labelKey: 'notifRegimes.SEC_8K.label' }]
const props = (extra = {}) => ({ incident, available, canQualify: true, onClose: vi.fn(), onChanged: vi.fn(), ...extra })

beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((url: string, init?: RequestInit) => (!init?.method || init.method === 'GET') && String(url).endsWith('/declaration') ? ok({ declaration: { '2.7': 'Supervision' } }) : ok({}))
})
const calls = (method: string) => fetchMock.mock.calls.filter(c => c[1]?.method === method)

describe('DeclarationModal', () => {
  it('liste DORA (3 étapes) et chaque régime avec échéances et statuts ; export JSON par phase', () => {
    render(<DeclarationModal {...props()} />)
    const dora = screen.getByRole('region', { name: /DORA — déclaration d’incident majeur/ })
    expect(within(dora).getByText('Notification initiale')).toBeInTheDocument(); expect(within(dora).getByText('Rapport final')).toBeInTheDocument()
    expect(within(dora).getByRole('link', { name: /Exporter le JSON — Rapport intermédiaire/ })).toHaveAttribute('href', '/api/incidents/i1/declaration?regime=DORA&stage=INTERMEDIATE&download=1')
    const nis2 = screen.getByRole('region', { name: /NIS2/ })
    expect(within(nis2).getByText('Alerte précoce')).toBeInTheDocument(); expect(within(nis2).getByText(/ANSSI-42/)).toBeInTheDocument()
    expect(within(nis2).getAllByRole('link', { name: 'Exporter le JSON' })[0]).toHaveAttribute('href', '/api/incidents/i1/declaration?regime=NIS2&phase=ALERTE_PRECOCE&download=1')
  })
  it('case « formalisée en interne » d’une phase de régime : enregistre avec la date choisie et la référence ; décocher retire la soumission', async () => {
    const onChanged = vi.fn()
    render(<DeclarationModal {...props({ onChanged })} />)
    const nis2 = screen.getByRole('region', { name: /NIS2/ })
    fireEvent.change(within(nis2).getByLabelText(/Date et heure du dépôt — Alerte précoce/), { target: { value: '2026-10-05T14:30' } })
    fireEvent.change(within(nis2).getAllByPlaceholderText('Référence de l’accusé')[0], { target: { value: 'ANSSI-7' } })
    fireEvent.click(within(nis2).getByRole('checkbox', { name: /Formalisée en interne — Alerte précoce/ }))
    await waitFor(() => expect(calls('POST')).toHaveLength(1))
    const body = JSON.parse(calls('POST')[0][1].body)
    expect(calls('POST')[0][0]).toBe('/api/incidents/i1/notifications')
    expect(body).toMatchObject({ regime: 'NIS2', phase: 'ALERTE_PRECOCE', reference: 'ANSSI-7' })
    expect(new Date(body.soumisLe).getTime()).toBe(new Date('2026-10-05T14:30').getTime())
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    fireEvent.click(within(nis2).getByRole('checkbox', { name: /Formalisée en interne — Notification d’incident/ }))
    await waitFor(() => expect(calls('DELETE')).toHaveLength(1))
    expect(JSON.parse(calls('DELETE')[0][1].body)).toEqual({ regime: 'NIS2', phase: 'NOTIFICATION' })
  })
  it('DORA : cocher la phase enregistre l’horodatage du dépôt ; décocher le remet à null', async () => {
    render(<DeclarationModal {...props()} />)
    const dora = screen.getByRole('region', { name: /DORA/ })
    fireEvent.click(within(dora).getAllByRole('checkbox')[0])
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1))
    expect(calls('PATCH')[0][0]).toBe('/api/incidents/i1')
    expect(Object.keys(JSON.parse(calls('PATCH')[0][1].body))).toEqual(['doraInitialeSoumiseLe'])
    expect(typeof JSON.parse(calls('PATCH')[0][1].body).doraInitialeSoumiseLe).toBe('string')
  })
  it('compléments ITS : saisie typée selon le glossaire (listes officielles, booléen, cases à cocher), valeurs existantes préremplies, valeur de l’incident suggérée, enregistrement PUT', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => (!init?.method || init.method === 'GET') && String(url).endsWith('/declaration') ? ok({ declaration: { '2.7': 'staff', '2.9': true }, derived: { '1.5': 'Banque Exemple', '2.5': ['reputational impact'] } }) : ok({}))
    render(<DeclarationModal {...props()} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Compléter les champs' })[0])
    const discovery = await screen.findByLabelText(/2\.7 Discovery of the major ICT-related incident/)
    await waitFor(() => expect(discovery).toHaveValue('staff'))
    expect(within(discovery).getByRole('option', { name: 'monitoring systems' })).toBeInTheDocument() // liste officielle
    expect(screen.getByLabelText(/2\.9 Activation of business continuity plan/)).toHaveValue('true')
    expect(screen.getAllByText(/Valeur reprise de l’incident : Banque Exemple/).length).toBeGreaterThan(0)
    fireEvent.change(discovery, { target: { value: 'internal audit' } })
    fireEvent.click(screen.getByLabelText('1.4 credit institution'))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les compléments' }))
    await waitFor(() => expect(calls('PUT')).toHaveLength(1))
    expect(JSON.parse(calls('PUT')[0][1].body).declaration).toMatchObject({ '2.7': 'internal audit', '2.9': 'true', '1.4': ['credit institution'] })
    expect(await screen.findByRole('status')).toHaveTextContent('Compléments enregistrés')
  })
  it('export Excel proposé à côté du JSON pour DORA et pour chaque phase de régime', () => {
    render(<DeclarationModal {...props()} />)
    expect(screen.getByRole('link', { name: /Exporter en Excel — Rapport final/ })).toHaveAttribute('href', '/api/incidents/i1/declaration?regime=DORA&stage=FINAL&format=xlsx&lang=fr&download=1')
    const nis2 = screen.getByRole('region', { name: /NIS2/ })
    expect(within(nis2).getAllByRole('link', { name: 'Exporter en Excel' })[0]).toHaveAttribute('href', '/api/incidents/i1/declaration?regime=NIS2&phase=ALERTE_PRECOCE&format=xlsx&lang=fr&download=1')
  })
  it('ajouter un régulateur activé dans la configuration : ajouté aux régimes de l’incident (attributs.regimes)', async () => {
    render(<DeclarationModal {...props()} />)
    const select = screen.getByLabelText('Ajouter un régulateur ou une autorité')
    expect(within(select).queryByRole('option', { name: /NIS2 —/ })).not.toBeInTheDocument() // déjà applicable
    fireEvent.change(select, { target: { value: 'CRA_14' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1))
    expect(JSON.parse(calls('PATCH')[0][1].body)).toEqual({ attributs: { significatif: true, regimes: ['CRA_14'] } })
  })
  it('lecture seule : aucune case, aucun export, aucun ajout', () => {
    render(<DeclarationModal {...props({ canQualify: false })} />)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0); expect(screen.queryAllByRole('link', { name: /Exporter/ })).toHaveLength(0); expect(screen.queryByLabelText('Ajouter un régulateur ou une autorité')).not.toBeInTheDocument()
  })
  it('incident type : suggère les obligations activées dans la configuration (CRA pour une vulnérabilité exploitée), rappelle l’évaluation DORA, ajout en un clic', async () => {
    render(<DeclarationModal {...props({ incident: { ...incident, catalogueKey: 'cyber.vulnerability-exploited' } })} />)
    const box = screen.getByRole('region', { name: 'Obligations à examiner pour ce type d’incident' })
    expect(box).toHaveTextContent('Incident lié aux TIC : évaluer la classification DORA')
    expect(within(box).queryByRole('button', { name: /NIS2/ })).not.toBeInTheDocument() // déjà applicable
    fireEvent.click(within(box).getByRole('button', { name: /CRA — Règlement/ }))
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1))
    expect(JSON.parse(calls('PATCH')[0][1].body).attributs.regimes).toEqual(['CRA_14'])
  })
  it('sans incident type : aucun encart de suggestion', () => {
    render(<DeclarationModal {...props()} />)
    expect(screen.queryByRole('region', { name: 'Obligations à examiner pour ce type d’incident' })).not.toBeInTheDocument()
  })

  it('régime RGPD art. 33 : formulaire des rubriques du § 3, enregistré avec les compléments ; absent pour un autre régime', async () => {
    const rgpd: DeclarationIncidentView = { ...incident, dora: null, horloges: [{ regime: 'RGPD_33', label: 'RGPD — notification à la CNIL', phases: [{ code: 'NOTIFICATION', label: 'Notification (72 h)', echeance: '2026-10-08T07:00:00.000Z', statut: 'A_FAIRE' as const, soumisLe: null, tardive: false }] }] }
    render(<DeclarationModal {...props({ incident: rgpd })} />)
    const sec = screen.getByRole('region', { name: /RGPD — notification à la CNIL/ })
    fireEvent.change(within(sec).getByLabelText(/Nature de la violation/), { target: { value: 'Envoi à un mauvais destinataire' } })
    fireEvent.change(within(sec).getByLabelText(/Nombre approximatif de personnes/), { target: { value: '40' } })
    fireEvent.click(within(sec).getByRole('button', { name: 'Enregistrer les compléments' }))
    await waitFor(() => expect(calls('PUT')).toHaveLength(1))
    expect(JSON.parse(String(calls('PUT')[0][1]!.body)).declaration).toMatchObject({ 'rgpd.nature': 'Envoi à un mauvais destinataire', 'rgpd.nbPersonnes': '40' })
  })
  it('pas de formulaire RGPD pour un régime autre que RGPD_33', () => {
    render(<DeclarationModal {...props()} />)
    expect(screen.queryByLabelText(/Nature de la violation/)).toBeNull()
  })
  it('R-INC-3 — NIS2 : rubriques de l’art. 23 § 4 par phase (libellés officiels), suggestion de l’incident en grisé, oui / non / inconnu, enregistrement', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => (!init?.method || init.method === 'GET') && String(url).endsWith('/declaration') ? ok({ declaration: {}, derived: { 'nis2.mesuresAttenuation': 'Restauration depuis sauvegarde' } }) : ok({}))
    render(<DeclarationModal {...props({ incident: { ...incident, dora: null } })} />)
    const sec = screen.getByRole('region', { name: /NIS2/ })
    await waitFor(() => expect(within(sec).getByLabelText('Mesures d’atténuation appliquées et en cours')).toHaveAttribute('placeholder', 'Restauration depuis sauvegarde'))
    expect(within(sec).getByText('Contenu — Rapport final')).toBeInTheDocument()
    fireEvent.change(within(sec).getByLabelText(/L’incident important est suspecté d’avoir été causé par des actes illicites ou malveillants/), { target: { value: 'OUI' } })
    fireEvent.change(within(sec).getByLabelText(/Indicateurs de compromission/), { target: { value: 'IP 203.0.113.7' } })
    fireEvent.click(within(sec).getByRole('button', { name: 'Enregistrer les rubriques NIS2' }))
    await waitFor(() => expect(calls('PUT')).toHaveLength(1))
    expect(JSON.parse(String(calls('PUT')[0][1]!.body)).declaration).toMatchObject({ 'nis2.malveillance': 'OUI', 'nis2.indicateursCompromission': 'IP 203.0.113.7' })
  })
})

// Recette n° 46 : incident pas (encore) classé majeur → lien vers l'évaluation DORA du registre (Réglementaire).
describe('DeclarationModal — lien vers l’évaluation DORA (n° 46)', () => {
  const nonMajeur = { ...incident, dora: { ...incident.dora!, classe: 'MINEUR' } }
  it('incident non majeur : lien « Évaluer la classification DORA » vers le registre', () => {
    render(<DeclarationModal {...props({ incident: nonMajeur, doraEvaluationHref: '/reglementaire?incident=i1' })} />)
    expect(screen.getByRole('link', { name: 'Évaluer la classification DORA' })).toHaveAttribute('href', '/reglementaire?incident=i1')
  })
  it('incident majeur : pas de lien', () => {
    render(<DeclarationModal {...props({ doraEvaluationHref: '/reglementaire?incident=i1' })} />)
    expect(screen.queryByRole('link', { name: 'Évaluer la classification DORA' })).toBeNull()
  })
  it('module réglementaire inactif (pas de lien fourni) : texte seul', () => {
    render(<DeclarationModal {...props({ incident: nonMajeur })} />)
    expect(screen.queryByRole('link', { name: 'Évaluer la classification DORA' })).toBeNull()
  })
})

describe('DeclarationModal — accessibilité clavier (audit UX 2026-12-15, B2)', () => {
  function Banc({ onClose = vi.fn() }: { onClose?: () => void }) {
    const [open, setOpen] = useState(false)
    return <>
      <button type="button" onClick={() => setOpen(true)}>Déclaration</button>
      <button type="button">Suppr.</button>
      {open && <DeclarationModal {...props({ onClose: () => { onClose(); setOpen(false) } })} />}
    </>
  }
  it('boîte modale nommée, focus initial dans la boîte, Tab ne sort jamais vers la page', async () => {
    const user = userEvent.setup()
    render(<Banc />)
    await user.click(screen.getByRole('button', { name: 'Déclaration' }))
    const dlg = screen.getByRole('dialog', { name: 'Déclaration réglementaire' })
    expect(dlg).toHaveAttribute('aria-modal', 'true')
    expect(dlg).toContainElement(document.activeElement as HTMLElement)
    for (let k = 0; k < 60; k++) {
      await user.tab()
      expect(dlg).toContainElement(document.activeElement as HTMLElement)
    }
    await user.tab({ shift: true })
    expect(dlg).toContainElement(document.activeElement as HTMLElement)
    expect(screen.getByRole('button', { name: 'Suppr.' })).not.toHaveFocus()
  })
  it('Échap ferme la boîte et le focus revient sur « Déclaration »', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Banc onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Déclaration' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Déclaration' })).toHaveFocus()
  })
})
