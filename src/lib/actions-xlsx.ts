// ─── Export Excel de la feuille de route (« Un seul plan d'action », R6) ─────
// Une ligne par action (toutes origines réunies, références externes), puis une feuille des ajustements. Données déjà
// filtrées selon les droits par la route. Libellés de l'écran (t.plansActions) ; ceux propres au fichier sont ici, en 5 langues.
// Toute cellule passe par sanitizeForSpreadsheet (formules neutralisées). Testé : actions-xlsx.test.ts.
import ExcelJS from 'exceljs'
import { sanitizeForSpreadsheet as S } from './spreadsheet-safe'
import { originesDe, type ActionItem } from './action-items'
import { effectiveStatut } from './risk-action'
import type { IdentifiantExterne } from './strategie'
import type { Locale, Translations } from './i18n'

export const LIBELLES_EXPORT_ACTIONS: Record<Locale, { feuilleActions: string; feuilleAjustements: string; organisation: string; description: string; detail: string; ajustement: string; demandeur: string; demandeLe: string; motifRefus: string }> = {
  fr: { feuilleActions: 'Actions', feuilleAjustements: 'Ajustements', organisation: 'Organisation', description: 'Description', detail: 'Détail des origines', ajustement: 'Ajustement', demandeur: 'Demandeur', demandeLe: 'Demandé le', motifRefus: 'Motif du refus' },
  en: { feuilleActions: 'Actions', feuilleAjustements: 'Adjustments', organisation: 'Organisation', description: 'Description', detail: 'Origin details', ajustement: 'Adjustment', demandeur: 'Requested by', demandeLe: 'Requested on', motifRefus: 'Reason for refusal' },
  de: { feuilleActions: 'Maßnahmen', feuilleAjustements: 'Anpassungen', organisation: 'Organisation', description: 'Beschreibung', detail: 'Details zu den Ursprüngen', ajustement: 'Anpassung', demandeur: 'Angefragt von', demandeLe: 'Angefragt am', motifRefus: 'Ablehnungsgrund' },
  es: { feuilleActions: 'Acciones', feuilleAjustements: 'Ajustes', organisation: 'Organización', description: 'Descripción', detail: 'Detalle de los orígenes', ajustement: 'Ajuste', demandeur: 'Solicitado por', demandeLe: 'Solicitado el', motifRefus: 'Motivo del rechazo' },
  it: { feuilleActions: 'Azioni', feuilleAjustements: 'Adeguamenti', organisation: 'Organizzazione', description: 'Descrizione', detail: 'Dettaglio delle origini', ajustement: 'Adeguamento', demandeur: 'Richiesto da', demandeLe: 'Richiesto il', motifRefus: 'Motivo del rifiuto' },
}

export interface ReferenceExport { referenceInterne: string | null; identifiantsExternes: IdentifiantExterne[] | null; lienExterne: string | null }
export interface LigneActionExport { item: ActionItem; organisation: string; reference: ReferenceExport | null }
export interface LigneAjustementExport {
  action: string; organisation?: string; intitule: string; motif: string | null; origine: string | null; echeanceSouhaitee: Date | null
  statut: string; nouveau: boolean; demandeurNom: string | null; createdAt: Date; motifRefus: string | null
}

const jour = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')

function feuille(wb: ExcelJS.Workbook, nom: string, colonnes: [string, number][], lignes: (string | null)[][]) {
  const ws = wb.addWorksheet(nom)
  ws.columns = colonnes.map(([header, width]) => ({ header, width }))
  const head = ws.getRow(1)
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  head.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } } })
  for (const l of lignes) ws.addRow(l.map(S)).alignment = { wrapText: true, vertical: 'top' }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colonnes.length } }
}

export async function buildActionsXlsx(o: {
  t: Translations; locale: Locale; now: Date; organisation: string; lignes: LigneActionExport[]; ajustements: LigneAjustementExport[]
  /** Plusieurs organisations : colonne « Organisation » ajoutée. */
  consolide?: boolean
}): Promise<Buffer> {
  const L = LIBELLES_EXPORT_ACTIONS[o.locale], pa = o.t.plansActions, f = pa.fiche
  const code = (table: unknown, k: string) => (table as Record<string, string>)[k] ?? k
  const org = (nom: string | undefined): string[] => (o.consolide ? [nom ?? ''] : [])
  const colOrg: [string, number][] = o.consolide ? [[L.organisation, 26]] : []
  const wb = new ExcelJS.Workbook()
  wb.creator = 'ACRA — Augmented Cyber (& Business) Risk Analysis'; wb.created = o.now
  if (o.organisation) wb.title = o.organisation

  feuille(wb, L.feuilleActions, [
    ...colOrg, [pa.colTitre, 44], [L.description, 50], [pa.colOrigine, 24], [L.detail, 44], [pa.colPorteur, 24], [pa.colPriorite, 12], [pa.colStatut, 14],
    [pa.colEcheance, 14], [L.feuilleAjustements, 14], [pa.filterAxe, 30], [o.t.strategie.ui.referenceInterne, 20], [o.t.strategie.ui.identifiantsExternes, 30], [f.lienExterne, 40],
  ], o.lignes.map(({ item: i, organisation, reference: r }) => [
    ...org(organisation), i.titre, i.description,
    [...new Set(originesDe(i))].map(x => code(pa.origines, x)).join(', '),
    [...new Set((i.origines ?? []).map(x => x.libelle).filter(Boolean))].join('\n'),
    i.porteur, code(pa.priorites, i.priorite), code(pa.statuts, effectiveStatut(i, o.now)), jour(i.echeance),
    i.ajustements?.total ? String(i.ajustements.total) : '',
    (i.axes ?? []).map(a => a.axeTitre).join('\n'),
    r?.referenceInterne ?? '',
    (r?.identifiantsExternes ?? []).map(x => `${x.systeme} : ${x.valeur}`).join('\n'),
    r?.lienExterne ?? '',
  ]))

  feuille(wb, L.feuilleAjustements, [
    ...colOrg, [pa.colTitre, 44], [L.ajustement, 44], [f.raison, 44], [pa.colOrigine, 34], [f.dateSouhaitee, 16], [pa.colStatut, 14], [f.nouveau, 12],
    [L.demandeur, 24], [L.demandeLe, 14], [L.motifRefus, 34],
  ], o.ajustements.map(a => [
    ...org(a.organisation), a.action, a.intitule, a.motif, a.origine, jour(a.echeanceSouhaitee), code(f.statuts, a.statut), a.nouveau ? f.nouveau : '',
    a.demandeurNom, jour(a.createdAt), a.motifRefus,
  ]))
  return Buffer.from(await wb.xlsx.writeBuffer())
}
