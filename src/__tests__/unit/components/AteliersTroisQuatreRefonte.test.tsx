// @vitest-environment jsdom
// Refonte visuelle, vues 09, 61, 62 (atelier 3) et 10, 63 (atelier 4) : les saisies passent avant les exemples, rien ne
// disparaît (champ « keep » du kit), les replis restent utilisables en lecture seule et les liens profonds ouvrent la fiche.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/3' }))
import Atelier3 from '@/components/workshops/Atelier3'
import Atelier4 from '@/components/workshops/Atelier4'
import EcosystemRadar from '@/components/EcosystemRadar'

beforeAll(() => { Element.prototype.scrollIntoView = vi.fn() })
beforeEach(() => {
  window.location.hash = ''
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))
})

const a3 = fr.workshop.a3
const a4 = fr.workshop.a4
const esc = (s: string) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
const bouton = (nom: string) => screen.getByRole('button', { name: esc(nom) })
const onglet = (nom: string) => fireEvent.click(screen.getAllByRole('button', { name: esc(nom) })[0])
/** `a` précède `b` dans le document. */
const avant = (a: Element, b: Element) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

const PP = { id: 'p1', nom: 'Hébergeur de la plateforme de paiement en ligne', type: 'PRESTATAIRE', cle: 'k1', dependance: 4, penetration: 4, maturite: 3, confiance: 3, critique: true }
const SS = { id: 's1', nom: 'Rebond par le prestataire', coupleLabel: 'Groupe cybercriminel organisé → Interruption des services', retenu: true, vraisemblance: 3, gravite: 4, niveauRisque: 12, mesuresEcosysteme: [] as object[] }
const monter3 = (p: { parties?: object[]; scenarios?: object[]; editable?: boolean; analyse?: object } = {}) =>
  render(<Atelier3 analyseId="an1" editable={p.editable ?? true} analyse={{ sourcesRisque: [], ...p.analyse }} initialData={{ partiesPrenantes: p.parties ?? [], scenariosStrategiques: p.scenarios ?? [] }} />)

describe('09 — parties prenantes', () => {
  it('liste vide : exemples ouverts, ajout manuel visible ; un exemple choisi ne referme pas les autres', () => {
    monter3()
    const ex = bouton(a3.ecoExTitle)
    expect(ex).toHaveAttribute('aria-expanded', 'true')
    expect(bouton(a3.ppAddManual)).toBeVisible()
    const exemple = within(document.getElementById(ex.getAttribute('aria-controls')!)!).getAllByRole('button')[0]
    fireEvent.click(exemple)
    expect(bouton(a3.ecoExTitle)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('heading', { name: `${a3.ppEvalTitle} (1)` })).toBeVisible()
  })
  it('liste remplie : fiches avant les exemples, exemples repliés mais montés, fiche en accordéon', () => {
    monter3({ parties: [PP] })
    const fiche = screen.getByRole('button', { name: esc(PP.nom), expanded: false })
    const ex = bouton(a3.ecoExTitle)
    expect(ex).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById(ex.getAttribute('aria-controls')!)).not.toBeVisible()
    avant(fiche, ex)
    // Niveau dans une colonne à part, hors du nom.
    expect(within(document.getElementById('pp-p1')!).getAllByText(a3.zoneLabels.controle)[0]).toBeVisible()
    fireEvent.click(fiche)
    for (const nom of [a3.ppDependanceLabel, a3.ppPenetrationLabel, a3.ppMaturiteLabel, a3.ppConfianceLabel]) expect(screen.getByRole('slider', { name: nom })).toBeVisible()
    expect(screen.getByRole('textbox', { name: a3.ppNomCourtPlaceholder })).toBeVisible()
    expect(screen.getByRole('checkbox', { name: esc(a3.ppCritiqueLabel) })).toBeChecked()
    expect(bouton(a3.addConnexe)).toBeVisible()
  })
  it('garde le radar, ses exports et les trois zones', () => {
    monter3({ parties: [PP] })
    for (const n of [a3.radar.exportPng, a3.radar.exportSvg]) expect(bouton(n)).toBeVisible()
    for (const z of [a3.zoneDangerTitle, a3.zoneControleTitle, a3.zoneVeilleTitle]) expect(screen.getByText(z)).toBeVisible()
  })
  it('ajouter une partie prenante connexe ouvre sa fiche, au rang 2', () => {
    monter3({ parties: [PP] })
    fireEvent.click(screen.getByRole('button', { name: esc(PP.nom), expanded: false }))
    fireEvent.click(bouton(a3.addConnexe))
    expect(screen.getAllByRole('combobox', { name: fr.workshop.nameLabel }).filter(e => (e as HTMLInputElement).value === '')).toHaveLength(1)
    expect(screen.getAllByText(`${a3.rangBadge} 2`).length).toBeGreaterThan(0)
  })
  it('le lien profond #pp-<id> ouvre la fiche', () => {
    vi.useFakeTimers()
    try {
      window.location.hash = '#pp-p1'
      monter3({ parties: [PP] })
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.getByRole('button', { name: esc(PP.nom), expanded: true })).toBeVisible()
    } finally { vi.useRealTimers() }
  })
  it('lecture seule : la fiche et les exemples se consultent, aucun champ actif', () => {
    const { container } = monter3({ parties: [PP], editable: false })
    fireEvent.click(screen.getByRole('button', { name: esc(PP.nom), expanded: false }))
    expect(screen.getByRole('slider', { name: a3.ppDependanceLabel })).toBeVisible()
    expect(screen.getByRole('slider', { name: a3.ppDependanceLabel })).toBeDisabled()
    fireEvent.click(bouton(a3.ecoExTitle))
    expect(bouton(a3.ecoExTitle)).toHaveAttribute('aria-expanded', 'true')
    for (const b of container.querySelectorAll('fieldset button')) expect(b).toBeDisabled()
  })
})

