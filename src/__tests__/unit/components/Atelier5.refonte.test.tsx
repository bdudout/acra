// @vitest-environment jsdom
// Refonte visuelle 2026-12-26 — atelier 5 (vues 11, 64, 65, 66, 82, 91) : chaque action du champ « keep » reste
// présente avec le droit d'édition et inactive sans lui ; l'ordre et les replis ne perdent rien.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/5' }))
import Atelier5 from '@/components/workshops/Atelier5'

const a5 = fr.workshop.a5
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/taxonomie' ? { taxonomie: [{ code: 'CYBER', label: 'Cyber', actif: true }] } : {},
  ), { status: 200, headers: { 'content-type': 'application/json' } })))
})

// Le classement s'inverse après traitement : c'est le cas où l'ancienne numérotation par matrice trompait.
const risques = [
  { id: 'b', nom: 'Risque Bravo', gravite: 3, vraisemblance: 3, niveauRisque: 9, graviteResiduelle: 3, vraisemblanceResiduelle: 2, niveauResiduel: 6, strategie: 'ACCEPTER', scenarioOpId: 'so1', evenementRedouteRef: 'er1' },
  { id: 'a', nom: 'Risque Alpha', gravite: 4, vraisemblance: 3, niveauRisque: 12, graviteResiduelle: 3, vraisemblanceResiduelle: 1, niveauResiduel: 3, strategie: 'REDUIRE', evenementRedouteRef: 'er1' },
]
const mesures = [
  { id: 'm1', nom: 'Sauvegardes', type: 'CORRECTIVE', categorieEbios: 'RESILIENCE', priorite: 1, statut: 'A_FAIRE', responsable: 'DSI', entite: 'IT', echeance: '2027-04-12', risqueId: 'a' },
  { id: 'm2', nom: 'MFA', type: 'PREVENTIVE', categorieEbios: 'PROTECTION', priorite: 2, statut: 'REALISE', risqueId: 'b' },
]
const analyse = {
  nom: 'Banque', secteur: '',
  scenariosOperationnels: [{ id: 'so1', nom: 'Hameçonnage', gravite: 3, vraisemblance: 3 }],
  cadrage: { evenementsRedoutes: [{ id: 'er1', description: 'Arrêt du service' }] },
}
const ecarts = [{ ref: '5.3', nom: 'Séparation des tâches', statut: 'non_conforme' }]
type Props = Partial<React.ComponentProps<typeof Atelier5>>
const monter = (p: Props = {}) => render(<Atelier5 analyseId="an1" analyse={analyse} initialData={{ risques, mesures }} nonConformites={ecarts} {...p} />)
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const repli = (nom: string) => screen.getByRole('button', { name: new RegExp(`^${esc(nom)}`) })
const avant = (x: Element, y: Element) => !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
const fige = (el: Element) => el.closest('fieldset[disabled]') !== null

describe('11/82 — risques', () => {
  it('les risques saisis précèdent l’import ; replié si tout est importé, résumé lisible', () => {
    monter()
    const titre = screen.getByRole('heading', { name: `${a5.riskListTitle} (2)` })
    const imp = repli(a5.soImportTitle)
    expect(avant(titre, imp)).toBe(true)
    expect(imp).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('1 sur 1 importés')).toBeVisible()
    fireEvent.click(imp)
    expect(screen.getByText('Hameçonnage')).toBeVisible()
  })
  it('liste vide ou scénario restant : import ouvert, l’import crée le risque et sa fiche', () => {
    monter({ initialData: { risques: [], mesures: [] } })
    expect(repli(a5.soImportTitle)).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: new RegExp(esc(a5.soImportBtn)) }))
    expect(screen.getByRole('button', { name: /Hameçonnage/, expanded: true })).toBeInTheDocument()
    expect(repli(a5.soImportTitle)).toHaveAttribute('aria-expanded', 'true')
  })
  it('brut → résiduel, réduction et stratégie sur chaque risque ; ajout manuel et suppression', () => {
    monter()
    const ligne = screen.getByRole('button', { name: /Risque Alpha/, expanded: false })
    expect(ligne).toHaveTextContent(/12 · Critique.*3 · Mineur.*-75%.*Réduire/)
    fireEvent.click(screen.getByRole('button', { name: `${fr.delete} — Risque Alpha` }))
    expect(screen.getByText(fr.deleteDialog.risque)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: a5.riskAddBtn }))
    expect(screen.getByRole('heading', { name: `${a5.riskListTitle} (3)` })).toBeInTheDocument()
  })
  it('stratégie propre à l’organisation : libellé configuré, jamais de code brut ni de vide', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ strategiesTraitement: [{ value: 'PARTAGER_X', label: 'Partager', color: '', description: 'd', conseil: '' }] }), { status: 200 })))
    monter({ initialData: { risques: [{ ...risques[0], strategie: 'PARTAGER_X' }], mesures: [] } })
    expect(await screen.findByText('Partager')).toBeInTheDocument()
  })
  it('sans droit : replis et fiches consultables, aucune modification possible', () => {
    monter({ editable: false, analyse: { ...analyse, scenariosOperationnels: [...analyse.scenariosOperationnels, { id: 'so2', nom: 'Déni de service' }] } })
    const imp = repli(a5.soImportTitle)
    expect(fige(imp)).toBe(false)
    fireEvent.click(imp); fireEvent.click(imp)
    expect(fige(screen.getByRole('button', { name: new RegExp(esc(a5.soImportBtn)) }))).toBe(true)
    expect(fige(screen.getByRole('button', { name: a5.riskAddBtn }))).toBe(true)
    expect(fige(screen.getByRole('button', { name: `${fr.delete} — Risque Alpha` }))).toBe(true)
  })
})

