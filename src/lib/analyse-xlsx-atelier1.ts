// ─── Export Excel d'une analyse — feuilles de l'atelier 1 ───
/**
 * analyse-xlsx-atelier1.ts — Ajoute au classeur d'export d'une analyse EBIOS RM
 * les feuilles de l'atelier 1 (valeurs métier, biens supports, événements
 * redoutés), comme le rapport PDF (KO-C, recette 2026-12-16).
 *
 * Les libellés (noms de feuille, en-têtes) reprennent ceux du PDF
 * (`getPdfStrings(locale).a1`) : une seule source, 5 langues. Les textes saisis
 * passent par `sanitizeForSpreadsheet` (injection de formules, CWE-1236).
 */
import type ExcelJS from 'exceljs'
import { getPdfStrings } from '@/lib/pdf-i18n'
import { sanitizeForSpreadsheet as S } from '@/lib/spreadsheet-safe'

interface ValeurMetier { id?: string; nom?: string; type?: string; description?: string; responsable?: string }
interface BienSupport { nom?: string; type?: string; description?: string; valeurMetierIds?: string[]; valeurMetierId?: string }
interface EvenementRedoute { description?: string; impacts?: string[] | string; gravite?: number | null }

/** Sous-ensemble du cadrage lu par l'export (champs JSON Prisma). */
export interface CadrageAtelier1 {
  valeursMetier?: unknown
  biensSupports?: unknown
  evenementsRedoutes?: unknown
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } }
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

/** Nom de feuille Excel valide : sans `\ / ? * [ ] :`, 31 caractères au plus. */
function sheetName(label: string): string {
  return label.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)
}

function addSheet(wb: ExcelJS.Workbook, title: string, headers: string[], widths: number[], rows: (string | number)[][]) {
  const ws = wb.addWorksheet(sheetName(title))
  ws.columns = headers.map((header, i) => ({ header, key: `c${i}`, width: widths[i] ?? 20 }))
  for (const r of rows) ws.addRow(r)
  ws.getRow(1).eachCell(cell => {
    cell.fill = HEADER_FILL
    cell.font = HEADER_FONT
  })
  ws.getRow(1).height = 20
}

/** Ajoute les feuilles non vides de l'atelier 1 au classeur, libellées dans `locale`. */
export function addAtelier1Sheets(wb: ExcelJS.Workbook, cadrage: CadrageAtelier1 | null | undefined, locale: string, nbNiveaux = 4): void {
  const a1 = getPdfStrings(locale).a1
  const valeursMetier = asArray<ValeurMetier>(cadrage?.valeursMetier)
  const biensSupports = asArray<BienSupport>(cadrage?.biensSupports)
  const evenementsRedoutes = asArray<EvenementRedoute>(cadrage?.evenementsRedoutes)

  if (valeursMetier.length > 0) {
    addSheet(wb, a1.vm, a1.vmHeaders, [36, 18, 62, 22], valeursMetier.map(v => [
      S(v.nom ?? ''), S(v.type ?? ''), S(v.description ?? ''), S(v.responsable ?? ''),
    ]))
  }

  if (biensSupports.length > 0) {
    const vmNameById = new Map<string, string>()
    for (const v of valeursMetier) if (v.id) vmNameById.set(v.id, v.nom ?? '')
    const vmLinks = (b: BienSupport): string => {
      const ids = Array.isArray(b.valeurMetierIds) ? b.valeurMetierIds : (b.valeurMetierId ? [b.valeurMetierId] : [])
      return ids.map(id => vmNameById.get(id)).filter(Boolean).join(', ')
    }
    addSheet(wb, a1.bs, a1.bsHeaders, [36, 18, 62, 40], biensSupports.map(b => [
      S(b.nom ?? ''), S(b.type ?? ''), S(b.description ?? ''), S(vmLinks(b)),
    ]))
  }

  if (evenementsRedoutes.length > 0) {
    addSheet(wb, a1.er, a1.erHeaders, [62, 40, 12], evenementsRedoutes.map(e => [
      S(e.description ?? ''),
      S(Array.isArray(e.impacts) ? e.impacts.join(', ') : (e.impacts ?? '')),
      e.gravite ? `${e.gravite}/${nbNiveaux}` : '',
    ]))
  }
}
