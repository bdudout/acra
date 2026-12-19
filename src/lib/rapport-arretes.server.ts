// ─── Éditions arrêtées (lot G3b) — chargement serveur ────────────────────────
// Réutilise les chargeurs des exports existants (loadRasRad, chargerArrangementsTic, chargerPackComite) pour
// l'organisation demandée UNIQUEMENT, puis les constructeurs purs de lib/rapport-arretes. La garde qualité de
// l'édition réglementaire (R-TIC) est calculée sur les MÊMES lignes que le contenu (une seule lecture, sans plafond) :
// au moindre contrat non validé ou contesté, la génération lève EditionBloqueeQualite (409 côté API, sauté par le cron),
// sauf si l'ADMIN a choisi « avertissement seulement » (D14b, optionsGolden.qualiteReglementaire) : l'édition se fait et
// embarque la part non validée (une donnée contestée bloque toujours).
import { prisma } from '@/lib/prisma'
import { getTOrg } from '@/lib/i18n-org'
import type { Locale, Translations } from '@/lib/i18n'
import { loadRasRad } from '@/lib/ras-rad.server'
import { chargerArrangementsTic } from '@/lib/registre-tic.server'
import { chargerPackComite } from '@/lib/comite-historique.server'
import { quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { resolveIncidentsConfig } from '@/lib/incidents-config'
import {
  bloquantsRegistreTic, buildRapportAppetence, buildRapportComite, buildRapportRegistreTic, EditionBloqueeQualite, qualiteDe,
  type ArrangementTicArrete, type LigneQualite,
} from '@/lib/rapport-arretes'
import type { Periode, RapportContenu } from '@/lib/rapport-model'
import type { OrgConfigResolved } from '@/lib/org-config'

const QUALITE = { statutQualite: true, contestee: true } as const
const MAX = 5000

async function qualiteSources(orgId: string, sources: { risques: boolean; incidents: boolean }): Promise<LigneQualite[]> {
  const [risques, incidents] = await Promise.all([
    sources.risques ? prisma.riskItem.findMany({ where: { organizationId: orgId }, select: QUALITE, take: MAX }) : [],
    sources.incidents ? prisma.incident.findMany({ where: { organizationId: orgId }, select: QUALITE, take: MAX }) : [],
  ])
  return [...risques, ...incidents]
}

/** Contenu figé d'une édition arrêtée (R-RAD, R-TIC, R-COM). */
export async function genererContenuArrete(code: 'R-RAD' | 'R-TIC' | 'R-COM', orgId: string, cfg: OrgConfigResolved, periode: Periode, locale: string, now: Date): Promise<RapportContenu> {
  const devise = resolveIncidentsConfig(cfg.incidentsConfig).deviseReference
  if (code === 'R-TIC') {
    const rows = await chargerArrangementsTic(orgId)
    const tous = bloquantsRegistreTic(rows, quatreYeuxCouvre(cfg, 'CONTRAT_TIC'))
    // Avertissement seulement : une donnée contestée bloque toujours (§4.1) ; le brouillon est seulement affiché.
    const bloquants = cfg.optionsGolden?.qualiteReglementaire === 'AVERTISSEMENT' ? tous.filter(b => b.raison === 'contestee') : tous
    if (bloquants.length) throw new EditionBloqueeQualite(bloquants)
    return buildRapportRegistreTic(rows as unknown as ArrangementTicArrete[], periode, now, qualiteDe(rows), devise)
  }
  if (code === 'R-RAD') {
    const t = getTOrg(locale, cfg.vocabulaire) as unknown as Translations
    const data = await loadRasRad(orgId, locale as Locale, t)
    const qualite = cfg.registreRisquesActive ? qualiteDe(await qualiteSources(orgId, { risques: true, incidents: false })) : undefined
    return buildRapportAppetence(data, periode, now, qualite, devise)
  }
  const pack = await chargerPackComite(orgId, cfg, 'RISQUES', now)
  const qualite = qualiteDe(await qualiteSources(orgId, { risques: !!cfg.registreRisquesActive, incidents: !!cfg.incidentsActive }))
  return buildRapportComite(pack, periode, now, qualite, devise)
}