describe('61 — scénarios stratégiques', () => {
  it('scénarios avant les propositions ; propositions repliées quand la liste est remplie, ouvertes sinon', () => {
    const { unmount } = monter3({ scenarios: [SS] })
    onglet(a3.tabScen)
    const s = screen.getByRole('button', { name: esc(SS.nom), expanded: false })
    expect(bouton(a3.scenExTitle)).toHaveAttribute('aria-expanded', 'false')
    avant(s, bouton(a3.scenExTitle))
    unmount()
    monter3(); onglet(a3.tabScen)
    expect(bouton(a3.scenExTitle)).toHaveAttribute('aria-expanded', 'true')
  })
  it('garde case « retenu », score libellé, couple complet, retrait et ajout', () => {
    monter3({ scenarios: [SS] }); onglet(a3.tabScen)
    expect(screen.getByRole('checkbox', { name: esc(fr.workshop.retained) })).toBeChecked()
    expect(screen.getByRole('button', { name: esc(SS.nom), expanded: false })).toHaveTextContent('12/16')
    expect(screen.getByRole('button', { name: esc(SS.nom), expanded: false })).toHaveTextContent(a3.riskCritique)
    expect(screen.getByText(SS.coupleLabel).className).not.toMatch(/truncate|hidden/)
    expect(bouton(a3.scenAddBtn)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: `${fr.delete} : ${SS.nom}` }))
    expect(screen.getByText(fr.deleteDialog.scenStrat)).toBeVisible()
  })
  it('les propositions gardent les 4 critères, sur fond neutre, avec leur description entière', () => {
    monter3(); onglet(a3.tabScen)
    const zone = document.getElementById(bouton(a3.scenExTitle).getAttribute('aria-controls')!)!
    for (const c of [fr.workshop.a1.vmDictD, fr.workshop.a1.vmDictI, fr.workshop.a1.vmDictC, fr.workshop.a1.vmDictT]) expect(within(zone).getByRole('heading', { name: esc(c) }).closest('section')!.className).not.toMatch(/bg-(red|green|yellow|blue)/)
    expect(zone.textContent).not.toContain('…')
    fireEvent.click(within(zone).getAllByRole('button')[0])
    expect(screen.getAllByRole('checkbox', { name: esc(fr.workshop.retained) })).toHaveLength(1)
  })
})