describe('64 — fiche risque', () => {
  it('garde tous les champs ; cotations avant / après alignées avec leur valeur en toutes lettres', async () => {
    monter()
    fireEvent.click(screen.getByRole('button', { name: /Risque Alpha/, expanded: false }))
    for (const l of [a5.traceSOLabel, a5.traceERLabel, fr.workshop.nameLabel, a5.stratLabel, a5.riskDescLabel, a5.justifLabel]) expect(screen.getByLabelText(l)).toBeInTheDocument()
    expect(await screen.findByLabelText(a5.categorieLabel)).toBeInTheDocument()
    for (const h of [a5.vulnResTitle, a5.facteurTitle]) expect(screen.getByRole('heading', { name: h })).toBeInTheDocument()
    const curseurs = screen.getAllByRole('slider')
    expect(curseurs.map(c => c.getAttribute('aria-label'))).toEqual([a5.graviteLabel, a5.graviteResLabel, a5.vraisLabel, a5.vraisResLabel])
    for (const c of curseurs) expect(c.getAttribute('aria-valuetext')).toMatch(/^[GV]\d — \S+/)
    fireEvent.change(curseurs[3], { target: { value: '2' } })
    expect(screen.getByRole('button', { name: /Risque Alpha/, expanded: true })).toHaveTextContent('6 · Modéré')
    fireEvent.click(screen.getByRole('button', { name: `${a5.addBtn} — ${a5.vulnResTitle}` }))
    fireEvent.click(screen.getByRole('button', { name: `${a5.addBtn} — ${a5.facteurTitle}` }))
    expect(screen.getByLabelText(a5.vulnResPh)).toBeInTheDocument()
    expect(screen.getByLabelText(a5.facteurPh)).toBeInTheDocument()
  })
  it('le conseil de stratégie n’affiche pas de marque de mise en forme brute', () => {
    const { container } = monter()
    fireEvent.click(screen.getByRole('button', { name: /Risque Bravo/, expanded: false }))
    expect(screen.getByText('responsable métier').tagName).toBe('STRONG')
    expect(container.textContent).not.toContain('**')
  })
})

