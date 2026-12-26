// /actions, « une action, une ligne » (R3, R4, R6) : origines regroupées, badge, export filtré, rattachement d'une
// ligne source, feuille de route par trimestre.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PlansActionsView from '@/components/PlansActionsView'
import { colonnesFeuilleRoute, lienExact } from '@/components/plans/plan-unique'
import type { ActionItem } from '@/lib/action-items'
import { fr } from '@/lib/i18n/fr'

const nav = vi.hoisted(() => ({ q: '', replace: vi.fn() }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => {
  let cache = { q: '', sp: new URLSearchParams() }
  return {
    useSearchParams: () => { if (cache.q !== nav.q) cache = { q: nav.q, sp: new URLSearchParams(nav.q) }; return cache.sp },
    useRouter: () => ({ replace: nav.replace, refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/actions',
  }
})
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }))

const l = fr.plansActions.liste, r = fr.plansActions.feuille, f = fr.plansActions.fiche
const it0 = (o: Record<string, unknown>) => ({
  id: 'x', source: 'PLAN_ACTION', origine: 'risque', sourceId: 'x', titre: 't', description: null, porteur: null, entite: null, entiteId: null,
  echeance: null, statut: 'A_FAIRE', priorite: 'MAJEUR', lien: '/x', riskItemId: null, planActionId: null, origines: [], ajustements: { total: 0, nouveaux: 0, proposes: 0 }, ...o,
})
const PLAN = it0({ id: 'PLAN_ACTION:p1', sourceId: 'p1', planActionId: 'p1', titre: 'Déploiement du MFA', lien: '/registre?item=r1', ajustements: { total: 3, nouveaux: 2, proposes: 0 },
  origines: [{ origine: 'risque', libelle: 'Rançongiciel', lien: '/registre?item=r1' }, { origine: 'conformite', libelle: 'A.5.17', lien: '/conformite/socle' }, { origine: 'incident', libelle: 'Compte piraté', lien: null }] })
const CONSTAT = it0({ echeance: '2026-11-30T00:00:00.000Z' as unknown as Date, id: 'AUDIT:c1', source: 'AUDIT', lienObjet: { type: 'AUDIT', targetId: 'c1' }, origine: 'audit', sourceId: 'c1', titre: 'Accès distants sans MFA', description: 'Constat de mars', lien: '/audit?mission=m1' })
let items: Record<string, unknown>[] = []
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const corps = init?.method ? {}
    : url.startsWith('/api/actions') ? { items, pagination: { page: 1, taille: 100, total: items.length, pages: 1 }, synthese: { total: items.length, faits: 0, enCours: 0, aFaire: 0, enRetard: 0, tauxAvancement: 0, orphelines: 0 }, valeurs: { origine: [], porteur: [], priorite: [], statut: [] }, axes: [] }
    : url.includes('/proches') ? { actions: [{ id: 'p1', titre: 'Déploiement du MFA', porteur: 'DSI', echeance: null, statut: 'EN_COURS', score: 1 }] }
    : url.endsWith('/plans-actions/p1') ? { plan: { id: 'p1', titre: 'Déploiement du MFA', description: null, porteur: 'DSI', echeance: null, priorite: 'MAJEUR', statut: 'EN_COURS', referenceInterne: null, identifiantsExternes: null, lienExterne: null, liens: [], ajustements: [] }, droits: { modifier: true, repondre: false } }
    : {}
  return { ok: true, status: 200, json: async () => corps }
})
beforeEach(() => { nav.q = ''; nav.replace.mockClear(); items = [PLAN, CONSTAT]; fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock) })
const table = () => within(screen.getByTestId('actions-desktop-table'))
const rendre = async (props: { orgId?: string; peutGerer?: boolean } = { orgId: 'o1', peutGerer: true }) => { render(<PlansActionsView {...props} />); await screen.findAllByText('Déploiement du MFA') }

