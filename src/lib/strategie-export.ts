// ─── Stratégie — données des exports PPTX et PDF (lot S4) ────────────────────
// Prépare, traduit et formate (dates dans la langue, UTC) le contenu commun aux deux exports : page de titre (type,
// période, statut, version, validation, référence interne et identifiants externes), avancement global et par axe,
// objectifs (indicateur, cible, échéance, identifiants internes) et actions rattachées visibles, grille axe × trimestre
// (feuille de route, lib/strategie-feuille-route) et 15 dernières évolutions. Pur, sans rendu ni DB : consommé par
// lib/strategie-pptx (pptxgenjs) et lib/strategie-pdf (@react-pdf/renderer). Testé : strategie-export.test.ts.
import type { Translations } from '@/lib/i18n'
import { lireIdentifiantsExternes } from './strategie'
import { feuilleDeRouteStrategie, TRIMESTRES_MAX, type ActionFeuilleSource, type AxeFeuilleSource, type Avancement, type Jalon, type ObjectifFeuilleSource } from './strategie-feuille-route'

type T = Translations
type DateLike = Date | string | null | undefined
export const HISTORIQUE_EXPORT_MAX = 15
/** Jalons affichés par cellule de la grille (au-delà : « +N autres ») — une ligne d'axe doit tenir sur une page / diapo. */
export const JALONS_PAR_CELLULE = 10
/** Marqueurs de jalons, présents dans WinAnsi (police PDF par défaut : Helvetica) — « ◆ » n'y est pas. */
export const MARQUEURS = { objectif: '»', action: '•' } as const

interface IdsSource { referenceInterne?: string | null; identifiantsExternes?: unknown }
export interface StrategieExportSource {
  strategie: IdsSource & {
    titre: string; type: string; statut: string; version: number; description?: string | null
    periodeDebut?: DateLike; periodeFin?: DateLike; valideeLe?: DateLike
  }
  valideeParNom: string | null
  axes: (Omit<AxeFeuilleSource, 'objectifs'> & IdsSource & { objectifs: (ObjectifFeuilleSource & IdsSource & { indicateur?: string | null; cible?: string | null })[] })[]
  /** Actions VISIBLES du demandeur (gatherActionItems). */
  actions: ActionFeuilleSource[]
  evolutions: { type: string; createdAt: Date | string; justification: string }[]
}

export interface AvancementTexte { pct: number | null; libellePct: string; detail: string; enRetard: number; objectifsEchus: number }
export interface CelluleGrille { texte: string; enRetard: boolean }
export interface StrategieExportData {
  surtitre: string; titre: string; description: string | null; type: string; periode: string; statut: string; version: string
  validation: string; reference: string | null; identifiants: string | null; dateGeneration: string
  global: AvancementTexte
  axes: {
    titre: string; identifiants: string | null; avancement: AvancementTexte
    objectifs: { titre: string; indicateur: string; cible: string; echeance: string; identifiants: string }[]
    actions: { titre: string; statut: string; echeance: string; porteur: string; enRetard: boolean }[]
  }[]
  grille: { colonnes: string[]; lignes: { axe: string; cellules: CelluleGrille[][] }[]; tronquee: string | null; vide: boolean }
  historique: { type: string; date: string; justification: string }[]
}

/** Libellés des supports (en-têtes, titres de diapo), tirés du dictionnaire de la langue (t.strategie). */
export function labelsStrategieExport(t: T) {
  const f = t.strategie.feuilleRoute, x = f.export, u = t.strategie.ui, h = u.historique
  return {
    surtitre: x.surtitre, synthese: x.synthese, suite: x.suite, historique: x.historique, historiqueSous: x.historiqueSous,
    genereLe: x.genereLe, identifiants: x.identifiants, aucunObjectif: x.aucunObjectif, periode: x.periode, statut: x.statut, type: x.type,
    feuilleRoute: f.titre, colAxe: f.colAxe, avancement: f.avancement, avancementGlobal: f.avancementGlobal, aucuneAction: f.aucuneAction,
    enRetard: f.enRetard, objectifsEchus: f.objectifsEchus, grilleVide: f.grilleVide, retard: f.retard,
    actions: f.actions, colAction: f.colAction, colStatut: f.colStatut, colEcheance: f.colEcheance, colPorteur: f.colPorteur,
    aucunAxe: u.aucunAxe, objectifs: u.objectifs, colObjectif: u.titreObjectif, indicateur: u.indicateur, cible: u.cible, echeance: u.echeance, referenceInterne: u.referenceInterne,
    colType: h.colType, colDate: h.colDate, colJustification: h.colJustification, aucuneEvolution: h.vide,
  }
}
export type StrategieExportLabels = ReturnType<typeof labelsStrategieExport>

/** Nom de fichier sûr : `strategie-<slug>-v<version>.<ext>` (minuscules, sans accents ni caractères spéciaux). */
export function nomFichierStrategie(titre: string, version: number, ext: 'pptx' | 'pdf'): string {
  const slug = titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'strategie'
  // Préfixe « strategie- » sans doublon quand le titre commence déjà par « Stratégie ».
  const base = slug === 'strategie' || slug.startsWith('strategie-') ? slug : `strategie-${slug}`
  return `${base}-v${Math.max(1, Math.trunc(version) || 1)}.${ext}`
}

