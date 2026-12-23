import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope } from '@/lib/org-context.server'
import { soclesWhere } from '@/lib/socles.server'
import { withAccess } from '@/lib/with-access.server'

// GET /api/analyses/socles — analyses socles dont l'utilisateur peut hériter dans l'organisation active (menu « hériter
// d'un socle » de la création). Même périmètre que la création (lib/socles.server).
export const GET = withAccess({ org: 'none' }, async (_req, { user }) => {
  const { activeOrgId, scope } = await getAnalyseScope(user.id, user.role)
  const socles = await prisma.analyse.findMany({
    where: await soclesWhere(user.id, activeOrgId, scope),
    select: { id: true, nom: true, organisation: true, secteur: true, statut: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
  })
  return NextResponse.json({ socles })
})
