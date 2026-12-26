// ─── Export Excel d'une analyse EBIOS RM — classeur complet localisé ───
/**
 * analyse-xlsx.ts — Construit le classeur Excel d'export d'une analyse EBIOS RM
 * (résumé, atelier 1, sources de risque, scénarios, risques, mesures, parties
 * prenantes, conformité au socle, révisions), libellé dans la langue de
 * l'utilisateur (limites connues 1.0.6 : feuilles autres que l'atelier 1 en français).
 *
 * - Noms de feuilles, en-têtes et libellés du résumé : `XLSX_LABELS` (5 langues).
 * - Valeurs codées (statut, stratégie, catégorie de source, type de partie
 *   prenante, type et statut de mesure, statut de conformité, cycle de révision) :
 *   clés i18n existantes ; une valeur inconnue (saisie libre) reste telle quelle.
 * - Contenus saisis par l'utilisateur : jamais retraduits, toujours passés par
 *   `sanitizeForSpreadsheet` (injection de formules, CWE-1236).
 */
import ExcelJS from 'exceljs'
import { getT, LOCALES, type Locale } from '@/lib/i18n'
import { getPdfStrings } from '@/lib/pdf-i18n'
import { sanitizeForSpreadsheet as S } from '@/lib/spreadsheet-safe'
import { patternLabel, patternsOf } from '@/lib/patterns-archi'
import { addAtelier1Sheets, type CadrageAtelier1 } from '@/lib/analyse-xlsx-atelier1'

/** Sous-ensemble de l'analyse (avec ses relations) lu par l'export Excel. */
export interface AnalyseXlsx {
  nom: string
  organisation?: string | null
  secteur?: string | null
  statut: string
  patternsArchi?: unknown
  createdAt: Date | string
  updatedAt: Date | string
  cadrage?: unknown
  sourcesRisque: { nom: string; categorie: string | null; pertinence: number; retenu: boolean; objectifsVises: unknown }[]
  scenariosStrategiques: { nom: string; vraisemblance: number; gravite: number; niveauRisque: number; retenu: boolean; description: string | null }[]
  scenariosOperationnels: { nom: string; vraisemblance: number; gravite: number; description: string | null }[]
  risques: { nom: string; gravite: number; vraisemblance: number; niveauRisque: number; strategie: string | null; niveauResiduel: number | null; description: string | null }[]
  mesures: { nom: string; type: string | null; priorite: number; statut: string; responsable: string | null; entite?: string | null; echeance: Date | string | null; description: string | null }[]
  partiesPrenantes: { nom: string; type: string; exposition: number; fiabilite: number; dependance: number; penetration: number; maturite: number; confiance: number }[]
  revisions: { version: string; createdAt: Date | string; cycle?: string | null; note: string | null }[]
}

interface XlsxLabels {
  sheets: { resume: string; sr: string; ss: string; so: string; risques: string; mesures: string; pp: string; socle: string; revisions: string }
  resume: {
    title: string; analysisName: string; organisation: string; secteur: string; patterns: string; perimetre: string
    statut: string; createdOn: string; updatedOn: string; stats: string
    srRetenues: string; ssRetenus: string; so: string; risques: string; mesures: string
  }
  h: {
    nom: string; categorie: string; pertinence: string; retenu: string; objectifs: string
    vraisemblance: string; gravite: string; niveauRisque: string; description: string; strategie: string; niveauResiduel: string
    type: string; priorite: string; statut: string; responsable: string; entite: string; echeance: string
    dependance: string; penetration: string; maturite: string; confiance: string; exposition: string; fiabilite: string; menace: string
    reference: string; version: string; date: string; cycle: string; note: string
  }
}

