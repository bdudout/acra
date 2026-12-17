// @vitest-environment node
// Limites connues 1.0.6 : « Excel : feuilles autres que l'atelier 1 non traduites ». Le classeur
// d'export d'une analyse EBIOS RM est libellé dans la langue de l'utilisateur (noms de feuilles,
// en-têtes, libellés du résumé, valeurs codées : statut, stratégie, catégorie, type…). Les contenus
// saisis (noms, descriptions, responsables) ne sont jamais retraduits ; une valeur inconnue reste telle quelle.
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildAnalyseWorkbook, resolveExportLocale, type AnalyseXlsx } from '@/lib/analyse-xlsx'

const analyse: AnalyseXlsx = {
  nom: 'Analyse SI paie', organisation: 'ACME', secteur: 'Santé', statut: 'APPROUVE', patternsArchi: [],
  createdAt: new Date('2026-01-15'), updatedAt: new Date('2026-02-01'),
  cadrage: { perimetre: 'Paie et RH', socleSecurite: [{ ref: 'A.5.1', statut: 'non_conforme' }, { ref: 'X-1', statut: 'inconnu' }] },
  sourcesRisque: [{ nom: 'Groupe mafieux', categorie: 'CYBERCRIMINEL', pertinence: 3, retenu: true, objectifsVises: [{ nom: 'Rançon' }] }],
  scenariosStrategiques: [{ nom: 'Rançongiciel', vraisemblance: 3, gravite: 4, niveauRisque: 12, retenu: false, description: 'Chiffrement' }],
  scenariosOperationnels: [{ nom: 'Hameçonnage', vraisemblance: 2, gravite: 3, description: null }],
  risques: [{ nom: 'Arrêt de la paie', gravite: 4, vraisemblance: 3, niveauRisque: 12, strategie: 'REDUIRE', niveauResiduel: 6, description: 'Saisie libre' }],
  mesures: [{ nom: 'Sauvegardes hors ligne', type: 'PREVENTIVE', priorite: 1, statut: 'EN_COURS', responsable: 'DSI', entite: null, echeance: new Date('2026-06-30'), description: '' }],
  partiesPrenantes: [{ nom: 'Prestataire paie', type: 'PRESTATAIRE', exposition: 4, fiabilite: 2, dependance: 2, penetration: 2, maturite: 1, confiance: 2 }],
  revisions: [{ version: '1.0', createdAt: new Date('2026-02-01'), cycle: 'STRATEGIQUE', note: 'Première version' }],
}

async function roundTrip(wb: ExcelJS.Workbook): Promise<ExcelJS.Workbook> {
  const buf = Buffer.from(await wb.xlsx.writeBuffer())
  const back = new ExcelJS.Workbook()
  await back.xlsx.load(buf as unknown as ExcelJS.Buffer)
  return back
}
const row = (ws: ExcelJS.Worksheet, n: number) => (ws.getRow(n).values as unknown[]).slice(1)

describe('buildAnalyseWorkbook', () => {
  it('français : feuilles et en-têtes inchangés', async () => {
    const back = await roundTrip(buildAnalyseWorkbook(analyse, 'fr'))
    expect(back.worksheets.map(w => w.name)).toEqual([
      'Résumé', 'Sources de risque', 'Scénarios stratégiques', 'Scénarios opérationnels', 'Risques',
      'Mesures de sécurité', 'Parties prenantes', 'Conformité socle', 'Révisions',
    ])
    expect(row(back.getWorksheet('Sources de risque')!, 1)).toEqual(['Nom', 'Catégorie', 'Pertinence', 'Retenu', 'Objectifs visés'])
    expect(row(back.getWorksheet('Risques')!, 2)[4]).toBe('Réduire')
  })

  it('anglais : feuilles, en-têtes, résumé et valeurs codées traduits ; saisies intactes', async () => {
    const back = await roundTrip(buildAnalyseWorkbook(analyse, 'en'))
    const noms = back.worksheets.map(w => w.name)
    expect(noms).toEqual([
      'Summary', 'Risk origins', 'Strategic scenarios', 'Operational scenarios', 'Risks',
      'Security measures', 'Stakeholders', 'Baseline compliance', 'Revisions',
    ])
    const toutTexte = back.worksheets.flatMap(ws => {
      const out: string[] = []
      ws.eachRow(r => (r.values as unknown[]).forEach(v => { if (typeof v === 'string') out.push(v) }))
      return out
    })
    // Aucun libellé de l'interface resté en français.
    for (const fr of ['Nom', 'Catégorie', 'Retenu', 'Oui', 'Non', 'Gravité', 'Vraisemblance', 'Statistiques', 'Périmètre', 'Échéance', 'Approuvée', 'Réduire', 'En cours', 'Préventive', 'Non conforme', 'Stratégique', 'Prestataire']) {
      expect(toutTexte).not.toContain(fr)
    }
    const sr = back.getWorksheet('Risk origins')!
    expect(row(sr, 1)).toEqual(['Name', 'Category', 'Relevance', 'Selected', 'Targeted objectives'])
    expect(row(sr, 2)).toEqual(['Groupe mafieux', 'Cybercriminal', 3, 'Yes', 'Rançon'])
    const r = back.getWorksheet('Risks')!
    expect(row(r, 2)).toEqual(['Arrêt de la paie', 4, 3, 12, 'Reduce', 6, 'Saisie libre'])
    const m = back.getWorksheet('Security measures')!
    expect(row(m, 2).slice(0, 5)).toEqual(['Sauvegardes hors ligne', 'Preventive', 'P1', 'In progress', 'DSI'])
    const socle = back.getWorksheet('Baseline compliance')!
    expect(row(socle, 2)).toEqual(['A.5.1', 'Non-compliant'])
    expect(row(socle, 3)).toEqual(['X-1', 'inconnu'])
    const resume = back.getWorksheet('Summary')!
    expect(toutTexte).toContain('Approved')
    expect(row(resume, 3)).toEqual(['Analysis name', 'Analyse SI paie'])
  })

  it('les autres langues ont leurs propres noms de feuilles (aucun repli français)', () => {
    for (const l of ['de', 'es', 'it']) {
      const noms = buildAnalyseWorkbook(analyse, l).worksheets.map(w => w.name)
      expect(noms).not.toContain('Résumé')
      expect(noms).not.toContain('Mesures de sécurité')
    }
  })
})

describe('resolveExportLocale', () => {
  it('?lang= valide prioritaire, sinon langue de l’utilisateur, sinon fr', () => {
    expect(resolveExportLocale('de', 'en')).toBe('de')
    expect(resolveExportLocale(null, 'en')).toBe('en')
    expect(resolveExportLocale('xx', 'it')).toBe('it')
    expect(resolveExportLocale(null, undefined)).toBe('fr')
  })
})

describe('route d’export', () => {
  it('délègue le classeur à buildAnalyseWorkbook avec la langue de l’utilisateur', () => {
    const src = readFileSync(resolve(__dirname, '../../../app/api/export/[id]/route.ts'), 'utf8')
    expect(src).toContain('buildAnalyseWorkbook(')
    expect(src).toContain('getServerLocale')
    expect(src).not.toContain("addWorksheet('Résumé')")
  })
})
