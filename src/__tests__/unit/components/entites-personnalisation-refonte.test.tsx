// Refonte 2026-12-26, vues 46 (/configuration/entites) et 47 (/configuration/personnalisation) : chaque action reste présente avec
// ses droits, les commandes portent leur nom à l'écran, et l'enregistrement global envoie aussi les blocs repliés.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'
import EntitesRolesManager from '@/components/EntitesRolesManager'
import ReferentielEntites from '@/components/ReferentielEntites'
import EntitySyncManager from '@/components/EntitySyncManager'
import PersonnalisationManager from '@/components/PersonnalisationManager'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', reloadVocabulaire: vi.fn() }) }
})
const r = fr.entites.referentiel
const p = fr.personnalisation
const zero = { risques: 0, incidents: 0, conformites: 0, plansAction: 0, traitementsConformite: 0, mesures: 0, enfants: 0 }
const E = (o: Record<string, unknown>) => ({ type: 'SERVICE', alias: [], codeExterne: null, parentId: null, organisationLieeId: null, source: 'MANUEL', valideDu: null, valideAu: null, _count: zero, ...o })
let reponses: Record<string, unknown>
const fetchMock = vi.fn(async (u: string, init?: RequestInit) => new Response(JSON.stringify(init?.method === 'PUT' ? {} : reponses[String(u)] ?? {}), { status: 200 }))
beforeEach(() => {
  fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock)
  reponses = {
    '/api/referentiel-entites': { peutModifier: true, sourceVerite: 'ACRA', organisations: [], entites: [E({ id: 'a', nom: 'Achats' }), E({ id: 'b', nom: 'Ancien', valideAu: '2025-01-01T00:00:00.000Z' })] },
    '/api/organizations/o1/entites': { entites: [{ id: 'o1', nom: 'Groupe', parentId: null, actif: true, depth: 0, isRoot: true, membres: 1, analyses: 0 }] },
    '/api/organizations/o1/entites/o1/membres': { members: [{ id: 'm1', role: 'RSSI', scope: 'NODE', user: { id: 'u', name: 'Alice', email: 'alice@x.fr' } }] },
    '/api/personnalisation': { canEdit: true, vocabulaire: { incident: { '*': 'Événements' } }, champs: {} },
  }
})

describe('46 — entités', () => {
  it('le titre précède l’aide « petite structure », et la page n’a qu’un titre de premier niveau', () => {
    const s = readFileSync('src/app/configuration/entites/page.tsx', 'utf8')
    expect(s.indexOf('<EnTetePage')).toBeGreaterThan(-1)
    expect(s.indexOf('<EnTetePage')).toBeLessThan(s.indexOf('<PetiteStructureGuide'))
    expect(readFileSync('src/components/EntitesRolesManager.tsx', 'utf8')).not.toContain('<h1')
  })
  it('référentiel : commandes nommées à l’écran, selon l’état de l’entité', async () => {
    render(<ReferentielEntites />)
    const ligne = (await screen.findByText('Achats')).closest('li')!
    for (const nom of [r.modifier, r.reorganisation.ouvrir, r.clore, r.supprimer]) {
      const b = within(ligne).getByRole('button', { name: `${nom} Achats` })
      expect(b, nom).toHaveTextContent(nom)
    }
    fireEvent.click(screen.getByLabelText(r.afficherCloses))
    const close = screen.getByText('Ancien').closest('li')!
    expect(within(close).getByRole('button', { name: `${r.rouvrir} Ancien` })).toHaveTextContent(r.rouvrir)
    expect(within(close).queryByRole('button', { name: `${r.clore} Ancien` })).toBeNull()
    for (const nom of [r.ajouter, r.import.importer, r.rapprochement.ouvrir]) expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
  })
  it('référentiel sans droit : aucune commande', async () => {
    reponses['/api/referentiel-entites'] = { ...(reponses['/api/referentiel-entites'] as object), peutModifier: false }
    render(<ReferentielEntites />)
    await screen.findByText('Achats')
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
  it('membres : retirer nomme la personne ; ajouter, rôle et portée présents', async () => {
    render(<EntitesRolesManager orgId="o1" />)
    fireEvent.click(await screen.findByRole('button', { name: /Groupe/ }))
    expect(await screen.findByRole('button', { name: `${fr.entites.remove} Alice` })).toHaveTextContent(fr.entites.remove)
    expect(screen.getByRole('button', { name: fr.entites.addMember })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: fr.entites.roleLabel })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: fr.entites.scopeLabel })).toBeInTheDocument()
  })
  it('synchronisation : repliée sur la page, contenu monté', async () => {
    render(<EntitySyncManager orgId="o1" ouvertParDefaut={false} />)
    expect(screen.getByRole('button', { name: fr.entites.syncTitle })).toHaveAttribute('aria-expanded', 'false')
    for (const nom of [fr.entites.syncSave, fr.entites.syncPreview]) expect(screen.getByRole('button', { name: nom, hidden: true })).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })
})

describe('47 — personnalisation', () => {
  it('un seul message quand aucun champ n’est défini ; ajouter reste visible pour chaque module', async () => {
    render(<PersonnalisationManager />)
    expect(await screen.findAllByText(p.champs.vide)).toHaveLength(1)
    for (const m of Object.values(p.champs.modules)) expect(screen.getByRole('button', { name: `${p.champs.add} — ${m}` })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: `${p.champs.add} — ${p.champs.modules.incident}` }))
    expect(screen.queryByText(p.champs.vide)).toBeNull()
  })
  it('vocabulaire replié avec le libellé en vigueur ; l’enregistrement global envoie les saisies des blocs refermés', async () => {
    const { container } = render(<PersonnalisationManager />)
    const bloc = await screen.findByRole('button', { name: p.vocabulaire.terms.incident })
    expect(bloc).toHaveAttribute('aria-expanded', 'false')
    expect(bloc.closest('section')).toHaveTextContent('Événements')
    expect(container.querySelector('details')).toBeNull()
    const kri = screen.getByRole('button', { name: p.vocabulaire.terms.kri })
    fireEvent.click(kri)
    fireEvent.change(screen.getByLabelText(`${p.vocabulaire.terms.kri} — FR`), { target: { value: 'Indicateurs' } })
    fireEvent.click(kri)
    expect(kri).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', { name: p.save }))
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[1]?.method === 'PUT')).toBe(true))
    const corps = JSON.parse(String(fetchMock.mock.calls.find(c => c[1]?.method === 'PUT')![1]!.body))
    expect(corps.vocabulaire).toEqual({ incident: { '*': 'Événements' }, kri: { fr: 'Indicateurs' } })
  })
  it('rôles autorisés d’un champ : libellés traduits, pas de code', async () => {
    render(<PersonnalisationManager />)
    fireEvent.click(await screen.findByRole('button', { name: `${p.champs.add} — ${p.champs.modules.incident}` }))
    const liste = screen.getByRole('listbox', { name: p.champs.roles })
    expect(within(liste).getByRole('option', { name: fr.roles.RISK_MANAGER })).toHaveValue('RISK_MANAGER')
    expect(within(liste).queryByRole('option', { name: 'RISK_MANAGER' })).toBeNull()
  })
})
