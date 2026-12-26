// ─── Éditions arrêtées : RAD / RAS, registre d'informations TIC, dossier de comité (lot G3b) ────────────────────────
// Module PUR (aucun accès base). Généralise RapportEdition : chaque export existant (APPETENCE-EXPORT, REGISTRE-TIC,
// COMITE-PACK) peut être figé en édition (R-RAD, R-TIC, R-COM), jamais recalculée après validation et comparable à
// l'édition précédente (comparerKpis). Spec : docs/specs/puits-donnees-golden-reporting.md §4.1 et §6.3.
//  • Qualité : la part de données non validées est embarquée dans le contenu (affichée, non bloquante) ; pour l'édition
//    RÉGLEMENTAIRE (R-TIC), les contrats non validés ou contestés BLOQUENT création et régénération (bloquantsRegistreTic).
//  • Libellés : clés i18n `rapports.{sections,kpis,cols}Arr.*` (suffixe « Arr » de rapport-render), libellés du
//    registre (`registreTic.*`) et de l'appétence (`appetence.voyants.*`) réutilisés tels quels.
//  • Registre d'informations : DORA — Règlement (UE) 2022/2554, art. 28, § 3 (intitulé repris du texte officiel).
import { EDITIONS_REGLEMENTAIRES, type Bloc, type Cellule, type Kpi, type Periode, type RapportCode, type RapportContenu, type RapportSection } from './rapport-model'
import { estStatutQualite, exigeQuatreYeux, objetsBloquantsEdition, partNonValidee, type ObjetBloquant, type PartNonValidee } from './qualite-donnee'
import { evaluerCompletude, synthetiserRegistre, validerArrangement, type ArrangementTic } from './registre-tic'
import type { ComitePack } from './comite-pack'
import type { Voyant } from './ras-rad'

export const CODES_ARRETES = ['R-RAD', 'R-TIC', 'R-COM'] as const satisfies readonly RapportCode[]
/** Éditions réglementaires : garde qualité bloquante (§4.1). */
const REGLEMENTAIRES: readonly string[] = EDITIONS_REGLEMENTAIRES

export function estEditionReglementaire(code: string): boolean {
  return REGLEMENTAIRES.includes(code)
}

// ─── Qualité ───

export interface LigneQualite { statutQualite?: string | null; contestee?: boolean | null }

/** Part non validée d'un ensemble de lignes ; un statut absent ou inconnu compte comme brouillon. */
export function qualiteDe(rows: readonly LigneQualite[]): PartNonValidee {
  return partNonValidee(rows.map(r => ({ statut: estStatutQualite(r.statutQualite) ? r.statutQualite : 'BROUILLON', contestee: r.contestee === true })))
}

export interface ObjetBloquantLien extends ObjetBloquant { href: string }

/** Levée par la génération d'une édition réglementaire dont des données du périmètre ne sont pas validées (409). */
export class EditionBloqueeQualite extends Error {
  readonly code = 'edition_bloquee_qualite' as const
  constructor(readonly bloquants: ObjetBloquantLien[]) {
    super('edition_bloquee_qualite')
    this.name = 'EditionBloqueeQualite'
  }
}

/** Contrats du registre empêchant l'édition R-TIC, avec le lien vers leur fiche (un clic vers chacun). */
export function bloquantsRegistreTic(
  rows: readonly ({ id: string; reference: string; prestataireNom: string } & LigneQualite)[], quatreYeuxActif: boolean,
): ObjetBloquantLien[] {
  return objetsBloquantsEdition(rows.map(r => ({
    id: r.id, type: 'CONTRAT_TIC' as const, libelle: `${r.reference} — ${r.prestataireNom}`,
    statut: estStatutQualite(r.statutQualite) ? r.statutQualite : 'BROUILLON', contestee: r.contestee === true,
    quatreYeuxRequis: exigeQuatreYeux({ type: 'CONTRAT_TIC' }, { doubleValidationActive: quatreYeuxActif }),
  }))).map(b => ({ ...b, href: `/registre-tic#contrat-${encodeURIComponent(b.id)}` }))
}

// ─── Constructeurs ───

const base = (code: RapportCode, periode: Periode, now: Date, devise: string, sections: RapportSection[], qualite?: PartNonValidee): RapportContenu =>
  ({ code, periode, genereLe: now.toISOString(), deviseReference: devise, sections, ...(qualite ? { qualite } : {}) })
const k = (cle: string, valeur: number | string, o: Partial<Kpi> = {}): Kpi => ({ cle, valeur, ...o })
const alerte = (cle: string, valeur: number): Kpi => (valeur > 0 ? { cle, valeur, alerte: true } : { cle, valeur })
const col = (c: string) => `rapports.colsArr.${c}`
const voyant = (v: Voyant): Cellule => ({ k: `appetence.voyants.${v}` })

