import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { elementsATraiter } from '@/lib/relances.server'
import { libelleEtat, libellePhaseDeclaration, libelleRelance, type RelanceItem } from '@/lib/email-i18n'
import { declarationsATraiter } from '@/lib/declarations-a-traiter.server'
import { getT } from '@/lib/i18n'
import { getAccessibleOrgIds, resolveOrgContext } from '@/lib/org-context.server'
import type { UserRole } from '@/lib/permissions'
import { chargerFileDerogations } from '@/lib/derogations-registre.server'
import { attenteDerogationDepuis } from '@/lib/relances'

/** Catégories des dérogations EN REVUE : fournies par la file partagée (badge, registre), pas par le moteur des relances. */
const CATEGORIES_DEROGATION_REVUE = ['DEROGATION_AVIS', 'DEROGATION_DOUBLE_REGARD', 'DEROGATION_VALIDATION']

export const dynamic = 'force-dynamic'

/**
 * GET /api/a-traiter — ce qui attend la personne connectée (moteur des relances en aperçu : mêmes règles et destinataires
 * que l'e-mail quotidien, sans envoi ni marquage). Libellés dans sa langue. `?compte=1` : total et nombre en retard (menu).
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const userId = (session.user as { id: string }).id
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, locale: true } })
  if (!user?.email) return NextResponse.json({ total: 0, enRetard: 0, items: [] })
  const instanceRole = ((session.user as { role?: UserRole }).role ?? 'ANALYSTE')
  const perimetre = await getAccessibleOrgIds(userId, instanceRole)
  const [relancesBrutes, declarations, fileDerog] = await Promise.all([
    elementsATraiter(user.email), declarationsATraiter(userId),
    chargerFileDerogations(userId, instanceRole, { all: perimetre.all, orgIds: perimetre.ids }),
  ])
  // Dérogations à trancher : MÊME sélection que le badge et le registre (recette 2026-12-16, C-1), analyses EN_COURS
  // comprises ; le moteur des relances (destinataires par appartenance) ne sert plus qu'à l'e-mail.
  const derogations = fileDerog.map(d => {
    const categorie = (d.statut === 'DEMANDEE' ? 'DEROGATION_AVIS' : d.statut === 'DOUBLE_REGARD' ? 'DEROGATION_DOUBLE_REGARD' : 'DEROGATION_VALIDATION') as RelanceItem['categorie']
    const echeance = attenteDerogationDepuis({ statut: d.statut, createdAt: d.createdAt, avisRssiLe: d.avisRssiLe, doubleRegardLe: d.doubleRegardLe, prolongationDemandee: d.prolongationDemandee, prolongations: d.prolongations }).toISOString().slice(0, 10)
    return { categorie, intitule: d.intitule, type: 'EN_ATTENTE' as const, echeance, organisationId: d.organizationId, organisation: d.organisationNom, lien: '/derogations?filtre=EN_REVUE' }
  })
  const relances = [...relancesBrutes.filter(i => !CATEGORIES_DEROGATION_REVUE.includes(i.categorie)), ...derogations]
  // Déclarations d'incident non soumises (DORA, NIS2, RGPD…) : en retard, ou à faire (échéance proche par nature : heures / jours).
  const t = getT(user.locale ?? 'fr')
  const decl = declarations.map(d => {
    const type = d.statut === 'EN_RETARD' ? 'EN_RETARD' as const : 'ECHEANCE_PROCHE' as const
    const echeance = d.echeance.toISOString().slice(0, 10)
    return { categorie: 'DECLARATION_INCIDENT', intitule: `${d.incident} — ${libellePhaseDeclaration(user.locale, d)}`, type, echeance, organisationId: d.organisationId, organisation: d.organisation, lien: '/incidents', libelleCategorie: t.aTraiter.declaration, etat: libelleEtat(user.locale, type, echeance) }
  })
  const enRetard = relances.filter(i => i.type === 'EN_RETARD').length + decl.filter(d => d.type === 'EN_RETARD').length
  const total = relances.length + decl.length
  if (req.nextUrl.searchParams.get('compte') === '1') return NextResponse.json({ total, enRetard })
  const URG: Record<string, number> = { EN_RETARD: 0, EN_ATTENTE: 1, ECHEANCE_PROCHE: 2, PERIODIQUE: 3 }
  const items = [...decl, ...relances.map(i => { const l = libelleRelance(user.locale, i); return { ...i, libelleCategorie: l.categorie, etat: l.etat } })]
    .sort((a, b) => URG[a.type] - URG[b.type] || (a.echeance ?? '9999').localeCompare(b.echeance ?? '9999'))
  // Organisation active : un élément d'une autre organisation y bascule au clic (recette n° 21).
  const { activeOrgId } = await resolveOrgContext(userId, instanceRole)
  return NextResponse.json({ total, enRetard, items, activeOrgId: activeOrgId ?? null })
}