const FR: XlsxLabels = {
  sheets: { resume: 'Résumé', sr: 'Sources de risque', ss: 'Scénarios stratégiques', so: 'Scénarios opérationnels', risques: 'Risques', mesures: 'Mesures de sécurité', pp: 'Parties prenantes', socle: 'Conformité socle', revisions: 'Révisions' },
  resume: {
    title: 'ACRA — Analyse de risques EBIOS RM', analysisName: "Nom de l'analyse", organisation: 'Organisation', secteur: 'Secteur', patterns: "Patterns d'architecture", perimetre: 'Périmètre',
    statut: 'Statut', createdOn: 'Date de création', updatedOn: 'Dernière mise à jour', stats: 'Statistiques',
    srRetenues: 'Sources de risque retenues', ssRetenus: 'Scénarios stratégiques retenus', so: 'Scénarios opérationnels', risques: 'Risques identifiés', mesures: 'Mesures de sécurité',
  },
  h: {
    nom: 'Nom', categorie: 'Catégorie', pertinence: 'Pertinence', retenu: 'Retenu', objectifs: 'Objectifs visés',
    vraisemblance: 'Vraisemblance', gravite: 'Gravité', niveauRisque: 'Niveau risque', description: 'Description', strategie: 'Stratégie', niveauResiduel: 'Niveau résiduel',
    type: 'Type', priorite: 'Priorité', statut: 'Statut', responsable: 'Responsable', entite: 'Entité', echeance: 'Échéance',
    dependance: 'Dépendance', penetration: 'Pénétration', maturite: 'Maturité', confiance: 'Confiance', exposition: 'Exposition', fiabilite: 'Fiabilité', menace: 'Menace',
    reference: 'Référence', version: 'Version', date: 'Date', cycle: 'Cycle', note: 'Note',
  },
}

const EN: XlsxLabels = {
  sheets: { resume: 'Summary', sr: 'Risk origins', ss: 'Strategic scenarios', so: 'Operational scenarios', risques: 'Risks', mesures: 'Security measures', pp: 'Stakeholders', socle: 'Baseline compliance', revisions: 'Revisions' },
  resume: {
    title: 'ACRA — EBIOS RM risk analysis', analysisName: 'Analysis name', organisation: 'Organisation', secteur: 'Sector', patterns: 'Architecture patterns', perimetre: 'Scope',
    statut: 'Status', createdOn: 'Created on', updatedOn: 'Last updated', stats: 'Statistics',
    srRetenues: 'Selected risk origins', ssRetenus: 'Selected strategic scenarios', so: 'Operational scenarios', risques: 'Identified risks', mesures: 'Security measures',
  },
  h: {
    nom: 'Name', categorie: 'Category', pertinence: 'Relevance', retenu: 'Selected', objectifs: 'Targeted objectives',
    vraisemblance: 'Likelihood', gravite: 'Severity', niveauRisque: 'Risk level', description: 'Description', strategie: 'Strategy', niveauResiduel: 'Residual level',
    type: 'Type', priorite: 'Priority', statut: 'Status', responsable: 'Owner', entite: 'Entity', echeance: 'Due date',
    dependance: 'Dependency', penetration: 'Penetration', maturite: 'Maturity', confiance: 'Trust', exposition: 'Exposure', fiabilite: 'Reliability', menace: 'Threat',
    reference: 'Reference', version: 'Version', date: 'Date', cycle: 'Cycle', note: 'Note',
  },
}

