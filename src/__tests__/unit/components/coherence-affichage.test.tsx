// Cohérence entre écrans (constats I-04, I-13, I-14, I-15, I-38, I-42, I-44 de la refonte du 2026-12-26).
import { readFileSync } from 'node:fs'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RiskMatrixTabs from '@/components/RiskMatrixTabs'
import ReglementaireManager from '@/components/ReglementaireManager'
import Atelier3 from '@/components/workshops/Atelier3'
import Atelier4 from '@/components/workshops/Atelier4'
import Atelier5 from '@/components/workshops/Atelier5'
import { buildDefaultConfig } from '@/lib/configuration-defaults'
import { classerRisque, niveauxAffiches, scoreMaximal, type ScaleConfig } from '@/lib/risk-scale'
import { buildHeatmap } from '@/lib/cartographie'
import { graviteHeritee } from '@/lib/ebios-gravite'
import { fr } from '@/lib/i18n/fr'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
afterEach(() => { vi.unstubAllGlobals() })
const cinq = buildDefaultConfig(5) as ScaleConfig
const src = (f: string) => readFileSync(f, 'utf8')

describe('Niveau de risque : une seule échelle', () => {
  it('registre, cartographie et classement général donnent le même palier de 1 à 25', () => {
    for (const g of [1, 2, 3, 4, 5]) for (const v of [1, 2, 3, 4, 5]) {
      const r = { id: 'r', intitule: 'R', taxonomieCode: null, processusId: null, processusNom: null, entite: null, graviteInherente: g, vraisemblanceInherente: v, graviteResiduelle: null, vraisemblanceResiduelle: null }
      const attendu = classerRisque({ score: g * v, gravite: g, vraisemblance: v }, cinq)
      expect(buildHeatmap([r], 'inherent', cinq).cells[0].palier.label).toBe(attendu?.label)
    }
  })
})

describe('Codes R1, R2… identiques avant et après traitement', () => {
  it('le code suit le risque, pas son rang dans l’onglet', () => {
    render(<RiskMatrixTabs mesures={[]} risks={[
      { id: 'a', nom: 'Rançongiciel', gravite: 4, vraisemblance: 4, graviteResiduelle: 1, vraisemblanceResiduelle: 1 },
      { id: 'b', nom: 'Fuite', gravite: 2, vraisemblance: 2, graviteResiduelle: 2, vraisemblanceResiduelle: 2 },
    ]} />)
    const code = (nom: string) => within(screen.getByRole('list', { name: fr.matrix.labelsAria })).getByText(nom).closest('li')!.textContent
    expect(code('Rançongiciel')).toBe('R1Rançongiciel')
    fireEvent.click(screen.getByRole('tab', { name: fr.analysis.riskTabs.residual }))
    expect(code('Rançongiciel')).toBe('R1Rançongiciel')
    expect(code('Fuite')).toBe('R2Fuite')
  })
})

describe('DORA : un enregistrement refusé est signalé', () => {
  const row = { id: 'i1', intitule: 'Panne', statut: 'OUVERT', dateSurvenance: null, montantBrut: null, recuperations: null, criteres: { clientsAffectes: 5 }, evalue: false, classe: null, declenches: [] }
  const data = { active: true, canAssess: true, incidents: [row], synthese: { evalues: 0, majeurs: 0, significatifs: 0, mineurs: 0 }, ldc: { nbIncidents: 0, perteBruteTotale: 0, recuperationsTotales: 0, perteNetteTotale: 0 } }
  it.each([['réponse en erreur', () => Promise.resolve({ ok: false, status: 500, json: async () => ({}) } as Response)], ['réseau coupé', () => Promise.reject(new Error('réseau'))]])('%s : message, saisie conservée', async (_n, echec) => {
    vi.stubGlobal('fetch', vi.fn((_u: string, i?: RequestInit) => i?.method === 'PATCH' ? echec() : Promise.resolve({ ok: true, json: async () => data } as Response)))
    render(<ReglementaireManager canAssess />)
    fireEvent.click(await screen.findByRole('button', { name: fr.reglementaire.assess }))
    fireEvent.change(screen.getByLabelText(fr.reglementaire.criteres.clientsAffectes), { target: { value: '42' } })
    fireEvent.click(screen.getByRole('button', { name: fr.reglementaire.save }))
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.reglementaire.saveError)
    expect(screen.getByLabelText(fr.reglementaire.criteres.clientsAffectes)).toHaveValue(42)
  })
})

