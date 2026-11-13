// ─── Stratégie cyber / IT / résilience — export PRÉSENTATION (PPTX) (lot S4) ──
// Même maître « ACRA » et même charte que lib/projet-pptx : page de titre (type, période, statut, version,
// validation, référence interne et identifiants externes), synthèse de l'avancement (global et par axe), une diapo
// par axe (objectifs et actions rattachées, paginées au-delà de 12 actions ou 6 objectifs), feuille de route axe ×
// trimestre (paginée en colonnes et en lignes) et historique depuis la validation (15 dernières évolutions).
// Données préparées par lib/strategie-export (pur) ; rendu pptxgenjs (JS pur). Testé : strategie-export.test.ts.
import PptxGenJS from 'pptxgenjs'
import type { StrategieExportData, StrategieExportLabels } from './strategie-export'

const C = {
  primary: '4338CA', primaryDark: '312E81', ink: '111827', muted: '6B7280', danger: 'DC2626', ok: '16A34A', warn: 'D97706',
  white: 'FFFFFF', line: 'E5E7EB', softRed: 'FEE2E2', softAmber: 'FEF3C7', softGreen: 'DCFCE7', softBlue: 'E0E7FF', zebra: 'F9FAFB',
}
export const ACTIONS_PAR_DIAPO = 12
export const OBJECTIFS_PAR_DIAPO = 6
const AXES_PAR_SYNTHESE = 10
const COLONNES_PAR_DIAPO = 6
const LIGNES_PAR_DIAPO = 6

const decouper = <X>(l: X[], n: number): X[][] => (l.length ? Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n)) : [[]])

