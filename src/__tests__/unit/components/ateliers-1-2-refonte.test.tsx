// @vitest-environment jsdom
// Refonte visuelle, ateliers 1 et 2 (07, 56-59, 08, 60) : saisies avant exemples, aide au démarrage ouverte sur une
// liste vide, fiches repliées sans perte de saisie, et chaque action du champ « keep » toujours présente.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/1' }))
beforeEach(() => { window.scrollTo = vi.fn(); vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))) })
import Atelier1 from '@/components/workshops/Atelier1'
import Atelier2 from '@/components/workshops/Atelier2'

const a1 = fr.workshop.a1, a2 = fr.workshop.a2
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const onglet = (n: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^\\d\\. ${esc(n)}`) }))
const avant = (x: Element, y: Element) => expect(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
const rempli = {
  perimetre: 'Périmètre long', missions: 'M', objectifsEtude: 'O',
  valeursMetier: [
    { id: 'v1', nom: 'Paie', type: 'PROCESSUS', description: 'd', responsable: 'DRH', classification: 'DR', disponibilite: 4, integrite: 3, confidentialite: 2, tracabilite: 1 },
    { id: 'v2', nom: 'Clients', type: 'INFORMATION', description: '', responsable: '' },
  ],
  biensSupports: [{ id: 'b1', nom: 'Serveur', type: 'MATERIEL', description: 'd', valeurMetierIds: ['v1'] }],
  evenementsRedoutes: [
    { id: 'e1', description: 'Fuite', valeurMetierId: 'v1', gravite: 4, impacts: 'Texte long', categoriesImpacts: ['humain'] },
    { id: 'e2', description: 'Panne', valeurMetierId: 'v2', gravite: 2, impacts: '' },
  ],
  referentiels: [{ nom: 'DORA', ecarts: 'Registre', etatApplication: 'PARTIEL' }],
}
const atelier1 = (initialData: unknown, props = {}) => render(<Atelier1 analyseId="an1" analyse={{ revisionAtelier1: 0 }} initialData={initialData} {...props} />)

describe('atelier 1 — exemples et saisies', () => {
  it.each([[a1.tabVM, a1.vmListTitle, a1.vmExamplesTitle], [a1.tabBS, a1.bsListTitle, a1.bsExamplesTitle], [a1.tabER, a1.erListTitle, a1.erExamplesTitle]])(
    '%s : liste avant les exemples, repliés quand la liste est remplie, ouverts sur une liste vide', (tab, liste, exemples) => {
      const { unmount } = atelier1(rempli)
      onglet(tab)
      avant(screen.getByRole('heading', { name: new RegExp(`^${esc(liste)} \\(`) }), screen.getByRole('button', { name: exemples, expanded: false }))
      unmount()
      atelier1({})
      onglet(tab)
      expect(screen.getByRole('button', { name: exemples, expanded: true })).toBeInTheDocument()
    })
  it('ajouter un exemple ne referme pas la bibliothèque', () => {
    atelier1({})
    onglet(a1.tabVM)
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(esc(a1.vmExamples[0].nom)) })[0])
    expect(screen.getByRole('button', { name: a1.vmExamplesTitle, expanded: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: `${a1.vmListTitle} (1)` })).toBeInTheDocument()
  })
})

describe('atelier 1 — keep', () => {
  it('07 : profil, missions, périmètre, objectifs, cinq onglets, suite', () => {
    atelier1(rempli)
    for (const l of [a1.tailleStandardLabel, a1.tailleTpeLabel, a1.taillePmeLabel, a1.tailleEtiLabel]) expect(screen.getByRole('button', { name: new RegExp(esc(l)) })).toBeEnabled()
    for (const l of [a1.missionsTitle, a1.scopeTitle, a1.objectivesTitle]) expect(screen.getByRole('textbox', { name: l })).toBeEnabled()
    expect(screen.getAllByRole('button', { name: /^\d\. / })).toHaveLength(5)
    expect(screen.getByRole('button', { name: a1.nextScopeBtn })).toBeEnabled()
  })
  it('56 : une seule fiche dépliée, saisies conservées, besoins nommés, suppression confirmée', () => {
    atelier1(rempli)
    onglet(a1.tabVM)
    expect(screen.getByRole('button', { name: a1.vmAddBtn })).toBeEnabled()
    const paie = screen.getByRole('button', { name: /^Paie/, expanded: false })
    expect(paie).toHaveTextContent(`${a1.vmDictD} 4`)
    fireEvent.click(paie)
    fireEvent.change(document.getElementById('vm-owner-v1')!, { target: { value: 'Direction RH' } })
    for (const l of [a1.vmNamePh, fr.workshop.typeLabel, fr.workshop.descLabel, a1.vmOwnerPh, a1.classificationLabel, a1.vmDictD, a1.vmDictI, a1.vmDictC, a1.vmDictT]) expect(screen.getByLabelText(l, { selector: '[id$="-v1"]' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /^Clients/, expanded: false }))
    expect(screen.getByRole('button', { name: /^Paie/, expanded: false })).toHaveTextContent('Direction RH')
    expect(document.getElementById('vm-owner-v1')).toHaveValue('Direction RH')
    fireEvent.click(screen.getByRole('button', { name: `${fr.workshop.deleteBtn} : Paie` }))
    expect(screen.getByRole('button', { name: /^Paie/ })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button').find(b => /supprimer/i.test(b.textContent ?? ''))!)
    expect(screen.queryByRole('button', { name: /^Paie/ })).toBeNull()
  })
  it('57 : familles nommées sans couleur, association aux valeurs métier', () => {
    atelier1(rempli)
    onglet(a1.tabBS)
    expect(screen.getByRole('button', { name: a1.bsAddManual })).toBeEnabled()
    const lien = screen.getByRole('button', { name: /Clients/ })
    expect(lien).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(lien)
    expect(screen.getByRole('button', { name: /Clients/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: `${fr.workshop.deleteBtn} : Serveur` })).toBeEnabled()
  })
  it('58 : résumé avec gravité, impacts sur plusieurs lignes, catégories et valeur métier', () => {
    atelier1(rempli)
    onglet(a1.tabER)
    const fuite = screen.getByRole('button', { name: /^Fuite/, expanded: false })
    expect(fuite).toHaveTextContent('G4')
    expect(fuite).toHaveTextContent('Paie')
    fireEvent.click(fuite)
    expect(document.getElementById('er-impacts-e1')!.tagName).toBe('TEXTAREA')
    expect(document.getElementById('er-impacts-e1')).toHaveValue('Texte long')
    expect(document.getElementById('er-vm-e1')).toHaveValue('v1')
    expect(document.getElementById('er-grav-e1')).toHaveValue('4')
    expect(screen.getAllByRole('button', { name: new RegExp(esc(a1.impactCats.humain.label)), pressed: true })).toHaveLength(1)
    expect(screen.getByRole('button', { name: `${fr.workshop.deleteBtn} : Fuite` })).toBeEnabled()
    expect(screen.getByRole('button', { name: a1.erAddBtn })).toBeEnabled()
  })
  it('58 : un événement ajouté à la main s’ouvre', () => {
    atelier1(rempli)
    onglet(a1.tabER)
    fireEvent.click(screen.getByRole('button', { name: a1.erAddBtn }))
    expect(screen.getByRole('button', { name: new RegExp(`^${esc(a1.erDescPh)}`), expanded: true })).toBeInTheDocument()
  })
  it('59 : référentiel principal, référentiels applicables, état, écarts, enregistrement', () => {
    atelier1(rempli)
    onglet(a1.tabSocle)
    expect(screen.getByRole('button', { name: /ISO\/IEC 27001/, pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: a1.socleEtat.PARTIEL })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: a1.socleEtat.APPLIQUE }))
    expect(screen.getByRole('button', { name: a1.socleEtat.APPLIQUE })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('textbox', { name: `${a1.socleGapPh} DORA` })).toHaveValue('Registre')
    expect(screen.getByRole('button', { name: fr.workshop.saveNext })).toBeEnabled()
  })
  it('lecture seule : les fiches se déplient, rien ne s’ajoute ni ne se supprime', () => {
    atelier1(rempli, { editable: false })
    onglet(a1.tabVM)
    fireEvent.click(screen.getByRole('button', { name: /^Paie/, expanded: false }))
    expect(document.getElementById('vm-nom-v1')).toBeDisabled()
    expect(screen.getByRole('button', { name: a1.vmAddBtn })).toBeDisabled()
    expect(screen.getByRole('button', { name: `${fr.workshop.deleteBtn} : Paie` })).toBeDisabled()
  })
})

const source = (id: string, nom: string, retenu = true) => ({ id, nom, categorie: 'CYBERCRIMINEL', description: '', motivation: '', ressources: '', activite: '', motivationScore: 4, ressourcesScore: 2, activiteScore: 3, pertinence: 3, retenu, objectifsVises: [{ id: `o-${id}`, nom: 'Extorsion', priorite: 'P1' }] })
const atelier2 = (sourcesRisque: unknown[], props = {}) => render(<Atelier2 analyseId="an1" analyse={{ revisionAtelier2: 0 }} initialData={{ sourcesRisque }} {...props} />)

describe('atelier 2', () => {
  it('08 : sources avant exemples, nombre retenu expliqué, source écartée lisible', () => {
    atelier2([source('s1', 'Gang'), source('s2', 'Interne', false)])
    avant(screen.getByRole('heading', { name: `${a2.srTitle} (2)` }), screen.getByRole('button', { name: a2.srExTitle, expanded: false }))
    expect(screen.getByText(`${a2.statRetained} : 1`)).toBeInTheDocument()
    expect(screen.getByText(fr.workshop.notRetained)).toBeInTheDocument()
    expect(document.querySelector('.opacity-60')).toBeNull()
    expect(screen.getByRole('button', { name: a2.srAddCustomBtn })).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: new RegExp('Interne') }))
    expect(screen.getByText(`${a2.statRetained} : 2`)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Gang/, expanded: false }))
    expect(screen.getAllByRole('slider')).toHaveLength(3)
    expect(screen.getByRole('button', { name: a2.ovAddBtn })).toBeEnabled()
    expect(screen.getByRole('button', { name: `${fr.delete} : Gang` })).toBeEnabled()
  })
  it('08 : liste vide, exemples ouverts', () => {
    atelier2([])
    expect(screen.getByRole('button', { name: a2.srExTitle, expanded: true })).toBeInTheDocument()
  })
  it('60 : radar aux repères nommés, liste équivalente, tableau aux en-têtes entiers, résumé', () => {
    const { container } = atelier2([source('s1', 'Gang')])
    fireEvent.click(screen.getByRole('button', { name: a2.tabCouples }))
    const reperes = [...container.querySelectorAll('svg text')].map(x => x.textContent)
    expect(reperes).toContain(`${a2.thPert} ${a2.radarPert1}`)
    expect(container.querySelector('ol')).toHaveTextContent(/Gang.*Extorsion.*Pertinence 3\/4/)
    for (const h of [a2.motivLabel, a2.resLabel, a2.actLabel, a2.thPert, a2.thOV]) expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByText(/P1/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`${esc(a2.summaryLabel)} :`))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.workshop.saveNext })).toBeEnabled()
  })
})
