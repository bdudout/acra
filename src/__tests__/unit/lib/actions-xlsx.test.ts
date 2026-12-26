// Export Excel de la feuille de route (docs/specs/plan-action-unique.md, R6) : feuilles, libellés traduits, formules neutralisées.
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { buildActionsXlsx, LIBELLES_EXPORT_ACTIONS } from '@/lib/actions-xlsx'
import { normalizeMesure, type ActionItem } from '@/lib/action-items'
import { getT, LOCALES } from '@/lib/i18n'

const now = new Date('2026-12-26T00:00:00Z')
const item: ActionItem = {
  ...normalizeMesure({ id: 'm1', nom: '=HYPERLINK("http://x")', responsable: 'Alice', echeance: '2026-12-01' }), planActionId: 'p1', categorie: 'RISQUE',
  origines: [{ origine: 'risque', libelle: '+Vol de comptes', lien: null }, { origine: 'conformite', libelle: 'ISO A.5', lien: null }],
}
const lire = async (buf: Buffer) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as never); return wb }
const donnees = {
  now, organisation: 'Org', lignes: [
    { item, organisation: 'Org', reference: { referenceInterne: 'PRJ-1', identifiantsExternes: [{ systeme: 'budget', valeur: '@B1' }, { systeme: 'SAP', valeur: '42' }], lienExterne: 'https://projet.example.org' } },
    { item: normalizeMesure({ id: 'm2', nom: 'Sans plan' }), organisation: 'Org', reference: null },
  ],
  ajustements: [{ action: item.titre, intitule: '-Étendre aux VPN', motif: 'Audit', origine: 'Constat', echeanceSouhaitee: new Date('2027-03-01'), statut: 'PROPOSE', nouveau: true, demandeurNom: 'Bob', createdAt: now, motifRefus: null }],
}

describe('buildActionsXlsx', () => {
  it('deux feuilles, une ligne par action, toutes les origines et références', async () => {
    const wb = await lire(await buildActionsXlsx({ t: getT('fr'), locale: 'fr', ...donnees }))
    expect(wb.worksheets.map(w => w.name)).toEqual(['Actions', 'Ajustements'])
    const [a, b] = wb.worksheets
    expect(a.rowCount).toBe(3)
    const ligne = (a.getRow(2).values as unknown[]).map(String)
    expect(ligne).toEqual(expect.arrayContaining(['Risque, Conformité', 'Alice', 'En retard', '2026-12-01', 'PRJ-1', 'https://projet.example.org']))
    expect(ligne.join('|')).toContain('SAP : 42')
    expect((b.getRow(2).values as unknown[]).map(String)).toEqual(expect.arrayContaining(['Audit', 'Proposé', 'Bob', '2027-03-01']))
  })
  it('formules neutralisées dans les deux feuilles', async () => {
    const wb = await lire(await buildActionsXlsx({ t: getT('fr'), locale: 'fr', ...donnees }))
    const cellules: unknown[] = []
    wb.eachSheet(ws => ws.eachRow(r => r.eachCell(c => { cellules.push(c.value); expect(c.type).not.toBe(ExcelJS.ValueType.Formula) })))
    expect(cellules.filter(v => typeof v === 'string' && /^[=+\-@]/.test(v))).toEqual([])
  })
  it('colonne « Organisation » seulement en vue consolidée', async () => {
    const entetes = async (consolide: boolean) => ((await lire(await buildActionsXlsx({ t: getT('fr'), locale: 'fr', ...donnees, consolide }))).worksheets[0].getRow(1).values as unknown[])
    expect(await entetes(false)).not.toContain('Organisation')
    expect(await entetes(true)).toContain('Organisation')
  })
  it('libellés présents dans les 5 langues, feuilles nommées sans doublon', async () => {
    const cles = Object.keys(LIBELLES_EXPORT_ACTIONS.fr).sort()
    for (const l of LOCALES) {
      expect(Object.keys(LIBELLES_EXPORT_ACTIONS[l]).sort()).toEqual(cles)
      expect(Object.values(LIBELLES_EXPORT_ACTIONS[l]).every(v => v.trim())).toBe(true)
      expect((await lire(await buildActionsXlsx({ t: getT(l), locale: l, ...donnees }))).worksheets).toHaveLength(2)
    }
  })
})
