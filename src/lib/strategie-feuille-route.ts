// ─── Stratégie — feuille de route et avancement par axe (lot S4) ─────────────
// Grille axe × trimestre (UTC) sur la période de la stratégie, à défaut sur l'étendue des échéances, bornée à
// TRIMESTRES_MAX trimestres (au-delà : tronquée et signalée, échéances hors grille mises à part) ; colonne « Sans
// échéance ». Avancement par axe et global : % d'actions terminées, actions en retard (échéance passée, non
// terminée), objectifs échus (échéance passée ; l'atteinte d'un objectif n'est pas saisie). Seules les actions
// VISIBLES du demandeur (liste fournie, issue de gatherActionItems) sont projetées. Pur, sans DB.
// Testé : strategie-feuille-route.test.ts.
import { effectiveStatut } from './risk-action'

export const TRIMESTRES_MAX = 16

type DateLike = Date | string | null | undefined
export interface ObjectifFeuilleSource { id: string; titre: string; echeance?: DateLike }
export interface AxeFeuilleSource { id: string; titre: string; objectifs: ObjectifFeuilleSource[]; rattachements: { sourceType: string; sourceId: string }[] }
export interface CadreFeuilleSource { periodeDebut?: DateLike; periodeFin?: DateLike; axes: AxeFeuilleSource[] }
export interface ActionFeuilleSource { source: string; sourceId: string; titre: string; statut: string; echeance?: DateLike; porteur?: string | null; /** Autres clés de la même action (ActionItem.cles). */ cles?: string[] }

export interface Trimestre { cle: string; annee: number; trimestre: number; debut: string; fin: string }
export interface Avancement { total: number; terminees: number; pct: number | null; enRetard: number; objectifsEchus: number }
export interface ActionFeuille { source: string; sourceId: string; titre: string; statut: string; echeance: string | null; porteur: string | null; enRetard: boolean }
export interface Jalon { kind: 'objectif' | 'action'; id: string; titre: string; echeance: string | null; statut?: string; enRetard?: boolean }
export interface AxeFeuille {
  id: string; titre: string
  objectifs: { id: string; titre: string; echeance: string | null; echu: boolean }[]
  actions: ActionFeuille[]
  avancement: Avancement
  /** Jalons par clé de trimestre (toutes les clés de `trimestres` présentes). */
  cellules: Record<string, Jalon[]>
  sansEcheance: Jalon[]
  /** Échéances hors des trimestres affichés (avant la période, après, ou au-delà de la troncature). */
  horsGrille: Jalon[]
}
export interface FeuilleDeRoute { trimestres: Trimestre[]; trimestresTotal: number; tronquee: boolean; axes: AxeFeuille[]; global: Avancement }

const toDate = (d: DateLike): Date | null => {
  if (d == null || d === '') return null
  const v = new Date(d)
  return isNaN(v.getTime()) ? null : v
}
const indexTrimestre = (d: Date) => d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3)
function trimestre(idx: number): Trimestre {
  const annee = Math.floor(idx / 4), q = idx % 4
  return {
    cle: `${annee}-T${q + 1}`, annee, trimestre: q + 1,
    debut: new Date(Date.UTC(annee, q * 3, 1)).toISOString(),
    fin: new Date(Date.UTC(annee, q * 3 + 3, 1) - 1).toISOString(),
  }
}
const cleSource = (t: string, id: string) => `${t}:${id}`

function avancement(actions: ActionFeuille[], objectifsEchus: number): Avancement {
  const terminees = actions.filter(a => a.statut === 'FAIT').length
  return {
    total: actions.length, terminees, pct: actions.length ? Math.round((terminees / actions.length) * 100) : null,
    enRetard: actions.filter(a => a.enRetard).length, objectifsEchus,
  }
}
const parEcheance = (a: { echeance: string | null }, b: { echeance: string | null }) =>
  a.echeance === b.echeance ? 0 : a.echeance == null ? 1 : b.echeance == null ? -1 : a.echeance < b.echeance ? -1 : 1

