import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { cleanPartiePrenante } from '@/lib/workshop-sanitize'
import { sanitizeTierLinks } from '@/lib/tier-registry.server'
import { candidatsIds, generateurIds, resoudreIds } from '@/lib/atelier-ids-stables'
import { parseIfMatch } from '@/lib/atelier-revision'

type Recu = Record<string, unknown>
type Ligne = ReturnType<typeof cleanPartiePrenante>
const CHAMPS = ['nom', 'nomCourt', 'type', 'description', 'dependance', 'penetration', 'maturite', 'confiance', 'critique', 'rang', 'cle', 'parentCle', 'tierId'] as const
const COTATION = ['dependance', 'penetration', 'maturite', 'confiance'] as const

/** Champs ENVOYÉS dont la valeur change (valeurs dérivées recalculées avec les notes conservées si une note est envoyée). */
function modifications(existante: Recu, recu: Recu, analyseId: string): Partial<Ligne> {
  const propre = cleanPartiePrenante({ ...existante, ...recu }, analyseId) as Recu
  const envoyes: string[] = CHAMPS.filter(c => c in recu)
  if (COTATION.some(c => c in recu)) envoyes.push('exposition', 'fiabilite')
  return Object.fromEntries(envoyes.map(c => [c, propre[c] ?? null]).filter(([c, v]) => v !== (existante[c as string] ?? null))) as Partial<Ligne>
}

/**
 * Tiers d'une analyse directe (Projet 360 inclus), isolés du scénario EBIOS A3.
 * withAccess : accès à l'analyse (404), droit d'édition sur le rôle effectif et gel après acceptation (`write`, 403), statut
 * qui ne fige pas le contenu (`contenu`, 403).
 *
 * Mise à jour PAR IDENTIFIANT des seuls champs envoyés : la cotation, la description, les clés et le lien vers l'entité que
 * l'écran ne connaît pas sont conservés. Un tiers absent de l'envoi est gardé (il a pu être importé entre-temps).
 * `If-Match` : révision de l'atelier 3 (mêmes lignes) ; dépassée → 409 CONFLIT_EDITION, rien n'est écrit.
 */
export const PUT = withAccess({ org: { analyse: 'id', write: true, contenu: true }, rateLimit: { bucket: 'analyse-tiers' } }, async (req, { analyse, params: { id } }) => {
  const body = await req.json().catch(() => null)
  const liste: unknown = body?.partiesPrenantes
  if (!Array.isArray(liste) || liste.length > 200 || liste.some(p => !p || typeof p !== 'object' || Array.isArray(p))) return NextResponse.json({ error: 'Liste de tiers invalide' }, { status: 400 })

  // Liens vers les entités : seuls ceux qui sont envoyés sont contrôlés (non autorisé → détaché et compté).
  const liens = await sanitizeTierLinks(liste.map((p: Recu) => ({ tierId: 'tierId' in p ? cleanPartiePrenante(p, id).tierId : null })), analyse.organizationId)
  const recus = liste.map((p: Recu, i): Recu => ('tierId' in p ? { ...p, tierId: liens.rows[i].tierId } : p))
  const bruts = recus.map(p => p.id)
  const attendue = parseIfMatch(req.headers.get('if-match'))

  try {
    const res = await prisma.$transaction(async tx => {
      // En premier : le compteur verrouille l'analyse, les lignes lues ensuite ne changent plus sous un autre enregistrement.
      const cas = await tx.analyse.updateMany({
        where: { id, ...(attendue !== null ? { revisionAtelier3: attendue } : {}) },
        data: { revisionAtelier3: { increment: 1 } },
      })
      const revision = (await tx.analyse.findUnique({ where: { id }, select: { revisionAtelier3: true } }))?.revisionAtelier3 ?? null
      if (cas.count === 0) return { conflit: true, revision }

      const candidats = candidatsIds(bruts, id)
      const connues = candidats.length ? await tx.partiePrenante.findMany({ where: { id: { in: candidats } } }) : []
      const { ids } = resoudreIds(bruts, new Set(connues.filter(l => l.analyseId !== id).map(l => l.id)), generateurIds(id))
      const existantes = new Map(connues.filter(l => l.analyseId === id).map(l => [l.id, l]))
      const nouvelles: (Ligne & { id: string })[] = []
      for (const [i, recu] of recus.entries()) {
        const existante = existantes.get(ids[i])
        if (!existante) { nouvelles.push({ ...cleanPartiePrenante(recu, id), id: ids[i] }); continue }
        const data = modifications(existante, recu, id)
        if (Object.keys(data).length) await tx.partiePrenante.update({ where: { id: existante.id, analyseId: id }, data })
      }
      if (nouvelles.length) await tx.partiePrenante.createMany({ data: nouvelles })
      return { conflit: false, revision }
    })
    if (res.conflit) return NextResponse.json({ error: 'CONFLIT_EDITION', revision: res.revision }, { status: 409 })
    return NextResponse.json({ ok: true, revision: res.revision, ...(liens.dropped ? { tierLinksDropped: liens.dropped } : {}) })
  } catch (err) {
    // Ligne supprimée ou id créé entre la lecture et l'écriture : transaction annulée, l'écran doit être rechargé.
    const code = (err as { code?: unknown } | null)?.code
    if (code === 'P2025' || code === 'P2002') return NextResponse.json({ error: 'CONFLIT_EDITION' }, { status: 409 })
    throw err
  }
})
