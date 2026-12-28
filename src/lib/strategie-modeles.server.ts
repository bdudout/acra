// Axes proposés à la création d'une stratégie : lecture des référentiels ACTIFS de l'organisation (livrés ou créés par elle).
import type { Locale } from './i18n'
import { getFrameworkCategories } from './frameworks-data'
import { getExigencesFor, listReferentiels, type ReferentielSummary } from './referentiel.server'
import { axesDepuisModele, axesDepuisReferentiel, MAX_EXIGENCES_OBJECTIFS, type AxePropose, type CleModele } from './strategie-modeles'

export type ModeleDemande = { source: 'TYPE'; cle: CleModele } | { source: 'REFERENTIEL'; code: string; exigences: boolean }

async function axesDuReferentiel(orgId: string, r: ReferentielSummary, avecExigences: boolean, locale: Locale): Promise<AxePropose[]> {
  const exigences = await getExigencesFor(r.code, orgId, locale)
  return axesDepuisReferentiel({ nom: r.nom, version: r.version, exigences, categories: r.source === 'BUILTIN' ? getFrameworkCategories(r.code, locale) ?? {} : {}, avecExigences })
}

/** Axes du point de départ choisi ; null si le référentiel est inconnu, inactif ou vide pour cette organisation. */
export async function axesDuModele(orgId: string, m: ModeleDemande, locale: Locale): Promise<AxePropose[] | null> {
  if (m.source === 'TYPE') return axesDepuisModele(m.cle, locale)
  const r = (await listReferentiels(orgId, locale)).find(x => x.code === m.code && x.actif && x.nbExigences > 0)
  return r ? axesDuReferentiel(orgId, r, m.exigences, locale) : null
}

export interface ReferentielPropose { code: string; nom: string; version: string | null; axes: string[]; exigences: number; exigencesPossibles: boolean }
export async function referentielsProposes(orgId: string, locale: Locale): Promise<ReferentielPropose[]> {
  const actifs = (await listReferentiels(orgId, locale)).filter(r => r.actif && r.nbExigences > 0)
  return Promise.all(actifs.map(async r => ({
    code: r.code, nom: r.nom, version: r.version, exigences: r.nbExigences, exigencesPossibles: r.nbExigences <= MAX_EXIGENCES_OBJECTIFS,
    axes: (await axesDuReferentiel(orgId, r, false, locale)).map(a => a.titre),
  })))
}