describe('liste', () => {
  it('origine principale, « +2 » et détail au clic', async () => {
    await rendre()
    const plus = table().getByRole('button', { name: `+2 ${l.autresOrigines}` })
    expect(plus).toHaveTextContent('+2')
    expect(plus).toHaveAttribute('aria-expanded', 'false')
    expect(table().queryByText('A.5.17')).toBeNull()
    fireEvent.click(plus)
    expect(plus).toHaveAttribute('aria-expanded', 'true')
    expect(table().getByRole('link', { name: 'A.5.17' })).toHaveAttribute('href', '/conformite/socle')
    expect(table().queryByRole('link', { name: 'Compte piraté' })).toBeNull()
    expect(table().getByText('Compte piraté')).toBeInTheDocument()
  })

  it('badge « 2 nouveaux »', async () => {
    await rendre()
    expect(table().getByText('2 nouveaux')).toBeInTheDocument()
  })

  it('ouvrir la fiche d’une action', async () => {
    await rendre()
    const bouton = table().getByRole('button', { name: `${f.ouvrir} : Déploiement du MFA` })
    bouton.focus(); fireEvent.click(bouton)
    expect(await screen.findByRole('heading', { level: 2, name: 'Déploiement du MFA' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/organizations/o1/plans-actions/p1')).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(bouton).toHaveFocus()
  })

  it('constat qui m’est confié, traité par l’action d’une autre personne : renvoi vers sa fiche, pas de rattachement', async () => {
    items = [{ ...CONSTAT, lienObjet: null, couvertePar: { planActionId: 'p1', titre: 'Déploiement du MFA' } }]
    render(<PlansActionsView orgId="o1" peutGerer />)
    await screen.findAllByText(CONSTAT.titre)
    expect(table().queryByRole('button', { name: `${l.rattacher} : ${CONSTAT.titre}` })).toBeNull()
    fireEvent.click(table().getByRole('button', { name: l.traiteePar.replace('{titre}', 'Déploiement du MFA') }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Déploiement du MFA' })).toBeInTheDocument()
  })

  it('exporter reprend les filtres de l’URL, sans la page ni la présentation', async () => {
    nav.q = 'origine=risque&statut=EN_RETARD&page=3&taille=25&vue=liste&q=mfa'
    await rendre()
    const href = screen.getByRole('link', { name: new RegExp(l.exporter) }).getAttribute('href')!
    expect(href.startsWith('/api/actions/export?')).toBe(true)
    const sp = new URLSearchParams(href.split('?')[1])
    expect([sp.get('origine'), sp.get('statut'), sp.get('q')]).toEqual(['risque', 'EN_RETARD', 'mfa'])
    expect(['page', 'taille', 'vue'].some(k => sp.has(k))).toBe(false)
  })

  it('rattacher un constat à une action : lien exact', async () => {
    await rendre()
    fireEvent.click(table().getByRole('button', { name: `${l.rattacher} : ${CONSTAT.titre}` }))
    const boite = within(await screen.findByRole('dialog'))
    expect(boite.getByLabelText(l.rechercher)).toHaveValue(CONSTAT.titre)
    const valider = boite.getByRole('button', { name: l.rattacherBouton })
    expect(valider).toBeDisabled()
    fireEvent.click(await boite.findByRole('button', { name: /Compléter/ }, { timeout: 2000 }))
    fireEvent.click(valider)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const post = fetchMock.mock.calls.find(c => c[1]?.method === 'POST')!
    expect(post[0]).toBe('/api/organizations/o1/plans-actions/p1/ajustements')
    expect(JSON.parse(String(post[1]!.body))).toEqual({ intitule: CONSTAT.titre, motif: 'Constat de mars', echeanceSouhaitee: '2026-11-30', lien: { type: 'AUDIT', targetId: 'c1', label: CONSTAT.titre } })
  })

  it('sans droit de gestion ou sans organisation active : pas de rattachement', async () => {
    await rendre({ orgId: 'o1' })
    expect(screen.queryByRole('button', { name: new RegExp(l.rattacher) })).toBeNull()
  })
})

describe('lienExact (§7)', () => {
  const de = (o: Record<string, unknown>) => lienExact(it0(o) as unknown as ActionItem)
  it('reprend le lien fourni par l’API, avec le titre comme libellé', () => {
    expect(de({ source: 'AUDIT', sourceId: 'c1', titre: 'T', lienObjet: { type: 'AUDIT', targetId: 'c1' } })).toEqual({ type: 'AUDIT', targetId: 'c1', label: 'T' })
    expect(de({ source: 'CONTROLE', sourceId: 'e1', titre: 'T', lienObjet: { type: 'CONTROLE', targetId: 'k1', ref: 'e1' } })).toEqual({ type: 'CONTROLE', targetId: 'k1', ref: 'e1', label: 'T' })
    expect(de({ source: 'MESURE', sourceId: 'm1', titre: 'T', lienObjet: { type: 'ANALYSE', targetId: 'a1', ref: 'm1' } })).toEqual({ type: 'ANALYSE', targetId: 'a1', ref: 'm1', label: 'T' })
  })
  it('sans lien fourni : aucun lien inventé', () => {
    expect(de({ source: 'AUDIT', sourceId: 'c1', lienObjet: null })).toBeNull()
    expect(de({ source: 'CONTROLE', sourceId: 'e1' })).toBeNull()
  })
})

describe('feuille de route', () => {
  it('replie les filtres pour laisser la place aux trimestres ; un clic les ouvre', async () => {
    nav.q = 'vue=feuille'
    render(<PlansActionsView />)
    const bouton = await screen.findByRole('button', { name: fr.filtres.title })
    const panneau = document.getElementById(bouton.getAttribute('aria-controls')!)!
    expect(panneau).toHaveClass('hidden')
    fireEvent.click(bouton)
    expect(panneau).not.toHaveClass('hidden')
  })
  const now = new Date('2026-12-26T10:00:00Z')
  const a = (id: string, echeance: string | null, statut = 'A_FAIRE') => it0({ id, titre: id, echeance: echeance ? new Date(echeance) : null, statut }) as unknown as ActionItem

  it('en retard d’abord, puis les trimestres sans trou, puis sans échéance', () => {
    const cols = colonnesFeuilleRoute([a('retard', '2026-05-01'), a('fait', '2026-11-01', 'FAIT'), a('t2', '2027-05-02'), a('sans', null)], now)
    expect(cols.map(c => c.cle)).toEqual(['retard', '2026-T4', '2027-T1', '2027-T2', 'sans'])
    expect(cols.map(c => c.items.map(i => i.id))).toEqual([['retard'], ['fait'], [], ['t2'], ['sans']])
  })
  it('une échéance trop lointaine ou trop ancienne reste visible, à part', () => {
    const cols = colonnesFeuilleRoute([a('loin', '2040-01-01'), a('vieux', '2015-01-01', 'FAIT'), a('t', '2027-01-02')], now)
    expect(cols.at(-1)!.cle).toBe('autres')
    expect(cols.at(-1)!.items.map(i => i.id).sort()).toEqual(['loin', 'vieux'])
    expect(cols.length).toBeLessThanOrEqual(17)
  })
  it('aucune action : aucune colonne', () => expect(colonnesFeuilleRoute([], now)).toEqual([]))

  it('bascule dans l’URL, filtres conservés', async () => {
    nav.q = 'origine=risque'
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: r.feuille }))
    expect(nav.replace).toHaveBeenLastCalledWith('/actions?origine=risque&vue=feuille', { scroll: false })
  })

  it('affiche les colonnes avec les mêmes filtres, et ouvre la fiche', async () => {
    nav.q = 'vue=feuille&origine=risque&page=2'
    items = [{ ...PLAN, echeance: '2020-01-01T00:00:00.000Z' }]
    await rendre()
    expect(screen.queryByTestId('actions-desktop-table')).toBeNull()
    const appel = fetchMock.mock.calls.map(c => c[0]).find(u => u.includes('taille=100'))!
    const sp = new URLSearchParams(appel.split('?')[1])
    expect([sp.get('origine'), sp.get('page'), sp.get('vue')]).toEqual(['risque', '1', null])
    const colonne = within(screen.getByRole('heading', { name: new RegExp(r.enRetard) }).closest('section')!)
    fireEvent.click(colonne.getByRole('button', { name: /Déploiement du MFA/ }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})