const identifiants = (x: IdsSource): string | null => {
  const parts = [x.referenceInterne?.trim() || null, ...(lireIdentifiantsExternes(x.identifiantsExternes) ?? []).map(e => `${e.systeme} ${e.valeur}`)].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** Fuseau IANA transmis par le navigateur ; inconnu ou absent → UTC. */
export function fuseauValide(tz: string | null | undefined): string {
  try { return tz ? new Intl.DateTimeFormat('fr', { timeZone: tz }).resolvedOptions().timeZone : 'UTC' } catch { return 'UTC' }
}

export function donneesStrategieExport({ strategie: s, valideeParNom, axes, actions, evolutions, t, locale, now, fuseau = 'UTC' }: StrategieExportSource & { t: T; locale: string; now: Date; fuseau?: string }): StrategieExportData {
  const f = t.strategie.feuilleRoute, x = f.export
  const date = (d: DateLike) => (d ? new Date(d).toLocaleDateString(locale, { timeZone: 'UTC' }) : '—')
  // Instants (validation, évolutions, génération) : dans le fuseau du lecteur, comme à l'écran.
  const instant = (d: DateLike) => (d ? new Date(d).toLocaleDateString(locale, { timeZone: fuseau }) : '—')
  const statutsAction = f.statuts as Record<string, string>
  const feuille = feuilleDeRouteStrategie({ periodeDebut: s.periodeDebut, periodeFin: s.periodeFin, axes }, actions, now)
  const av = (a: Avancement): AvancementTexte => ({
    pct: a.pct, libellePct: a.pct == null ? f.nd : `${a.pct} %`,
    detail: f.avancementDetail.replace('{faits}', String(a.terminees)).replace('{total}', String(a.total)),
    enRetard: a.enRetard, objectifsEchus: a.objectifsEchus,
  })
  const extIds = (lireIdentifiantsExternes(s.identifiantsExternes) ?? []).map(e => `${e.systeme} ${e.valeur}`)

  const horsGrille = feuille.axes.some(a => a.horsGrille.length)
  const cellule = (avecDate: boolean) => (liste: Jalon[]): CelluleGrille[] => {
    const vus = liste.slice(0, JALONS_PAR_CELLULE).map(j => ({
      texte: `${MARQUEURS[j.kind]} ${j.titre}${avecDate && j.echeance ? ` (${date(j.echeance)})` : ''}`, enRetard: !!j.enRetard,
    }))
    const reste = liste.length - vus.length
    return reste > 0 ? [...vus, { texte: f.autres.replace('{n}', String(reste)), enRetard: false }] : vus
  }

  return {
    surtitre: x.surtitre, titre: s.titre, description: s.description?.trim() || null,
    type: (t.strategie.types as Record<string, string>)[s.type] ?? s.type,
    periode: s.periodeDebut || s.periodeFin ? `${s.periodeDebut ? date(s.periodeDebut) : '…'} – ${s.periodeFin ? date(s.periodeFin) : '…'}` : t.strategie.ui.periodeVide,
    statut: (t.strategie.statuts as Record<string, string>)[s.statut] ?? s.statut,
    version: x.version.replace('{n}', String(s.version)),
    validation: s.valideeLe ? x.validee.replace('{date}', instant(s.valideeLe)).replace('{nom}', valideeParNom ?? '—') : x.nonValidee,
    reference: s.referenceInterne?.trim() || null, identifiants: extIds.length ? extIds.join(' · ') : null,
    dateGeneration: instant(now),
    global: av(feuille.global),
    axes: feuille.axes.map((a, i) => ({
      titre: a.titre, identifiants: identifiants(axes[i]), avancement: av(a.avancement),
      objectifs: axes[i].objectifs.map(o => ({ titre: o.titre, indicateur: o.indicateur?.trim() || '—', cible: o.cible?.trim() || '—', echeance: date(o.echeance), identifiants: identifiants(o) ?? '—' })),
      actions: a.actions.map(ac => ({ titre: ac.titre, statut: statutsAction[ac.statut] ?? ac.statut, echeance: date(ac.echeance), porteur: ac.porteur ?? '—', enRetard: ac.enRetard })),
    })),
    grille: {
      colonnes: [
        ...feuille.trimestres.map(q => f.trimestre.replace('{q}', String(q.trimestre)).replace('{annee}', String(q.annee))),
        f.sansEcheance, ...(horsGrille ? [f.horsPeriode] : []),
      ],
      lignes: feuille.axes.map(a => ({
        axe: a.titre,
        cellules: [
          ...feuille.trimestres.map(q => cellule(false)(a.cellules[q.cle])),
          cellule(false)(a.sansEcheance),
          ...(horsGrille ? [cellule(true)(a.horsGrille)] : []),
        ],
      })),
      tronquee: feuille.tronquee ? f.tronquee.replace('{total}', String(feuille.trimestresTotal)).replace('{max}', String(TRIMESTRES_MAX)) : null,
      vide: feuille.trimestres.length === 0,
    },
    historique: [...evolutions]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, HISTORIQUE_EXPORT_MAX)
      .map(e => ({ type: (t.strategie.evolutions as Record<string, string>)[e.type] ?? e.type, date: instant(e.createdAt), justification: e.justification?.trim() || '—' })),
  }
}
