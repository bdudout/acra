// @vitest-environment jsdom
// BAL-KO-2 (recette 2026-12-16) : sur une analyse SOUMISE ou APPROUVÉE (ou sans droit d'édition), les ateliers 1 à 5
// sont réellement en lecture seule : aucun champ saisissable, aucun bouton d'ajout ou de choix actif — seuls les
// onglets restent utilisables pour consulter. Auparavant, la saisie s'écrivait à l'écran puis disparaissait.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/1' }))
vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))
import Atelier1 from '@/components/workshops/Atelier1'
import Atelier2 from '@/components/workshops/Atelier2'
import Atelier3 from '@/components/workshops/Atelier3'
import Atelier4 from '@/components/workshops/Atelier4'
import Atelier5 from '@/components/workshops/Atelier5'

const actif = (el: Element) => !(el as HTMLInputElement).disabled && !(el as HTMLInputElement).readOnly && !el.closest('fieldset[disabled]')
const decrire = (el: Element) => `${el.tagName.toLowerCase()}#${el.id || (el as HTMLInputElement).name || el.getAttribute('aria-label') || el.getAttribute('placeholder') || (el.textContent ?? '').trim().slice(0, 40)}`

/** Aucun champ saisissable ni bouton d'ajout actif dans la vue courante. */
function lectureSeule(container: HTMLElement) {
  const champs = [...container.querySelectorAll('input, textarea, select')].filter(actif)
  expect(champs.map(decrire)).toEqual([])
  const ajouts = [...container.querySelectorAll('button')].filter(b => actif(b) && /ajout|\+/i.test(b.textContent ?? ''))
  expect(ajouts.map(decrire)).toEqual([])
}
/** Ouvre l'onglet (resté actif : la consultation est permise), puis vérifie la vue. */
function onglet(container: HTMLElement, nom: RegExp) {
  const b = screen.getAllByRole('button', { name: nom })[0] // la barre d'onglets précède le contenu
  expect(actif(b)).toBe(true)
  fireEvent.click(b)
  lectureSeule(container)
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

describe('Ateliers en lecture seule (BAL-KO-2)', () => {
  it('Atelier 1 : zones de texte, profils de taille et ajouts désactivés sur les 5 onglets', () => {
    const { container } = render(<Atelier1 analyseId="an1" editable={false} analyse={{ revisionAtelier1: 0 }} initialData={{
      perimetre: 'Périmètre', missions: 'M', objectifsEtude: 'O',
      valeursMetier: [{ id: 'v1', nom: 'Paie', type: 'PROCESSUS', description: 'd', responsable: '' }],
      biensSupports: [{ id: 'b1', nom: 'Serveur', type: 'MATERIEL', description: 'd' }],
      evenementsRedoutes: [{ id: 'e1', nom: 'Fuite', valeurMetierId: 'v1', gravite: 2 }],
    }} />)
    lectureSeule(container)
    expect(actif(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a1.tailleTpeLabel)) }))).toBe(false)
    for (const tab of [fr.workshop.a1.tabVM, fr.workshop.a1.tabBS, fr.workshop.a1.tabER, fr.workshop.a1.tabSocle, fr.workshop.a1.tabScope]) {
      onglet(container, new RegExp(`\\d\\. ${esc(tab)}`))
    }
  })
  it('Atelier 2 : saisie et couples', () => {
    const { container } = render(<Atelier2 analyseId="an1" editable={false} analyse={{ revisionAtelier2: 0 }} initialData={{ sourcesRisque: [{ id: 's1', nom: 'Crime', categorie: 'CRIME_ORGANISE', objectifsVises: [] }] }} />)
    lectureSeule(container)
    onglet(container, new RegExp(esc(fr.workshop.a2.tabCouples)))
  })
  it('Atelier 3 : parties prenantes, scénarios et mesures (champs et boutons « Ajouter »)', () => {
    const { container } = render(<Atelier3 analyseId="an1" editable={false} analyse={{ revisionAtelier3: 0, sourcesRisque: [], evenementsRedoutes: [] }} initialData={{ partiesPrenantes: [{ id: 'p1', nom: 'Hébergeur', categorie: 'PRESTATAIRE' }], scenariosStrategiques: [] }} />)
    lectureSeule(container)
    onglet(container, new RegExp(esc(fr.workshop.a3.tabScen)))
    onglet(container, new RegExp(esc(fr.workshop.a3.ecoMeasLabel)))
  })
  it('Atelier 4 : scénarios opérationnels', () => {
    const { container } = render(<Atelier4 analyseId="an1" editable={false} analyse={{ revisionAtelier4: 0, scenariosStrategiques: [] }} initialData={{ scenariosOperationnels: [{ id: 'o1', nom: 'Hameçonnage', vraisemblance: 2, actions: [] }] }} />)
    lectureSeule(container)
  })
  it('Atelier 5 : risques et mesures', () => {
    const { container } = render(<Atelier5 analyseId="an1" editable={false} analyse={{ nom: 'RCA', secteur: '', revisionAtelier5: 0 }} initialData={{
      risques: [{ id: 'r1', nom: 'Risque', gravite: 2, vraisemblance: 2 }],
      mesures: [{ id: 'm1', nom: 'MFA', type: 'PREVENTIVE', statut: 'A_FAIRE', priorite: 1 }],
    }} />)
    lectureSeule(container)
    onglet(container, new RegExp(esc(fr.workshop.a5.tabMesures)))
  })
})

