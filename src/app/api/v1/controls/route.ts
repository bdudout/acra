import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { authenticateApiRequest } from '@/lib/api-auth.server'
import { repondreListeV1 } from '@/lib/api-v1-reponse.server'
import { prochaineEcheance, etatEcheance, evaluerEfficacite, type Periodicite } from '@/lib/controle'
import { vueControleL3 } from '@/lib/controle-l3'

export const dynamic = 'force-dynamic'

// GET /api/v1/controls — bibliothèque de contrôles (échéance + efficacité) — scope read.
// `?enveloppe=1` : enveloppe commune (sinon { data, count }, inchangé).
export async function GET(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'read')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const rows = await prisma.controle.findMany({
    where: { organizationId: auth.organizationId },
    orderBy: [{ actif: 'desc' }, { createdAt: 'desc' }],
    include: { executions: { orderBy: { dateRealisation: 'desc' }, select: { resultat: true, dateRealisation: true } } },
  })
  const now = new Date()
  const data = rows.map(({ executions, ...c }) => {
    const derniere = executions[0]?.dateRealisation ?? null
    const echeance = prochaineEcheance(c.periodicite as Periodicite, derniere, c.createdAt)
    const eff = evaluerEfficacite(executions)
    const l3 = vueControleL3({ cle: c.cle, modeControle: c.modeControle, periodicite: c.periodicite, actif: c.actif, creeLe: c.createdAt, conception: c.conception, efficacite: eff.efficacite, executions }, now)
    return {
      id: c.id, intitule: c.intitule, niveau: c.niveau, periodicite: c.periodicite,
      responsable: c.responsable, actif: c.actif, referentielCode: c.referentielCode,
      derniereExecution: derniere, prochaineEcheance: echeance,
      etatEcheance: c.actif ? etatEcheance(echeance, now) : null,
      tauxConformite: eff.tauxConformite, efficacite: eff.efficacite, nbExecutions: executions.length,
      typeControle: c.typeControle, modeControle: c.modeControle, cle: c.cle, appreciation: l3.appreciation, fluxInterrompu: l3.fluxInterrompu,
    }
  })
  return repondreListeV1(req, '/controls', data, auth.organizationId)
}