describe('65 — mesures', () => {
  it('le plan saisi vient avant les écarts et les référentiels, repliés mais montés', () => {
    monter({ initialTab: 'mesures' })
    const plan = screen.getByRole('heading', { name: `${a5.measPlanTitle} (2)` })
    for (const nom of [a5.ecartsTitle, a5.measRecoTitle]) {
      const b = repli(nom)
      expect(avant(plan, b)).toBe(true)
      expect(b).toHaveAttribute('aria-expanded', 'false')
    }
    expect(screen.getByText('Séparation des tâches')).not.toBeVisible()
    fireEvent.click(repli(a5.ecartsTitle))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(a5.ecartAddBtn) }))
    expect(screen.getByDisplayValue('[5.3] Séparation des tâches')).toBeInTheDocument()
  })
  it('plan vide : écarts et référentiels ouverts pour aider à démarrer ; ajout d’un contrôle avec recherche', () => {
    monter({ initialTab: 'mesures', initialData: { risques, mesures: [] } })
    expect(repli(a5.ecartsTitle)).toHaveAttribute('aria-expanded', 'true')
    expect(repli(a5.measRecoTitle)).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: /NIST CSF/ }))
    fireEvent.change(screen.getByPlaceholderText(a5.frameworkSearch), { target: { value: 'GV.OC' } })
    fireEvent.click(screen.getAllByRole('button', { name: /^GV\.OC/ })[0])
    expect(screen.getByRole('heading', { name: `${a5.measPlanTitle} (1)` })).toBeInTheDocument()
  })
  it('chaque champ d’une mesure a un libellé visible ; priorité à côté du nom', () => {
    monter({ initialTab: 'mesures' })
    const carte = document.getElementById('mesure-m1')!
    for (const l of [a5.measNamePh, a5.priorityLabel, a5.typeLabel, a5.measureCategoryLabel, a5.statusLabel, a5.measRisqueLabel, a5.responsibleLabel, a5.measEntitePh, a5.deadlineLabel]) {
      expect(within(carte).getByText(l)).toBeVisible()
    }
    const noms = [...carte.querySelectorAll('input, select')].map(e => e.getAttribute('aria-label'))
    expect(noms.slice(0, 2)).toEqual([a5.measNamePh, fr.a11y.measurePriority])
    // Règle existante : une mesure réalisée ne demande plus priorité, responsable, entité ni échéance.
    const realisee = document.getElementById('mesure-m2')!
    expect(within(realisee).queryByLabelText(fr.a11y.measurePriority)).toBeNull()
    expect(within(realisee).queryByLabelText(fr.a11y.measureDueDate)).toBeNull()
    fireEvent.click(within(carte).getByRole('button', { name: 'En cours' }))
    expect(within(carte).getByRole('button', { name: 'En cours' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('sans droit : bibliothèque consultable, aucun ajout ni changement', () => {
    monter({ initialTab: 'mesures', editable: false })
    const b = repli(a5.measRecoTitle)
    expect(fige(b)).toBe(false)
    fireEvent.click(b)
    fireEvent.click(screen.getByRole('button', { name: /NIST CSF/ }))
    expect(fige(screen.getAllByRole('button', { name: /^GV\.OC/ })[0])).toBe(true)
    fireEvent.click(repli(a5.ecartsTitle))
    expect(fige(screen.getByRole('button', { name: new RegExp(a5.ecartAddBtn) }))).toBe(true)
    expect(fige(screen.getByRole('button', { name: a5.measAddCustomBtn }))).toBe(true)
  })
})

describe('66 — plan de traitement', () => {
  it('le même risque porte le même identifiant dans les deux matrices et dans la réduction', () => {
    monter({ initialTab: 'synthese' })
    const legendes = screen.getAllByRole('list', { name: fr.matrix.labelsAria })
    expect(legendes).toHaveLength(2)
    for (const l of legendes) expect(within(l).getAllByRole('listitem').map(i => i.textContent)).toEqual(['R1Risque Alpha', 'R2Risque Bravo'])
    // Positions inchangées : R1 est passé en vraisemblance minime après traitement.
    expect(screen.getAllByLabelText(/^Vraisemblance Minime, Gravité Importante/)[1]).toHaveTextContent('R1')
    const reduction = screen.getByRole('heading', { name: a5.reductionTitle }).parentElement!
    expect(reduction).toHaveTextContent(/R2\s*Risque Bravo.*R1\s*Risque Alpha/)
  })
  it('compteurs, stratégies, plan prioritaire daté, exports et fin d’atelier', () => {
    monter({ initialTab: 'synthese' })
    for (const l of [a5.synthStatRisks, a5.synthStatCritical.replace('{niveau}', 'Critique'), a5.synthStatMeas, a5.synthStatP1]) expect(screen.getByText(l)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: a5.stratRepartTitle })).toBeInTheDocument()
    expect(screen.getByText('12/04/2027')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: fr.exportButtons.pdf })).toHaveAttribute('href', '/api/export/an1?format=pdf&lang=fr')
    expect(screen.getByRole('link', { name: fr.exportButtons.csv })).toHaveAttribute('href', '/api/export/an1?format=csv&lang=fr')
    expect(screen.getByRole('button', { name: fr.workshop.saveDone })).toBeEnabled()
  })
  it('sans droit : exports présents, « terminer » absent', () => {
    monter({ initialTab: 'synthese', editable: false })
    expect(screen.getByRole('link', { name: fr.exportButtons.pdf })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.workshop.saveDone })).toBeNull()
  })
})

describe('91 — onglet actif', () => {
  it('l’onglet actif est annoncé, pas seulement coloré', () => {
    monter({ initialTab: 'mesures' })
    expect(screen.getByRole('button', { name: new RegExp(`^${a5.tabMesures} \\(2\\)`) })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: new RegExp(`^${a5.tabRisques} \\(2\\)`) })).not.toHaveAttribute('aria-current')
  })
})