const DE: XlsxLabels = {
  sheets: { resume: 'Zusammenfassung', sr: 'Risikoquellen', ss: 'Strategische Szenarien', so: 'Operative Szenarien', risques: 'Risiken', mesures: 'Sicherheitsmaßnahmen', pp: 'Stakeholder', socle: 'Konformität Sicherheitsbasis', revisions: 'Revisionen' },
  resume: {
    title: 'ACRA — EBIOS-RM-Risikoanalyse', analysisName: 'Name der Analyse', organisation: 'Organisation', secteur: 'Branche', patterns: 'Architekturmuster', perimetre: 'Umfang',
    statut: 'Status', createdOn: 'Erstellt am', updatedOn: 'Zuletzt aktualisiert', stats: 'Statistiken',
    srRetenues: 'Ausgewählte Risikoquellen', ssRetenus: 'Ausgewählte strategische Szenarien', so: 'Operative Szenarien', risques: 'Identifizierte Risiken', mesures: 'Sicherheitsmaßnahmen',
  },
  h: {
    nom: 'Name', categorie: 'Kategorie', pertinence: 'Relevanz', retenu: 'Ausgewählt', objectifs: 'Angestrebte Ziele',
    vraisemblance: 'Wahrscheinlichkeit', gravite: 'Schweregrad', niveauRisque: 'Risikostufe', description: 'Beschreibung', strategie: 'Strategie', niveauResiduel: 'Reststufe',
    type: 'Typ', priorite: 'Priorität', statut: 'Status', responsable: 'Verantwortlich', entite: 'Einheit', echeance: 'Fälligkeit',
    dependance: 'Abhängigkeit', penetration: 'Durchdringung', maturite: 'Reife', confiance: 'Vertrauen', exposition: 'Exposition', fiabilite: 'Zuverlässigkeit', menace: 'Bedrohung',
    reference: 'Referenz', version: 'Version', date: 'Datum', cycle: 'Zyklus', note: 'Notiz',
  },
}

const ES: XlsxLabels = {
  sheets: { resume: 'Resumen', sr: 'Fuentes de riesgo', ss: 'Escenarios estratégicos', so: 'Escenarios operativos', risques: 'Riesgos', mesures: 'Medidas de seguridad', pp: 'Partes interesadas', socle: 'Conformidad con la base', revisions: 'Revisiones' },
  resume: {
    title: 'ACRA — Análisis de riesgos EBIOS RM', analysisName: 'Nombre del análisis', organisation: 'Organización', secteur: 'Sector', patterns: 'Patrones de arquitectura', perimetre: 'Alcance',
    statut: 'Estado', createdOn: 'Fecha de creación', updatedOn: 'Última actualización', stats: 'Estadísticas',
    srRetenues: 'Fuentes de riesgo seleccionadas', ssRetenus: 'Escenarios estratégicos seleccionados', so: 'Escenarios operativos', risques: 'Riesgos identificados', mesures: 'Medidas de seguridad',
  },
  h: {
    nom: 'Nombre', categorie: 'Categoría', pertinence: 'Pertinencia', retenu: 'Seleccionado', objectifs: 'Objetivos perseguidos',
    vraisemblance: 'Verosimilitud', gravite: 'Gravedad', niveauRisque: 'Nivel de riesgo', description: 'Descripción', strategie: 'Estrategia', niveauResiduel: 'Nivel residual',
    type: 'Tipo', priorite: 'Prioridad', statut: 'Estado', responsable: 'Responsable', entite: 'Entidad', echeance: 'Vencimiento',
    dependance: 'Dependencia', penetration: 'Penetración', maturite: 'Madurez', confiance: 'Confianza', exposition: 'Exposición', fiabilite: 'Fiabilidad', menace: 'Amenaza',
    reference: 'Referencia', version: 'Versión', date: 'Fecha', cycle: 'Ciclo', note: 'Nota',
  },
}

const IT: XlsxLabels = {
  sheets: { resume: 'Sintesi', sr: 'Fonti di rischio', ss: 'Scenari strategici', so: 'Scenari operativi', risques: 'Rischi', mesures: 'Misure di sicurezza', pp: 'Parti interessate', socle: 'Conformità alla base', revisions: 'Revisioni' },
  resume: {
    title: 'ACRA — Analisi dei rischi EBIOS RM', analysisName: "Nome dell'analisi", organisation: 'Organizzazione', secteur: 'Settore', patterns: 'Pattern architetturali', perimetre: 'Perimetro',
    statut: 'Stato', createdOn: 'Data di creazione', updatedOn: 'Ultimo aggiornamento', stats: 'Statistiche',
    srRetenues: 'Fonti di rischio selezionate', ssRetenus: 'Scenari strategici selezionati', so: 'Scenari operativi', risques: 'Rischi identificati', mesures: 'Misure di sicurezza',
  },
  h: {
    nom: 'Nome', categorie: 'Categoria', pertinence: 'Pertinenza', retenu: 'Selezionato', objectifs: 'Obiettivi perseguiti',
    vraisemblance: 'Verosimiglianza', gravite: 'Gravità', niveauRisque: 'Livello di rischio', description: 'Descrizione', strategie: 'Strategia', niveauResiduel: 'Livello residuo',
    type: 'Tipo', priorite: 'Priorità', statut: 'Stato', responsable: 'Responsabile', entite: 'Entità', echeance: 'Scadenza',
    dependance: 'Dipendenza', penetration: 'Penetrazione', maturite: 'Maturità', confiance: 'Fiducia', exposition: 'Esposizione', fiabilite: 'Affidabilità', menace: 'Minaccia',
    reference: 'Riferimento', version: 'Versione', date: 'Data', cycle: 'Ciclo', note: 'Nota',
  },
}