export async function renderStrategiePptx(d: StrategieExportData, L: StrategieExportLabels): Promise<Buffer> {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE' // 13.33 x 7.5 in
  pptx.defineSlideMaster({
    title: 'ACRA', background: { color: C.white },
    objects: [
      { rect: { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: C.primary } } },
      { line: { x: 0.5, y: 7.0, w: 12.33, h: 0, line: { color: C.line, width: 0.5 } } },
    ],
    slideNumber: { x: 12.4, y: 7.05, color: C.muted, fontSize: 8 },
  })
  const titre = (s: PptxGenJS.Slide, texte: string) => {
    s.addText(texte, { x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontSize: 24, bold: true, color: C.primaryDark, fit: 'shrink' })
    s.addText(`${d.titre} · ${d.version}`, { x: 0.5, y: 0.85, w: 12.3, h: 0.35, fontSize: 12, color: C.muted })
  }
  const suite = (t: string, pg: number) => (pg === 0 ? t : L.suite.replace('{titre}', t).replace('{n}', String(pg + 1)))
  const etat = (pct: number | null) => (pct == null ? 'neutre' : pct >= 75 ? 'ok' : pct >= 30 ? 'vigilance' : 'neutre') as 'ok' | 'vigilance' | 'neutre' | 'alerte'
  const tuile = (s: PptxGenJS.Slide, x: number, y: number, w: number, label: string, valeur: string, e: 'alerte' | 'vigilance' | 'ok' | 'neutre', sous?: string) => {
    const fond = { alerte: C.softRed, vigilance: C.softAmber, ok: C.softGreen, neutre: C.softBlue }[e]
    const couleur = { alerte: C.danger, vigilance: C.warn, ok: C.ok, neutre: C.primary }[e]
    s.addShape('roundRect', { x, y, w, h: 1.3, fill: { color: fond }, line: { color: fond }, rectRadius: 0.08 })
    s.addText(label, { x: x + 0.15, y: y + 0.08, w: w - 0.3, h: 0.35, fontSize: 10, color: C.ink })
    s.addText(valeur, { x: x + 0.15, y: y + 0.4, w: w - 0.3, h: 0.55, fontSize: 28, bold: true, color: couleur })
    if (sous) s.addText(sous, { x: x + 0.15, y: y + 0.93, w: w - 0.3, h: 0.3, fontSize: 8, color: C.muted })
  }
  const barre = (s: PptxGenJS.Slide, x: number, y: number, w: number, pct: number | null) => {
    s.addShape('rect', { x, y, w, h: 0.22, fill: { color: C.line }, line: { color: C.line } })
    if (pct) s.addShape('rect', { x, y, w: (w * Math.min(100, pct)) / 100, h: 0.22, fill: { color: pct >= 75 ? C.ok : pct >= 30 ? C.warn : C.primary }, line: { color: C.white, width: 0 } })
  }
  const entete = (cols: string[]) => cols.map(text => ({ text, options: { bold: true, color: C.white, fill: { color: C.primary }, fontSize: 10 } }))
  const fond = (k: number) => ({ fill: { color: k % 2 ? C.zebra : C.white } })
  const vide = (s: PptxGenJS.Slide, texte: string, x = 0.5, y = 1.5, w = 12.3) => s.addText(texte, { x, y, w, h: 0.5, fontSize: 12, italic: true, color: C.muted })

  // ── 1. Page de titre ───────────────────────────────────────────────────────
  const s1 = pptx.addSlide()
  s1.background = { color: C.primaryDark }
  s1.addShape('rect', { x: 0, y: 5.6, w: 13.33, h: 1.9, fill: { color: C.primary } })
  s1.addText(d.surtitre, { x: 0.7, y: 0.9, w: 11.9, h: 0.5, fontSize: 16, color: 'C7D2FE' })
  s1.addText(d.titre, { x: 0.7, y: 1.5, w: 11.9, h: 1.6, fontSize: 40, bold: true, color: C.white, valign: 'top', fit: 'shrink' })
  s1.addText(`${d.type} · ${L.periode} : ${d.periode}`, { x: 0.7, y: 3.3, w: 11.9, h: 0.4, fontSize: 15, color: 'E0E7FF' })
  s1.addText(`${d.statut} · ${d.version}`, { x: 0.7, y: 3.8, w: 11.9, h: 0.4, fontSize: 15, bold: true, color: C.white })
  const refs = [d.reference ? `${L.referenceInterne} : ${d.reference}` : null, d.identifiants ? `${L.identifiants} : ${d.identifiants}` : null].filter(Boolean).join('   ·   ')
  if (refs) s1.addText(refs, { x: 0.7, y: 4.4, w: 11.9, h: 0.6, fontSize: 12, color: 'E0E7FF', fit: 'shrink' })
  s1.addText(d.validation, { x: 0.7, y: 5.85, w: 11.9, h: 0.45, fontSize: 16, bold: true, color: C.white })
  s1.addText(L.genereLe.replace('{date}', d.dateGeneration), { x: 0.7, y: 6.5, w: 11.9, h: 0.3, fontSize: 10, color: 'C7D2FE' })

  // ── 2. Synthèse de l'avancement (global et par axe) ───────────────────────
  const g = d.global
  decouper(d.axes, AXES_PAR_SYNTHESE).forEach((axes, pg) => {
    const s = pptx.addSlide({ masterName: 'ACRA' })
    titre(s, suite(L.synthese, pg))
    tuile(s, 0.5, 1.4, 3.9, L.avancementGlobal, g.libellePct, etat(g.pct), g.detail)
    tuile(s, 4.7, 1.4, 3.9, L.enRetard.replace(/\s*[:：]?\s*\{n\}/, ''), String(g.enRetard), g.enRetard ? 'alerte' : 'ok')
    tuile(s, 8.9, 1.4, 3.9, L.objectifsEchus.replace(/\s*[:：]?\s*\{n\}/, ''), String(g.objectifsEchus), g.objectifsEchus ? 'vigilance' : 'ok')
    if (!axes.length) { vide(s, L.aucuneAction, 0.5, 3.0); return }
    axes.forEach((a, k) => {
      const y = 3.0 + k * 0.38
      s.addText(a.titre, { x: 0.5, y, w: 4.2, h: 0.3, fontSize: 11, color: C.ink, fit: 'shrink' })
      barre(s, 4.8, y + 0.04, 4.6, a.avancement.pct)
      const extra = [a.avancement.enRetard ? L.enRetard.replace('{n}', String(a.avancement.enRetard)) : '', a.avancement.objectifsEchus ? L.objectifsEchus.replace('{n}', String(a.avancement.objectifsEchus)) : ''].filter(Boolean).join(' · ')
      s.addText(`${a.avancement.libellePct} — ${a.avancement.detail}${extra ? ` · ${extra}` : ''}`, { x: 9.5, y, w: 3.3, h: 0.3, fontSize: 9, color: a.avancement.enRetard ? C.danger : C.muted, fit: 'shrink' })
    })
  })

  // ── 3+. Une diapo par axe : objectifs et actions rattachées (paginés) ──────
  for (const a of d.axes) {
    const pagesObj = decouper(a.objectifs, OBJECTIFS_PAR_DIAPO), pagesAct = decouper(a.actions, ACTIONS_PAR_DIAPO)
    const pages = Math.max(pagesObj.length, pagesAct.length)
    for (let pg = 0; pg < pages; pg++) {
      const s = pptx.addSlide({ masterName: 'ACRA' })
      titre(s, suite(a.titre, pg))
      s.addText(`${L.avancement} : ${a.avancement.libellePct} — ${a.avancement.detail}${a.identifiants ? `   ·   ${L.identifiants} : ${a.identifiants}` : ''}`, { x: 0.5, y: 1.25, w: 12.3, h: 0.3, fontSize: 10, color: C.muted, fit: 'shrink' })
      const objs = pagesObj[pg] ?? [], acts = pagesAct[pg] ?? []
      s.addText(L.objectifs, { x: 0.5, y: 1.6, w: 5.9, h: 0.3, fontSize: 12, bold: true, color: C.primaryDark })
      if (objs.length) {
        s.addTable([entete([L.colObjectif, L.indicateur, L.cible, L.echeance, L.identifiants]), ...objs.map((o, k) => [
          { text: o.titre, options: { fontSize: 9, bold: true, color: C.ink, ...fond(k) } },
          { text: o.indicateur, options: { fontSize: 8, color: C.ink, ...fond(k) } },
          { text: o.cible, options: { fontSize: 8, ...fond(k) } },
          { text: o.echeance, options: { fontSize: 8, ...fond(k) } },
          { text: o.identifiants, options: { fontSize: 8, color: C.muted, ...fond(k) } },
        ])], { x: 0.5, y: 1.95, w: 5.9, colW: [1.6, 1.5, 0.8, 0.9, 1.1], border: { type: 'solid', color: C.line, pt: 0.5 }, autoPage: false })
      } else vide(s, pg === 0 ? L.aucunObjectif : '—', 0.5, 1.95, 5.9)
      s.addText(L.colAction, { x: 6.6, y: 1.6, w: 6.2, h: 0.3, fontSize: 12, bold: true, color: C.primaryDark })
      if (acts.length) {
        s.addTable([entete([L.colAction, L.colStatut, L.colEcheance, L.colPorteur]), ...acts.map((x, k) => [
          { text: x.titre, options: { fontSize: 9, color: C.ink, ...fond(k) } },
          { text: x.statut, options: { fontSize: 8, ...fond(k) } },
          { text: `${x.echeance}${x.enRetard ? ` · ${L.retard}` : ''}`, options: { fontSize: 8, bold: x.enRetard, color: x.enRetard ? C.danger : C.ink, ...fond(k) } },
          { text: x.porteur, options: { fontSize: 8, ...fond(k) } },
        ])], { x: 6.6, y: 1.95, w: 6.2, colW: [2.7, 1.0, 1.3, 1.2], border: { type: 'solid', color: C.line, pt: 0.5 }, autoPage: false })
      } else vide(s, pg === 0 ? L.aucuneAction : '—', 6.6, 1.95, 6.2)
    }
  }

  // ── Feuille de route : grille axe × trimestre (paginée en colonnes et lignes) ─
  const G = d.grille
  const blocsCol = decouper(G.colonnes.map((_, i) => i), COLONNES_PAR_DIAPO)
  const blocsLig = decouper(G.lignes, LIGNES_PAR_DIAPO)
  if (!G.lignes.length) {
    const s = pptx.addSlide({ masterName: 'ACRA' })
    titre(s, L.feuilleRoute)
    vide(s, L.aucunAxe)
  } else {
    let page = 0
    for (const lignes of blocsLig) for (const cols of blocsCol) {
      const s = pptx.addSlide({ masterName: 'ACRA' })
      titre(s, suite(L.feuilleRoute, page++))
      const note = G.tronquee ?? (G.vide ? L.grilleVide : null)
      if (note) s.addText(note, { x: 0.5, y: 1.2, w: 12.3, h: 0.3, fontSize: 10, italic: true, color: C.warn })
      const larg = (12.3 - 2.0) / cols.length
      s.addTable([entete([L.colAxe, ...cols.map(i => G.colonnes[i])]), ...lignes.map((l, k) => [
        { text: l.axe, options: { fontSize: 9, bold: true, color: C.ink, ...fond(k) } },
        ...cols.map(i => {
          const c = l.cellules[i] ?? []
          return { text: c.map(j => j.texte).join('\n'), options: { fontSize: 8, color: c.some(j => j.enRetard) ? C.danger : C.ink, valign: 'top' as const, ...fond(k) } }
        }),
      ])], { x: 0.5, y: 1.55, w: 12.3, colW: [2.0, ...cols.map(() => larg)], border: { type: 'solid', color: C.line, pt: 0.5 }, autoPage: false })
    }
  }

  // ── Historique depuis la validation (15 dernières évolutions) ─────────────
  const sh = pptx.addSlide({ masterName: 'ACRA' })
  titre(sh, L.historique)
  if (d.historique.length) {
    sh.addText(L.historiqueSous.replace('{n}', String(d.historique.length)), { x: 0.5, y: 1.2, w: 12.3, h: 0.3, fontSize: 10, color: C.muted })
    sh.addTable([entete([L.colType, L.colDate, L.colJustification]), ...d.historique.map((e, k) => [
      { text: e.type, options: { fontSize: 8, ...fond(k) } },
      { text: e.date, options: { fontSize: 8, ...fond(k) } },
      { text: e.justification.length > 220 ? `${e.justification.slice(0, 217)}…` : e.justification, options: { fontSize: 8, color: C.ink, ...fond(k) } },
    ])], { x: 0.5, y: 1.55, w: 12.3, colW: [2.6, 1.3, 8.4], border: { type: 'solid', color: C.line, pt: 0.5 }, autoPage: false })
  } else vide(sh, L.aucuneEvolution, 0.5, 1.6)

  return await pptx.write({ outputType: 'nodebuffer' }) as Buffer
}
