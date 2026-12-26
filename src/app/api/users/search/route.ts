import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { comptesDuPerimetreWhere } from '@/lib/org-context.server'
import { sessionUser } from '@/lib/route-guard.server'
import { rateLimit, rateLimitHeaders, LIMIT_SEARCH } from '@/lib/rate-limit'

// GET /api/users/search?q=… — autocomplétion d'invitation de collaborateurs.
// Renvoie au plus 8 comptes ACTIFS du PÉRIMÈTRE D'ORGANISATION du demandeur dont l'e-mail
// ou le nom contient la requête (≥ 2 caractères) ; sans organisation : aucun. Champs minimaux.
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const user = sessionUser(session)
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const userId = user.id

  const rl = await rateLimit(`user-search:${userId}`, LIMIT_SEARCH.limit, LIMIT_SEARCH.windowMs)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Trop de requêtes. Réessayez dans une minute.' },
      { status: 429, headers: rateLimitHeaders(rl.remaining, rl.resetAt) }
    )
  }

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim()
  if (q.length < 2) return NextResponse.json({ users: [] })

  const perimetre = await comptesDuPerimetreWhere(userId, user.role)
  if (!perimetre) return NextResponse.json({ users: [] })

  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      // Partage, invitation : ne pas se proposer soi-même. `moi=1` (responsable d'une action) : on peut se désigner.
      ...(req.nextUrl.searchParams.get('moi') === '1' ? {} : { id: { not: userId } }),
      AND: [
        perimetre,
        { OR: [{ email: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] },
      ],
    },
    select: { id: true, name: true, email: true },
    orderBy: { email: 'asc' },
    take: 8,
  })

  return NextResponse.json({ users })
}
