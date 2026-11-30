// ─── Journal d'audit infalsifiable : scellement et vérification sur la base (cf. lib/audit-chaine) ───────────────────
// Scellement planifié (tâche « audit-scellement ») : les entrées non scellées plus anciennes que MARGE_MS sont chaînées
// dans l'ordre `seq`, par lots, sous verrou consultatif (une seule chaîne, même en multi-instance). La marge laisse les
// insertions concurrentes se valider avant d'être chaînées. Après chaque scellement, l'ancre (dernier seq + empreinte)
// est écrite dans les journaux techniques (stdout → SIEM) : copie externe qui empêche une réécriture silencieuse.
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { empreinte, verifierSegment, controlerAncres, GENESE, type EntreeScellee, type RaisonRupture, type ResultatAncres } from '@/lib/audit-chaine'

/** Ancre de purge retenue après contrôle (SEC-3) : toutes les ancres, et la plus petite entrée encore présente. */
async function ancreControlee(db: Pick<Prisma.TransactionClient, 'auditPurge' | 'auditLog'>): Promise<ResultatAncres> {
  const [ancres, premiere] = await Promise.all([
    db.auditPurge.findMany({ select: { jusquaSeq: true, dernierHash: true, nb: true } }),
    db.auditLog.findFirst({ orderBy: { seq: 'asc' }, select: { seq: true } }),
  ])
  return controlerAncres(ancres, premiere)
}

export const MARGE_MS = 2 * 60_000
const LOT = 2000
const MAX_PAR_EXECUTION = 50_000
const cle = () => process.env.AUDIT_CHAIN_KEY?.trim() || null
const CHAMPS = { seq: true, createdAt: true, action: true, userId: true, userEmail: true, userRole: true, targetId: true, targetType: true, ip: true, details: true, organizationId: true, hashPrecedent: true, hash: true } as const

/** Scelle les entrées en attente ; renvoie le nombre scellé et l'ancre (dernier seq scellé et son empreinte). */
export async function scellerJournal(now = new Date()): Promise<{ scellees: number; ancre: { seq: string; hash: string } | null }> {
  let total = 0
  let ancre: { seq: string; hash: string } | null = null
  const limite = new Date(now.getTime() - MARGE_MS)
  while (total < MAX_PAR_EXECUTION) {
    const lot = await prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('acra-audit-chaine'))::text`)
      // Dernière entrée scellée ; à défaut (tout a été purgé), l'ancre de la dernière purge de rétention.
      const scellee = await tx.auditLog.findFirst({ where: { hash: { not: null } }, orderBy: { seq: 'desc' }, select: { seq: true, hash: true } })
      // SEC-3 : l'ancre n'est utilisée qu'une fois contrôlée ; sinon refus explicite (journal technique → SIEM, tâche en échec).
      let dernier: { seq: bigint; hash: string | null } | null = scellee
      if (!scellee) {
        const controle = await ancreControlee(tx)
        if (!controle.ok) {
          logger.error('AUDIT_ANCRE_INCOHERENTE', { audit: false, seq: controle.rupture.seq })
          throw new Error(`audit_ancre_incoherente:${controle.rupture.seq}`)
        }
        dernier = controle.ancre ? { seq: controle.ancre.jusquaSeq, hash: controle.ancre.dernierHash } : null
      }
      const aSceller = await tx.auditLog.findMany({
        where: { hash: null, createdAt: { lt: limite }, ...(dernier ? { seq: { gt: dernier.seq } } : {}) },
        orderBy: { seq: 'asc' }, take: LOT, select: CHAMPS,
      })
      let prev = dernier?.hash ?? GENESE
      for (const e of aSceller) {
        const h = empreinte(e, prev, cle())
        await tx.auditLog.update({ where: { seq: e.seq }, data: { hashPrecedent: prev, hash: h } })
        prev = h
      }
      const fin = aSceller.at(-1)
      return { n: aSceller.length, ancre: fin ? { seq: fin.seq.toString(), hash: prev } : null }
    }, { timeout: 120_000 })
    total += lot.n
    if (lot.ancre) ancre = lot.ancre
    if (lot.n < LOT) break
  }
  if (ancre) logger.info('AUDIT_ANCRE', { audit: false, seq: ancre.seq, hash: ancre.hash, scellees: total, cle: !!cle() })
  return { scellees: total, ancre }
}

export interface EtatChaine {
  ok: boolean; verifiees: number; nonScellees: number
  /** Entrées non scellées antérieures à la dernière scellée (insérées après coup) : ne peuvent plus entrer dans la chaîne. */
  horsOrdre: number
  rupture: { seq: string; raison: RaisonRupture } | null
  /** Entrées scellées SANS clé (antérieures à l'adoption de AUDIT_CHAIN_KEY) : à signaler si une clé est configurée. */
  sansCle: number
  dernier: { seq: string; createdAt: Date } | null
  cleConfiguree: boolean
}

/** Vérifie toute la chaîne (par lots, ordre seq) et compte les entrées non scellées. */
export async function verifierJournal(): Promise<EtatChaine> {
  // Après une purge de rétention, la chaîne repart de l'ancre (empreinte de la dernière entrée purgée et archivée), une
  // fois contrôlée (SEC-3, lib/audit-chaine controlerAncres). Ancre incohérente : rupture explicite, rien n'est vérifié.
  const controle = await ancreControlee(prisma)
  if (!controle.ok) {
    const scellee = await prisma.auditLog.findFirst({ where: { hash: { not: null } }, orderBy: { seq: 'desc' }, select: { seq: true } })
    return { ...(await comptes(scellee?.seq ?? null)), ok: false, verifiees: 0, sansCle: 0, rupture: controle.rupture, dernier: null, cleConfiguree: !!cle() }
  }
  const ancre = controle.ancre
  let prev = ancre?.dernierHash ?? GENESE
  let verifiees = 0
  let sansCle = 0
  let curseur: bigint | null = ancre?.jusquaSeq ?? null
  let dernier: EtatChaine['dernier'] = null
  for (;;) {
    const lot: EntreeScellee[] = await prisma.auditLog.findMany({
      where: { hash: { not: null }, ...(curseur !== null ? { seq: { gt: curseur } } : {}) }, orderBy: { seq: 'asc' }, take: 5000, select: CHAMPS,
    })
    if (!lot.length) break
    const r = verifierSegment(lot, prev, cle())
    verifiees += r.verifiees
    if (!r.ok) return { ...(await comptes(curseur)), ok: false, verifiees, sansCle, rupture: r.rupture, dernier, cleConfiguree: !!cle() }
    sansCle += r.sansCle
    prev = r.dernierHash
    const fin = lot.at(-1)!
    curseur = fin.seq; dernier = { seq: fin.seq.toString(), createdAt: fin.createdAt }
  }
  return { ...(await comptes(curseur)), ok: true, verifiees, sansCle, rupture: null, dernier, cleConfiguree: !!cle() }
}

async function comptes(dernierSeq: bigint | null) {
  const [nonScellees, horsOrdre] = await Promise.all([
    prisma.auditLog.count({ where: { hash: null } }),
    dernierSeq !== null ? prisma.auditLog.count({ where: { hash: null, seq: { lt: dernierSeq } } }) : Promise.resolve(0),
  ])
  return { nonScellees, horsOrdre }
}