export interface RasRadArrete {
  global: Voyant
  modules: { actif?: boolean; registre: boolean; maturite: boolean; kri: boolean }
  appetit: {
    seuilGlobal: number | null; tauxConformite: number; synthese: { evalues: number; horsAppetit: number }
    depassements: { intitule: string; categorieLabel: string; niveauResiduel: number; seuil: number; ecart: number }[]; voyant: Voyant
  } | null
  maturite: { code: string; nom: string; cible: number | null; averageCurrent: number | null; averageTarget: number | null; belowTarget: number; assessed: number; voyant: Voyant }[]
  kri: { total: number; alerte: number; critique: number; enAlerte: { intitule: string; statut: string; valeur: number | null; unite: string | null }[]; voyant: Voyant } | null
}

/** R-RAD : instantané de la vue RAS / RAD (voyants, appétit, maturité, KRI) des modules actifs. */
export function buildRapportAppetence(d: RasRadArrete, periode: Periode, now: Date, qualite?: PartNonValidee, devise = 'EUR'): RapportContenu {
  const appetit = d.modules.registre ? d.appetit : null
  const maturite = d.modules.maturite ? d.maturite : []
  const kri = d.modules.kri ? d.kri : null
  const synthese: Cellule[][] = [[{ k: 'rapports.sectionsArr.global' }, voyant(d.global)]]
  if (appetit) synthese.push([{ k: 'rapports.sectionsArr.rad_appetit' }, voyant(appetit.voyant)])
  for (const m of maturite) synthese.push([m.nom, voyant(m.voyant)])
  if (kri) synthese.push([{ k: 'rapports.sectionsArr.rad_kri' }, voyant(kri.voyant)])
  const sections: RapportSection[] = [{ id: 'rad_synthese', blocs: [{ type: 'tableau', colonnes: [col('domaine'), col('voyant')], lignes: synthese }] }]
  if (appetit) {
    const items = [k('rad.evalues', appetit.synthese.evalues), alerte('rad.horsAppetit', appetit.synthese.horsAppetit), k('rad.tauxConformite', appetit.tauxConformite, { unite: 'pct' })]
    if (appetit.seuilGlobal != null) items.push(k('rad.seuilGlobal', appetit.seuilGlobal))
    sections.push({ id: 'rad_appetit', blocs: [
      { type: 'kpis', items },
      { type: 'tableau', colonnes: [col('risque'), col('categorie'), col('niveauResiduel'), col('seuil'), col('ecart')], lignes: appetit.depassements.map(x => [x.intitule, x.categorieLabel, x.niveauResiduel, x.seuil, x.ecart]) },
    ] })
  }
  if (maturite.length) {
    sections.push({ id: 'rad_maturite', blocs: [
      { type: 'kpis', items: [k('rad.referentiels', maturite.length), alerte('rad.sousCible', maturite.reduce((n, m) => n + m.belowTarget, 0))] },
      { type: 'tableau', colonnes: [col('referentiel'), col('cible'), col('moyenneActuelle'), col('moyenneCible'), col('sousCible'), col('evaluees'), col('voyant')],
        lignes: maturite.map(m => [m.nom, m.cible, m.averageCurrent, m.averageTarget, m.belowTarget, m.assessed, voyant(m.voyant)]) },
    ] })
  }
  if (kri) {
    sections.push({ id: 'rad_kri', blocs: [
      { type: 'kpis', items: [k('rad.kriTotal', kri.total), alerte('rad.kriAlerte', kri.alerte), alerte('rad.kriCritique', kri.critique)] },
      { type: 'tableau', colonnes: [col('kri'), col('statut'), col('valeur')],
        lignes: kri.enAlerte.map(x => [x.intitule, { k: `kri.statutLabels.${x.statut}` }, x.valeur == null ? '' : `${x.valeur}${x.unite ? ` ${x.unite}` : ''}`]) },
    ] })
  }
  return base('R-RAD', periode, now, devise, sections, qualite)
}

export type ArrangementTicArrete = ArrangementTic & { id: string } & LigneQualite

const jour = (v: Date | string | null | undefined): string => {
  if (v == null) return ''
  const d = v instanceof Date ? v : new Date(v)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}