describe('62 — mesures sur l’écosystème', () => {
  it('état vide : le message est dans la carte de création, clauses ouvertes', () => {
    monter3({ parties: [PP], scenarios: [SS] }); onglet(a3.ecoMeasLabel)
    const vide = screen.getByText(a3.measEcoEmpty)
    expect(vide.closest('.card')).toBe(screen.getByRole('heading', { name: esc(a3.measComposerTitle) }).closest('.card'))
    expect(screen.getByLabelText(a3.measComposerScenario)).toHaveDisplayValue(SS.nom)
    expect(screen.getByLabelText(a3.measComposerPP)).toBeVisible()
    expect(bouton(a3.measComposerFrameworkToggle)).toHaveAttribute('aria-expanded', 'false')
    expect(bouton(a3.measClausesTitle)).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(bouton(a3.measClauses.rgpd))
    expect(screen.queryByText(a3.measEcoEmpty)).toBeNull()
    expect(screen.getByText(`[${a3.measClauseTag}] ${a3.measClauses.rgpd}`)).toBeVisible()
  })
  it('avec des mesures : liste avant la création, deux regroupements, priorité et statut modifiables', () => {
    monter3({ parties: [PP], scenarios: [{ ...SS, mesuresEcosysteme: [{ id: 'm1', mesure: 'Audit annuel du prestataire', partiePrenante: PP.nom, priorite: 'P1', statut: 'A_FAIRE' }] }] })
    onglet(a3.ecoMeasLabel)
    avant(screen.getByText('Audit annuel du prestataire'), screen.getByRole('heading', { name: esc(a3.measComposerTitle) }))
    for (const g of [a3.measGroupByPP, a3.measGroupByScenario]) {
      fireEvent.click(screen.getByRole('button', { name: g }))
      expect(screen.getByRole('button', { name: g })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('Audit annuel du prestataire')).toBeVisible()
      fireEvent.change(screen.getByRole('combobox', { name: fr.a11y.measureStatus }), { target: { value: 'EN_COURS' } })
      expect(screen.getByRole('combobox', { name: fr.a11y.measureStatus })).toHaveDisplayValue(a3.statutEnCours)
      expect(screen.getByRole('combobox', { name: a3.measPrioriteLabel })).toHaveDisplayValue(a3.measPriorites.P1)
    }
    expect(bouton(fr.workshop.saveNext)).toBeVisible()
  })
})

const AE = [
  { id: 'a1', type: 'ACCES_INITIAL', nom: '', bienSupport: '', vulnerabilite: 'MFA non imposée aux administrateurs du prestataire', operateur: 'ET' },
  { id: 'a2', type: 'IMPACT', nom: 'Déploiement du rançongiciel sur le cœur bancaire', bienSupport: '', vulnerabilite: '', operateur: 'OU' },
]
const SO = { id: 'o1', nom: 'Hameçonnage', scenarioStrategiqueId: 's1', vraisemblance: 3, gravite: 4, actionsElementaires: AE }
const monter4 = (ops: object[], editable = true) => render(<Atelier4 analyseId="an1" editable={editable} analyse={{ scenariosStrategiques: [SS] }} initialData={{ scenariosOperationnels: ops }} />)