/** Feuille de route d'une stratégie : grille axe × trimestre, actions rattachées visibles, avancement. */
export function feuilleDeRouteStrategie(cadre: CadreFeuilleSource, actions: ActionFeuilleSource[], now: Date): FeuilleDeRoute {
  // Une action répond aussi aux clés de ses autres origines (plan complété, objet couvert) et n'est comptée qu'une fois.
  const visibles = new Map([...actions.flatMap(a => (a.cles ?? []).map(c => [c, a] as const)), ...actions.map(a => [cleSource(a.source, a.sourceId), a] as const)])
  const axesBruts = cadre.axes.map(axe => {
    const vus = new Set<string>()
    const acts: ActionFeuille[] = []
    for (const r of axe.rattachements) {
      const a = visibles.get(cleSource(r.sourceType, r.sourceId))
      const k = a && cleSource(a.source, a.sourceId)
      if (!a || !k || vus.has(k)) continue
      vus.add(k)
      const ech = toDate(a.echeance)
      acts.push({
        source: a.source, sourceId: a.sourceId, titre: a.titre, statut: a.statut, echeance: ech ? ech.toISOString() : null,
        porteur: a.porteur?.trim() || null, enRetard: effectiveStatut({ statut: a.statut, echeance: ech }, now) === 'EN_RETARD',
      })
    }
    acts.sort(parEcheance)
    const objectifs = axe.objectifs.map(o => {
      const ech = toDate(o.echeance)
      return { id: o.id, titre: o.titre, echeance: ech ? ech.toISOString() : null, echu: !!ech && ech.getTime() < now.getTime() }
    })
    return { axe, acts, objectifs }
  })

  // Période : celle de la stratégie, complétée (borne manquante) ou remplacée par l'étendue des échéances.
  const echeances = axesBruts.flatMap(x => [...x.acts.map(a => a.echeance), ...x.objectifs.map(o => o.echeance)])
    .filter((e): e is string => !!e).map(e => indexTrimestre(new Date(e)))
  const debut = toDate(cadre.periodeDebut), fin = toDate(cadre.periodeFin)
  const min = debut ? indexTrimestre(debut) : echeances.length ? Math.min(...echeances) : null
  const max = fin ? indexTrimestre(fin) : echeances.length ? Math.max(...echeances) : null
  let trimestres: Trimestre[] = [], total = 0
  if (min != null && max != null && max >= min) {
    total = max - min + 1
    trimestres = Array.from({ length: Math.min(total, TRIMESTRES_MAX) }, (_, i) => trimestre(min + i))
  }
  const premier = trimestres.length ? indexTrimestre(new Date(trimestres[0].debut)) : 0
  const dernier = premier + trimestres.length - 1

  const axes: AxeFeuille[] = axesBruts.map(({ axe, acts, objectifs }) => {
    const jalons: Jalon[] = [
      ...acts.map(a => ({ kind: 'action' as const, id: cleSource(a.source, a.sourceId), titre: a.titre, echeance: a.echeance, statut: a.statut, enRetard: a.enRetard })),
      ...objectifs.map(o => ({ kind: 'objectif' as const, id: o.id, titre: o.titre, echeance: o.echeance })),
    ].sort(parEcheance)
    const cellules: Record<string, Jalon[]> = Object.fromEntries(trimestres.map(q => [q.cle, [] as Jalon[]]))
    const sansEcheance: Jalon[] = [], horsGrille: Jalon[] = []
    for (const j of jalons) {
      if (!j.echeance) { sansEcheance.push(j); continue }
      const i = indexTrimestre(new Date(j.echeance))
      if (!trimestres.length || i < premier || i > dernier) horsGrille.push(j)
      else cellules[trimestre(i).cle].push(j)
    }
    return { id: axe.id, titre: axe.titre, objectifs, actions: acts, avancement: avancement(acts, objectifs.filter(o => o.echu).length), cellules, sansEcheance, horsGrille }
  })

  const distinctes = new Map(axes.flatMap(a => a.actions.map(x => [cleSource(x.source, x.sourceId), x] as const)))
  return {
    trimestres, trimestresTotal: total, tronquee: total > TRIMESTRES_MAX, axes,
    global: avancement([...distinctes.values()], axes.reduce((n, a) => n + a.avancement.objectifsEchus, 0)),
  }
}
