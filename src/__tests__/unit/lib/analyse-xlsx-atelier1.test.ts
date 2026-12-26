// @vitest-environment node
// KO-C (recette 2026-12-16) : l'export Excel d'une analyse EBIOS RM doit contenir
// l'atelier 1 (valeurs métier avec description, biens supports, événements redoutés)
// comme le PDF, avec des libellés dans la langue de l'export.
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { addAtelier1Sheets } from '@/lib/analyse-xlsx-atelier1'

const cadrage = {
  valeursMetier: [
    { id: 'vm1', nom: 'Facturation', type: 'Processus', description: 'Émission des factures clients', responsable: 'DAF' },
    { id: 'vm2', nom: '=HYPERLINK("http://evil","x")', type: 'Information', description: 'Données RH', responsable: '' },
  ],
  biensSupports: [
    { id: 'bs1', nom: 'ERP', type: 'Logiciel', description: 'ERP central', valeurMetierIds: ['vm1', 'vm2'] },
    { id: 'bs2', nom: 'Serveur', type: 'Matériel', description: '', valeurMetierId: 'vm1' },
  ],
  evenementsRedoutes: [
    { id: 'er1', valeurMetierId: 'vm1', description: 'Indisponibilité de la facturation', impacts: ['Financier', 'Image'], gravite: 3 },
  ],
}

async function roundTrip(wb: ExcelJS.Workbook): Promise<ExcelJS.Workbook> {
  const buf = Buffer.from(await wb.xlsx.writeBuffer())
  const back = new ExcelJS.Workbook()
  await back.xlsx.load(buf as unknown as ExcelJS.Buffer)
  return back
}

function rowValues(ws: ExcelJS.Worksheet, n: number): unknown[] {
  return (ws.getRow(n).values as unknown[]).slice(1)
}

describe('addAtelier1Sheets', () => {
  it('ajoute les trois feuilles de l’atelier 1 en français avec leur contenu', async () => {
    const wb = new ExcelJS.Workbook()
    addAtelier1Sheets(wb, cadrage, 'fr')
    const back = await roundTrip(wb)
    expect(back.worksheets.map(w => w.name)).toEqual(['Valeurs métier FM1', 'Biens supports', 'Événements redoutés'])

    const vm = back.getWorksheet('Valeurs métier FM1')!
    expect(rowValues(vm, 1)).toEqual(['Nom', 'Type', 'Description', 'Responsable'])
    expect(rowValues(vm, 2)).toEqual(['Facturation', 'Processus', 'Émission des factures clients', 'DAF'])

    const bs = back.getWorksheet('Biens supports')!
    expect(rowValues(bs, 1)).toEqual(['Nom', 'Type', 'Description', 'Valeurs métier liées'])
    expect(rowValues(bs, 2)[3]).toContain('Facturation')
    expect(rowValues(bs, 3)[3]).toBe('Facturation')

    const er = back.getWorksheet('Événements redoutés')!
    expect(rowValues(er, 1)).toEqual(['Description', 'Impacts', 'Gravité'])
    expect(rowValues(er, 2)).toEqual(['Indisponibilité de la facturation', 'Financier, Image', '3/4'])
  })

  it('libellés dans la langue de l’export (en)', async () => {
    const wb = new ExcelJS.Workbook()
    addAtelier1Sheets(wb, cadrage, 'en')
    const back = await roundTrip(wb)
    expect(back.worksheets.map(w => w.name)).toEqual(['Business values FM1', 'Supporting assets', 'Feared events'])
    expect(rowValues(back.getWorksheet('Feared events')!, 1)).toEqual(['Description', 'Impacts', 'Severity'])
  })

  it('neutralise l’injection de formule dans les textes saisis', async () => {
    const wb = new ExcelJS.Workbook()
    addAtelier1Sheets(wb, cadrage, 'fr')
    const vm = wb.getWorksheet('Valeurs métier FM1')!
    expect(String(rowValues(vm, 3)[0]).startsWith("'=HYPERLINK")).toBe(true)
  })

  it('la route d’export Excel branche l’atelier 1 avec la langue ?lang=', () => {
    const src = readFileSync(resolve(__dirname, '../../../app/api/export/[id]/route.ts'), 'utf8')
    const xlsx = src.slice(src.indexOf("if (format === 'xlsx')"))
    expect(xlsx).toContain("searchParams.get('lang')")
    // Le classeur est construit par lib/analyse-xlsx, qui branche l'atelier 1 dans la même langue.
    expect(xlsx).toMatch(/buildAnalyseWorkbook\([^)]*xlsxLocale, echelle\?\.nbNiveaux\)/)
    const lib = readFileSync(resolve(__dirname, '../../../lib/analyse-xlsx.ts'), 'utf8')
    expect(lib).toMatch(/addAtelier1Sheets\(wb, analyse\.cadrage[^)]*, locale, nbNiveaux\)/)
  })

  it('n’ajoute aucune feuille quand l’atelier 1 est vide ou absent', () => {
    const wb = new ExcelJS.Workbook()
    addAtelier1Sheets(wb, null, 'fr')
    addAtelier1Sheets(wb, { valeursMetier: [], biensSupports: null }, 'de')
    expect(wb.worksheets).toHaveLength(0)
  })
})