/** R-TIC : registre d'informations figé (DORA — Règlement (UE) 2022/2554, art. 28, § 3) + synthèse et complétude. */
export function buildRapportRegistreTic(rows: readonly ArrangementTicArrete[], periode: Periode, now: Date, qualite?: PartNonValidee, devise = 'EUR'): RapportContenu {
  const liste = [...rows]
  const compl = evaluerCompletude(liste)
  const s = synthetiserRegistre(liste, { maintenant: now })
  const items: Kpi[] = [
    k('tic.arrangements', s.arrangements), k('tic.prestataires', s.prestataires), k('tic.critiques', s.critiques), k('tic.sousTraitance', s.sousTraitance),
    k('tic.completude', Math.round(compl.taux * 100), { unite: 'pct' }), alerte('tic.incomplets', compl.incomplets), alerte('tic.expirent', s.expirentBientot),
  ]
  if (s.concentrationTop) items.push(k('tic.concentration', `${s.concentrationTop.prestataire} (${Math.round(s.concentrationTop.part * 100)} %)`))
  // Le registre d'informations est tenu en continu : l'édition fige son ÉTAT à la date d'arrêté (la période sert de repère).
  items.push(k('tic.dateArrete', now.toISOString().slice(0, 10)))
  const champ = (c: string) => `registreTic.champ.${c}`
  const registre: Bloc = {
    type: 'tableau',
    colonnes: [champ('reference'), champ('prestataire'), champ('identifiant'), champ('pays'), champ('typeService'), champ('fonctionSupportee'), champ('criticite'), champ('dateDebut'), champ('dateFin'), champ('paysDonnees'), champ('sousTraitance'), col('complet')],
    lignes: liste.map(a => [
      a.reference, a.prestataireNom, a.identifiant ?? '', a.pays ?? '', { k: `registreTic.typeOpt.${a.typeService}` }, a.fonctionSupportee ?? '',
      { k: `registreTic.criticiteOpt.${a.criticite}` }, jour(a.dateDebut), jour(a.dateFin), a.paysDonnees ?? '',
      { k: col(a.sousTraitance ? 'oui' : 'non') }, { k: validerArrangement(a).length === 0 ? 'registreTic.complet' : 'registreTic.incomplet' },
    ]),
  }
  return base('R-TIC', periode, now, devise, [
    { id: 'tic_synthese', blocs: [{ type: 'texte', cle: 'rapports.texteArr.ticEtatAu' }, { type: 'kpis', items }] },
    { id: 'tic_registre', blocs: [{ type: 'texte', cle: 'rapports.texteArr.ticReference' }, registre] },
  ], qualite)
}

/** R-COM : dossier de comité figé (sections du pack, valeurs « n% » converties en pourcentages) + points d'attention. */
export function buildRapportComite(pack: ComitePack, periode: Periode, now: Date, qualite?: PartNonValidee, devise = 'EUR'): RapportContenu {
  const sections: RapportSection[] = pack.sections.map(sec => ({
    id: `com_${sec.id}`,
    blocs: [{ type: 'kpis', items: sec.metrics.map(m => {
      const pct = typeof m.value === 'string' && /^-?\d+(\.\d+)?%$/.test(m.value) ? Number(m.value.slice(0, -1)) : null
      const kpi: Kpi = { cle: `com.${m.key}`, valeur: pct ?? m.value }
      if (pct != null) kpi.unite = 'pct'
      else if (m.key === 'perteNette') kpi.unite = 'devise'
      if (m.alerte) kpi.alerte = true
      if (m.palier) kpi.paliers = [m.palier]
      return kpi
    }) }],
  }))
  sections.push({ id: 'com_points', blocs: [{ type: 'tableau', colonnes: [col('point'), col('valeur')], lignes: pack.highlights.map(h => [{ k: `rapports.kpisArr.comPoints.${h.key}` }, h.value]) }] })
  return base('R-COM', periode, now, devise, sections, qualite)
}

// ─── Comparaison N vs N-1 ───

export interface DeltaKpi { actuel: number; precedent: number; delta: number }

const valeursKpi = (c: RapportContenu | null | undefined): Map<string, number> => {
  const out = new Map<string, number>()
  for (const s of c?.sections ?? []) for (const b of s.blocs ?? []) {
    if (b.type !== 'kpis') continue
    for (const i of b.items) if (typeof i.valeur === 'number' && Number.isFinite(i.valeur)) out.set(`${s.id}.${i.cle}`, i.valeur)
  }
  return out
}

/** Écarts par indicateur (clé « section.cle »), pour les indicateurs numériques présents dans les deux éditions. */
export function comparerKpis(n: RapportContenu, n1: RapportContenu | null | undefined): Record<string, DeltaKpi> {
  const precedent = valeursKpi(n1)
  const out: Record<string, DeltaKpi> = {}
  for (const [cle, actuel] of valeursKpi(n)) {
    const p = precedent.get(cle)
    if (p === undefined) continue
    out[cle] = { actuel, precedent: p, delta: Math.round((actuel - p) * 100) / 100 }
  }
  return out
}