const LABELS: Record<Locale, XlsxLabels> = { fr: FR, en: EN, de: DE, es: ES, it: IT }

/** Langue de l'export : `?lang=` valide en priorité, sinon langue de l'utilisateur, sinon fr. */
export function resolveExportLocale(langParam: string | null | undefined, userLocale: string | null | undefined): Locale {
  if (langParam && (LOCALES as string[]).includes(langParam)) return langParam as Locale
  if (userLocale && (LOCALES as string[]).includes(userLocale)) return userLocale as Locale
  return 'fr'
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } }
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }

function styleHeaderRow(ws: ExcelJS.Worksheet) {
  ws.getRow(1).eachCell((cell: ExcelJS.Cell) => {
    cell.fill = HEADER_FILL
    cell.font = HEADER_FONT
    cell.alignment = { vertical: 'middle', wrapText: false }
  })
  ws.getRow(1).height = 20
}

/** Nom de feuille Excel valide : sans `\ / ? * [ ] :`, 31 caractères au plus. */
const sheetName = (label: string) => label.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)

/** Libellé traduit d'une valeur codée ; une valeur inconnue (saisie libre) est rendue telle quelle. */
const code = (map: Record<string, string> | undefined, v: string | null | undefined): string => (v ? (map?.[v] ?? v) : '')