describe('Échelle à 5 niveaux', () => {
  const quatre = [1, 2, 3, 4].map(value => ({ value, label: `N${value}`, description: '', color: '', bg: '' }))
  it('score maximal 16 ou 25 ; niveaux de l’organisation à 5, inchangés à 4', () => {
    expect([scoreMaximal(null), scoreMaximal(cinq)]).toEqual([16, 25])
    expect(niveauxAffiches(quatre, null, 'echelleGravite')).toBe(quatre)
    expect(niveauxAffiches(quatre, cinq, 'echelleGravite').map(n => n.label)).toEqual(['Mineure', 'Significative', 'Grave', 'Critique', 'Catastrophique'])
  })
  it('gravité héritée : 5 conservé quand l’échelle le permet', () => {
    expect(graviteHeritee(['e'], [{ id: 'e', gravite: 5 }], 2, 5)).toBe(5)
    expect(graviteHeritee(['e'], [{ id: 'e', gravite: 5 }])).toBe(4)
  })
  const ss = { id: 's1', nom: 'Scénario', vraisemblance: 5, gravite: 5, niveauRisque: 25, retenu: true, evenementRedouteIds: [], actionsElementaires: [] }
  const ouvrir = (nom: RegExp) => screen.queryAllByRole('button', { name: nom, expanded: false }).forEach(b => fireEvent.click(b))
  const verifier = () => {
    const c = screen.getAllByRole('slider')
    expect(c.length).toBeGreaterThan(0)
    c.forEach(x => expect(x).toHaveAttribute('max', '5'))
    expect(document.body.textContent).toContain('25/25')
    expect(document.body.textContent).not.toContain('/16')
  }
  it('atelier 3', () => {
    render(<Atelier3 analyseId="a" analyse={{ revisionAtelier3: 0 }} scaleConfig={cinq} initialData={{ partiesPrenantes: [], scenariosStrategiques: [ss] }} />)
    screen.getAllByRole('button').filter(b => /scénarios/i.test(b.textContent ?? '')).slice(0, 1).forEach(b => fireEvent.click(b)); ouvrir(/Scénario/)
    verifier()
  })
  it('atelier 4', () => {
    render(<Atelier4 analyseId="a" analyse={{ revisionAtelier4: 0, scenariosStrategiques: [] }} scaleConfig={cinq} initialData={{ scenariosOperationnels: [ss] }} />)
    ouvrir(/Scénario/); verifier()
  })
  it('atelier 5', () => {
    render(<Atelier5 analyseId="a" analyse={{ revisionAtelier5: 0, scenariosOperationnels: [] }} scaleConfig={cinq} initialData={{ risques: [{ id: 'r', nom: 'Risque A', gravite: 5, vraisemblance: 5, niveauRisque: 25, strategie: 'REDUIRE', graviteResiduelle: 5, vraisemblanceResiduelle: 5, niveauResiduel: 25 }], mesures: [] }} />)
    ouvrir(/Risque A/); verifier()
  })
  it('atelier 1 et pages : l’échelle est transmise aux ateliers 1, 3, 4 et 5', () => {
    expect(src('src/app/analyses/[id]/atelier/[num]/page.tsx').match(/scaleConfig=\{scaleConfig\}/g)).toHaveLength(4)
  })
})

describe('Avancement : un seul calcul', () => {
  it.each(['src/components/AnalysesClient.tsx', 'src/components/AnalysesChart.tsx', 'src/app/dashboard/page.tsx'])('%s utilise avancementAnalyse', f => {
    expect(src(f)).toContain('avancementAnalyse(')
    expect(src(f)).not.toMatch(/atelierCourant( - 1\))? ?\/ 5\) \* 100/)
  })
  it('liste : la méthode est fournie, un projet n’affiche pas « Atelier 1/5 »', () => {
    expect(src('src/app/api/analyses/route.ts')).toMatch(/SELECT_LISTE = \{[\s\S]*?methode: true[\s\S]*?satisfies/)
    expect(src('src/components/AnalysesClient.tsx')).toContain('parcoursEnAteliers(a.methode)')
  })
})