// FIN-KO-1 (rejeu final 2026-12-16) : en lecture seule, la NAVIGATION (« Suite → ») et le choix du référentiel à
// CONSULTER (atelier 5) restent utilisables ; ils échappent au `<fieldset disabled>` de la zone d'édition.
/** Contrôle réellement utilisable : un bouton natif non désactivé (y compris par un fieldset), ou un role=button hors formulaire. */
const utilisable = (el: Element) => el.tagName === 'BUTTON' ? actif(el) : el.getAttribute('role') === 'button' && el.getAttribute('aria-disabled') !== 'true'
describe('Navigation en lecture seule (FIN-KO-1)', () => {
  it('Atelier 1 : « Suite → » reste actif et change d\'onglet, les champs restent désactivés', () => {
    const { container } = render(<Atelier1 analyseId="an1" editable={false} analyse={{ revisionAtelier1: 0 }} initialData={{ perimetre: 'P', valeursMetier: [], biensSupports: [], evenementsRedoutes: [] }} />)
    const suite = screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a1.nextScopeBtn)) })
    expect(utilisable(suite)).toBe(true)
    fireEvent.click(suite)
    expect(utilisable(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a1.nextVMBtn)) }))).toBe(true)
    lectureSeule(container)
  })
  it('Atelier 1 : la navigation au clavier (Entrée) fonctionne aussi', () => {
    render(<Atelier1 analyseId="an1" editable={false} analyse={{ revisionAtelier1: 0 }} initialData={{ perimetre: 'P', valeursMetier: [], biensSupports: [], evenementsRedoutes: [] }} />)
    fireEvent.keyDown(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a1.nextScopeBtn)) }), { key: 'Enter' })
    expect(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a1.nextVMBtn)) })).toBeTruthy()
  })
  it('Atelier 3 : « Suite » des parties prenantes reste actif', () => {
    render(<Atelier3 analyseId="an1" editable={false} analyse={{ revisionAtelier3: 0, sourcesRisque: [], evenementsRedoutes: [] }} initialData={{ partiesPrenantes: [], scenariosStrategiques: [] }} />)
    expect(utilisable(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a3.ppNextBtn)) }))).toBe(true)
  })
  it('Atelier 2 : « Suite » vers les couples reste actif', () => {
    render(<Atelier2 analyseId="an1" editable={false} analyse={{ revisionAtelier2: 0 }} initialData={{ sourcesRisque: [] }} />)
    expect(utilisable(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a2.nextCouples)) }))).toBe(true)
  })
  it('Atelier 5 : « Mesures → », puis le choix d\'un autre référentiel à consulter reste actif ; les ajouts restent désactivés', () => {
    const { container } = render(<Atelier5 analyseId="an1" editable={false} analyse={{ nom: 'RCA', secteur: '', revisionAtelier5: 0 }} initialData={{ risques: [], mesures: [] }} />)
    const suite = screen.getByRole('button', { name: new RegExp(esc(`${fr.workshop.a5.mesuresTitle} →`)) })
    expect(utilisable(suite)).toBe(true)
    fireEvent.click(suite)
    const nist = screen.getAllByRole('button', { name: /NIST/ })[0]
    expect(utilisable(nist)).toBe(true)
    fireEvent.click(nist)
    expect(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a5.measRefHide)) })).toBeTruthy()
    lectureSeule(container)
    expect(utilisable(screen.getByRole('button', { name: new RegExp(esc(`${fr.workshop.a5.planTitle} →`)) }))).toBe(true)
  })
  it('En édition, les boutons de navigation restent des <button> natifs', () => {
    render(<Atelier1 analyseId="an1" editable={true} analyse={{ revisionAtelier1: 0 }} initialData={{ perimetre: 'P', valeursMetier: [], biensSupports: [], evenementsRedoutes: [] }} />)
    expect(screen.getByRole('button', { name: new RegExp(esc(fr.workshop.a1.nextScopeBtn)) }).tagName).toBe('BUTTON')
  })
})