/** Classeur Excel complet d'une analyse, libellé dans `locale` (repli fr). */
export function buildAnalyseWorkbook(analyse: AnalyseXlsx, localeIn: string, nbNiveaux = 4): ExcelJS.Workbook {
  const locale = resolveExportLocale(localeIn, null)
  const L = LABELS[locale]
  const t = getT(locale)
  const pdf = getPdfStrings(locale)
  const date = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString(pdf.dateLocale) : '')
  const yesNo = (b: boolean) => (b ? t.yes : t.no)
  const cats = Object.fromEntries(Object.entries(t.workshop.a2.cats as Record<string, { label: string }>).map(([k, v]) => [k, v.label]))
  const ppTypes = t.workshop.a3.ppTypes as Record<string, string>
  const mesureTypes = t.actions.type as Record<string, string>
  const mesureStatuts = t.actions.statut as Record<string, string>
  const conformiteStatuts = t.conformite.statuts as Record<string, string>

  const wb = new ExcelJS.Workbook()
  wb.creator = 'ACRA — Augmented Cyber (& Business) Risk Analysis'
  wb.created = new Date()
  wb.modified = new Date()

  // ── Résumé ─────────────────────────────────────────────────────────
  const wsResume = wb.addWorksheet(sheetName(L.sheets.resume))
  wsResume.columns = [{ key: 'champ', width: 32 }, { key: 'valeur', width: 52 }]
  const cadrage = analyse.cadrage as { perimetre?: string } | null | undefined
  const R = L.resume
  wsResume.addRows([
    [R.title, ''],
    ['', ''],
    [R.analysisName, S(analyse.nom)],
    [R.organisation, S(analyse.organisation ?? '')],
    [R.secteur, S(analyse.secteur ?? '')],
    [R.patterns, S(patternsOf(analyse).map(c => patternLabel(c, locale)).join(' ; '))],
    [R.perimetre, S(cadrage?.perimetre ?? '')],
    [R.statut, code(t.statusLabels, analyse.statut)],
    [R.createdOn, date(analyse.createdAt)],
    [R.updatedOn, date(analyse.updatedAt)],
    ['', ''],
    [R.stats, ''],
    [R.srRetenues, analyse.sourcesRisque.filter(s => s.retenu).length],
    [R.ssRetenus, analyse.scenariosStrategiques.filter(s => s.retenu).length],
    [R.so, analyse.scenariosOperationnels.length],
    [R.risques, analyse.risques.length],
    [R.mesures, analyse.mesures.length],
  ])
  wsResume.getCell('A1').font = { bold: true, size: 13 }

  // ── Atelier 1 (KO-C, parité avec le PDF) ──────────────────────────
  addAtelier1Sheets(wb, analyse.cadrage as CadrageAtelier1 | null, locale, nbNiveaux)

  const H = L.h
  // ── Sources de risque ─────────────────────────────────────────────
  const wsSR = wb.addWorksheet(sheetName(L.sheets.sr))
  wsSR.columns = [
    { header: H.nom, key: 'nom', width: 42 }, { header: H.categorie, key: 'cat', width: 22 },
    { header: H.pertinence, key: 'pert', width: 13 }, { header: H.retenu, key: 'ret', width: 11 },
    { header: H.objectifs, key: 'ovs', width: 62 },
  ]
  analyse.sourcesRisque.forEach(sr => wsSR.addRow({
    nom: S(sr.nom), cat: S(code(cats, sr.categorie)), pert: sr.pertinence, ret: yesNo(sr.retenu),
    ovs: S(((sr.objectifsVises as { nom: string }[] | null) || []).map(o => o.nom).join(', ')),
  }))
  styleHeaderRow(wsSR)

  // ── Scénarios stratégiques ────────────────────────────────────────
  const wsSS = wb.addWorksheet(sheetName(L.sheets.ss))
  wsSS.columns = [
    { header: H.nom, key: 'nom', width: 42 }, { header: H.vraisemblance, key: 'vrai', width: 15 },
    { header: H.gravite, key: 'grav', width: 11 }, { header: H.niveauRisque, key: 'niv', width: 14 },
    { header: H.retenu, key: 'ret', width: 11 }, { header: H.description, key: 'desc', width: 62 },
  ]
  analyse.scenariosStrategiques.forEach(ss => wsSS.addRow({
    nom: S(ss.nom), vrai: ss.vraisemblance, grav: ss.gravite, niv: ss.niveauRisque, ret: yesNo(ss.retenu), desc: S(ss.description ?? ''),
  }))
  styleHeaderRow(wsSS)

  // ── Scénarios opérationnels ───────────────────────────────────────
  const wsSO = wb.addWorksheet(sheetName(L.sheets.so))
  wsSO.columns = [
    { header: H.nom, key: 'nom', width: 42 }, { header: H.vraisemblance, key: 'vrai', width: 15 },
    { header: H.gravite, key: 'grav', width: 11 }, { header: H.description, key: 'desc', width: 62 },
  ]
  analyse.scenariosOperationnels.forEach(so => wsSO.addRow({
    nom: S(so.nom), vrai: so.vraisemblance, grav: so.gravite, desc: S(so.description ?? ''),
  }))
  styleHeaderRow(wsSO)

  // ── Risques ───────────────────────────────────────────────────────
  const wsR = wb.addWorksheet(sheetName(L.sheets.risques))
  wsR.columns = [
    { header: H.nom, key: 'nom', width: 42 }, { header: H.gravite, key: 'grav', width: 11 },
    { header: H.vraisemblance, key: 'vrai', width: 15 }, { header: H.niveauRisque, key: 'niv', width: 14 },
    { header: H.strategie, key: 'strat', width: 15 }, { header: H.niveauResiduel, key: 'resid', width: 16 },
    { header: H.description, key: 'desc', width: 62 },
  ]
  analyse.risques.forEach(r => wsR.addRow({
    nom: S(r.nom), grav: r.gravite, vrai: r.vraisemblance, niv: r.niveauRisque,
    strat: S(code(t.strategyLabels, r.strategie)), resid: r.niveauResiduel ?? '', desc: S(r.description ?? ''),
  }))
  styleHeaderRow(wsR)

  // ── Mesures de sécurité ───────────────────────────────────────────
  const wsM = wb.addWorksheet(sheetName(L.sheets.mesures))
  wsM.columns = [
    { header: H.nom, key: 'nom', width: 42 }, { header: H.type, key: 'type', width: 18 },
    { header: H.priorite, key: 'prio', width: 11 }, { header: H.statut, key: 'stat', width: 14 },
    { header: H.responsable, key: 'resp', width: 22 }, { header: H.entite, key: 'ent', width: 18 },
    { header: H.echeance, key: 'ech', width: 14 }, { header: H.description, key: 'desc', width: 62 },
  ]
  analyse.mesures.forEach(m => wsM.addRow({
    nom: S(m.nom), type: S(code(mesureTypes, m.type)), prio: `P${m.priorite}`, stat: S(code(mesureStatuts, m.statut)),
    resp: S(m.responsable ?? ''), ent: S(m.entite ?? ''), ech: date(m.echeance), desc: S(m.description ?? ''),
  }))
  styleHeaderRow(wsM)

  // ── Parties prenantes ─────────────────────────────────────────────
  if (analyse.partiesPrenantes.length > 0) {
    const wsPP = wb.addWorksheet(sheetName(L.sheets.pp))
    wsPP.columns = [
      { header: H.nom, key: 'nom', width: 42 }, { header: H.type, key: 'type', width: 18 },
      { header: H.dependance, key: 'dep', width: 12 }, { header: H.penetration, key: 'pen', width: 12 },
      { header: H.maturite, key: 'mat', width: 12 }, { header: H.confiance, key: 'conf', width: 12 },
      { header: H.exposition, key: 'exp', width: 12 }, { header: H.fiabilite, key: 'fid', width: 12 },
      { header: H.menace, key: 'men', width: 10 },
    ]
    analyse.partiesPrenantes.forEach(pp => wsPP.addRow({
      nom: S(pp.nom), type: S(code(ppTypes, pp.type)),
      dep: pp.dependance, pen: pp.penetration, mat: pp.maturite, conf: pp.confiance,
      exp: pp.exposition, fid: pp.fiabilite,
      men: Number((pp.exposition / pp.fiabilite).toFixed(2)),
    }))
    styleHeaderRow(wsPP)
  }

  // ── Conformité au socle (cohérence avec PDF/CSV) ──────────────────
  const socle = (analyse.cadrage as { socleSecurite?: { ref?: string; nom?: string; statut?: string }[] } | null | undefined)?.socleSecurite ?? []
  if (socle.length > 0) {
    const wsSocle = wb.addWorksheet(sheetName(L.sheets.socle))
    wsSocle.columns = [{ header: H.reference, key: 'ref', width: 24 }, { header: H.statut, key: 'statut', width: 18 }]
    socle.forEach(e => wsSocle.addRow({ ref: S(e.ref ?? e.nom ?? ''), statut: S(code(conformiteStatuts, e.statut)) }))
    styleHeaderRow(wsSocle)
  }

  // ── Révisions ─────────────────────────────────────────────────────
  if (analyse.revisions.length > 0) {
    const wsRev = wb.addWorksheet(sheetName(L.sheets.revisions))
    wsRev.columns = [
      { header: H.version, key: 'version', width: 12 }, { header: H.date, key: 'date', width: 14 },
      { header: H.cycle, key: 'cycle', width: 16 }, { header: H.note, key: 'note', width: 62 },
    ]
    analyse.revisions.forEach(rev => wsRev.addRow({
      version: S(rev.version), date: date(rev.createdAt), cycle: S(code(pdf.cover.revisionCycles, rev.cycle)), note: S(rev.note ?? ''),
    }))
    styleHeaderRow(wsRev)
  }

  return wb
}