describe('10 et 63 — scénarios opérationnels', () => {
  it('garde scénarios retenus, création liée, méthode, liste, couverture ; niveau libellé et verbes visibles', () => {
    monter4([SO])
    for (const n of [a4.stratPanelTitle, a4.scenListTitle, a4.coverageTitle]) expect(screen.getByRole('heading', { name: esc(n) })).toBeVisible()
    expect(bouton(a4.stratCreateBtn)).toBeVisible()
    expect(bouton(a4.scenAddBtn)).toBeVisible()
    expect(screen.getByLabelText(a4.methodeLabel)).toBeVisible()
    const s = screen.getByRole('button', { name: /Hameçonnage/, expanded: false })
    expect(s).toHaveTextContent(fr.open)
    expect(s).toHaveTextContent(`12/16 — ${a4.riskCritique}`)
    expect(screen.getByRole('button', { name: `${fr.delete} : Hameçonnage` })).toHaveTextContent(fr.delete)
  })
  it('détail : traçabilité, champs, séquence sans code brut ni défilement, curseurs et niveau', () => {
    monter4([SO])
    fireEvent.click(screen.getByRole('button', { name: /Hameçonnage/, expanded: false }))
    expect(screen.getByRole('combobox', { name: a4.traceTitle })).toHaveDisplayValue(SS.nom)
    expect(screen.getByLabelText(a4.modeOperLabel)).toBeVisible()
    const frise = screen.getByRole('list', { name: a4.aeSequenceTitle })
    expect(within(frise).getAllByRole('listitem')).toHaveLength(2)
    expect(frise.textContent).not.toContain('ACCES_INITIAL')
    expect(frise.className).toContain('flex-col')
    expect(frise.className).not.toContain('overflow-x')
    for (const n of [fr.a11y.actionType, a4.aeNamePh, a4.aeVulnPh]) expect(screen.getAllByLabelText(n)).toHaveLength(2)
    expect(screen.getAllByLabelText(a4.aeVulnPh)[0].tagName).toBe('TEXTAREA') // texte entier, sur plusieurs lignes
    expect(screen.getByRole('combobox', { name: a4.aeOperateurLabel })).toHaveDisplayValue(a4.operateurs.OU)
    expect(screen.getByRole('slider', { name: a4.vraisLabel })).toBeVisible()
    expect(screen.getByRole('slider', { name: a4.scenGLabel })).toBeVisible()
    expect(screen.getByText(new RegExp(`${a4.riskOpLabel} 12/16`))).toBeVisible()
    // Des actions existent déjà : les actions types sont repliées, sous la séquence.
    expect(bouton(a4.aeTypesTitle)).toHaveAttribute('aria-expanded', 'false')
    avant(frise, bouton(a4.aeTypesTitle))
    expect(bouton(a4.aeAddManual)).toBeVisible()
  })
  it('un retour à la ligne collé dans un champ d’action devient une espace', () => {
    monter4([SO])
    fireEvent.click(screen.getByRole('button', { name: /Hameçonnage/, expanded: false }))
    const champ = () => screen.getAllByLabelText(a4.aeVulnPh)[1]
    fireEvent.change(champ(), { target: { value: 'Sauvegardes\nnon isolées' } })
    expect(champ()).toHaveValue('Sauvegardes non isolées')
  })
  it('scénario neuf : actions types ouvertes, et elles le restent après un ajout', () => {
    monter4([])
    fireEvent.click(bouton(a4.stratCreateBtn))
    const types = bouton(a4.aeTypesTitle)
    expect(types).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(within(document.getElementById(types.getAttribute('aria-controls')!)!).getAllByRole('button')[0])
    expect(within(screen.getByRole('list', { name: a4.aeSequenceTitle })).getAllByRole('listitem')).toHaveLength(1)
    expect(bouton(a4.aeTypesTitle)).toHaveAttribute('aria-expanded', 'true')
  })
  it('lecture seule : le détail se consulte, rien ne se modifie', () => {
    const { container } = monter4([SO], false)
    fireEvent.click(screen.getByRole('button', { name: /Hameçonnage/, expanded: false }))
    for (const b of container.querySelectorAll('fieldset :is(button, input, select, textarea)')) expect(b).toBeDisabled()
    expect(screen.queryByRole('button', { name: fr.workshop.saveNext })).toBeNull()
  })
})

describe('radar — liste équivalente', () => {
  const tiers = [
    { id: 'p1', nom: PP.nom, type: 'PRESTATAIRE', exposition: 16, fiabilite: 9, critique: true },
    { id: 'p2', nom: 'Opérateur de messagerie', type: 'FOURNISSEUR', exposition: 3, fiabilite: 9 },
  ]
  it('donne référence, nom entier, catégorie, zone et menace de chaque point affiché', () => {
    render(<EcosystemRadar parties={tiers} />)
    const b = bouton(a3.radar.listToggle)
    expect(b).toHaveTextContent('(2)')
    expect(b).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(b)
    const l = within(screen.getByRole('list', { name: a3.radar.listToggle })).getAllByRole('listitem')
    expect(l).toHaveLength(2)
    const texte = l.find(x => x.textContent!.includes(PP.nom))!.textContent
    for (const m of [/T\d/, esc(a3.ppTypes.PRESTATAIRE), esc(a3.radar.zoneControle), /1,78/, esc(a3.radar.critiqueLegend)]) expect(texte).toMatch(m)
    expect(within(l[0]).queryByRole('button')).toBeNull() // aucune action sans onSelect ni lien par point
  })
  it('l’entrée de liste fait la même chose que le point', () => {
    const onSelect = vi.fn()
    render(<EcosystemRadar parties={tiers} onSelect={onSelect} />)
    fireEvent.click(bouton(a3.radar.listToggle))
    fireEvent.click(within(screen.getByRole('list', { name: a3.radar.listToggle })).getByRole('button', { name: 'Opérateur de messagerie' }))
    expect(onSelect).toHaveBeenCalledWith('p2')
  })
})
