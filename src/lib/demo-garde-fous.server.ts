// ─── Garde-fous sortants du site de démonstration (couche serveur) ───────────
// Applique la logique pure de demo-garde-fous.ts dans les routes. Chaque garde lit
// d'abord `isDemoInstance()` (env + marqueur figé) : hors démo, elle rend null SANS
// aucune requête supplémentaire — comportement de production inchangé.
// Les comptages précèdent l'écriture sans verrou : deux requêtes simultanées peuvent
// dépasser le plafond d'une unité ; les limites de débit existantes bornent l'écart.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isDemoInstance } from '@/lib/demo-server'
import { rootPath } from '@/lib/org-context'
import { racineOrg, refusFonctionDemo, refusInvitationDemo, refusSousOrgsDemo, VIA_RATTACHEMENT_DIRECT, type DemoFonction, type DemoRefus } from '@/lib/demo-garde-fous'

const reponse = (refus: DemoRefus | null): NextResponse | null =>
  refus ? NextResponse.json({ error: refus.code }, { status: refus.status }) : null

/** Racine de l'arbre d'organisations qui contient `orgId` (elle-même si racine), ou null. */
async function racineDe(orgId: string): Promise<string | null> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  return org ? racineOrg(org.path) ?? orgId : null
}

/** 403 DEMO_FONCTION_DESACTIVEE si `fonction` est fermée sur cette instance de démo, sinon null. */
export async function gardeFonctionDemo(fonction: DemoFonction): Promise<NextResponse | null> {
  if (!(await isDemoInstance())) return null
  return reponse(refusFonctionDemo(fonction, true))
}

/**
 * 403 DEMO_LIMITE_INVITATIONS si l'organisation de démo qui contient `orgId` a déjà émis
 * le plafond d'invitations (toutes ses entités comprises, acceptées ou non), sinon null.
 * Arbitrage 1.0.6 : les rattachements DIRECTS d'un compte existant (e-mail d'information, journalisés
 * ORG_MEMBER_ADDED avec `via: 'direct'`) comptent dans le même plafond.
 */
export async function gardeInvitationDemo(orgId: string): Promise<NextResponse | null> {
  if (!(await isDemoInstance())) return null
  const racine = await racineDe(orgId)
  if (!racine) return null
  const arbre = { startsWith: rootPath(racine) }
  const [invitations, ids] = await Promise.all([
    prisma.orgInvitation.count({ where: { organization: { path: arbre } } }),
    prisma.organization.findMany({ where: { path: arbre }, select: { id: true } }),
  ])
  const directs = ids.length
    ? await prisma.auditLog.count({ where: { action: 'ORG_MEMBER_ADDED', targetType: 'organization', targetId: { in: ids.map(o => o.id) }, details: { contains: `"via":"${VIA_RATTACHEMENT_DIRECT}"` } } })
    : 0
  return reponse(refusInvitationDemo(true, invitations + directs))
}

/** 403 DEMO_LIMITE_SOUS_ORGS si créer `aCreer` sous-organisations sous `orgId` dépasserait le plafond, sinon null. */
export async function gardeSousOrgsDemo(orgId: string, aCreer = 1): Promise<NextResponse | null> {
  if (!(await isDemoInstance())) return null
  const racine = await racineDe(orgId)
  if (!racine) return null
  const existantes = await prisma.organization.count({ where: { path: { startsWith: rootPath(racine) }, id: { not: racine } } })
  return reponse(refusSousOrgsDemo(true, existantes, aCreer))
}
