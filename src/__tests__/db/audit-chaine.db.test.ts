/**
 * Journal d'audit infalsifiable, sur base réelle : le déclencheur refuse modification et suppression ; le scellement
 * chaîne les entrées ; la vérification détecte une falsification faite en contournant le déclencheur (administrateur de
 * base malveillant), puis la chaîne redevient intègre une fois le contenu d'origine rétabli.
 */
import { describe, it, expect, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { scellerJournal, verifierJournal } from '@/lib/audit-chaine.server'

afterAll(async () => { await prisma.$disconnect() })
const futur = () => new Date(Date.now() + 10 * 60_000) // au-delà de la marge : tout est scellable

describe('journal d’audit infalsifiable (base réelle)', () => {
  it('modification et suppression refusées par la base', async () => {
    const e = await prisma.auditLog.create({ data: { action: 'TEST_CHAINE', details: '{"n":1}' } })
    await expect(prisma.auditLog.update({ where: { id: e.id }, data: { action: 'FALSIFIE' } })).rejects.toThrow(/immuable/)
    await expect(prisma.auditLog.delete({ where: { id: e.id } })).rejects.toThrow(/immuable/)
  })

  it('scellement puis vérification : chaîne intègre ; une entrée scellée ne se re-scelle pas', async () => {
    await prisma.auditLog.create({ data: { action: 'TEST_CHAINE', details: '{"n":2}' } })
    const s = await scellerJournal(futur())
    expect(s.scellees).toBeGreaterThan(0)
    expect(await prisma.auditLog.count({ where: { hash: null } })).toBe(0)
    const v = await verifierJournal()
    expect(v).toMatchObject({ ok: true, nonScellees: 0, rupture: null })
    expect(v.verifiees).toBeGreaterThan(1)
    const e = await prisma.auditLog.findFirst({ where: { action: 'TEST_CHAINE' }, orderBy: { seq: 'desc' } })
    await expect(prisma.auditLog.update({ where: { id: e!.id }, data: { hash: 'x' } })).rejects.toThrow(/immuable/)
  })

  it('falsification en contournant le déclencheur : rupture détectée et localisée', async () => {
    const cible = await prisma.auditLog.findFirst({ where: { action: 'TEST_CHAINE', details: '{"n":1}' } })
    const avant = cible!.details
    await prisma.$executeRawUnsafe('ALTER TABLE "AuditLog" DISABLE TRIGGER "AuditLog_immuable"')
    try {
      await prisma.$executeRaw`UPDATE "AuditLog" SET details = '{"n":999}' WHERE id = ${cible!.id}`
      const v = await verifierJournal()
      expect(v).toMatchObject({ ok: false, rupture: { seq: cible!.seq.toString(), raison: 'contenu_modifie' } })
      await prisma.$executeRaw`UPDATE "AuditLog" SET details = ${avant} WHERE id = ${cible!.id}`
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "AuditLog" ENABLE TRIGGER "AuditLog_immuable"')
    }
    expect((await verifierJournal()).ok).toBe(true)
  })

  it('SEC-3 : fausse ancre de purge insérée alors que les entrées ≤ N sont encore là : refusée, l’altération reste visible', async () => {
    await scellerJournal(futur())
    const derniere = await prisma.auditLog.findFirst({ where: { hash: { not: null } }, orderBy: { seq: 'desc' } })
    const cible = await prisma.auditLog.findFirst({ where: { action: 'TEST_CHAINE', details: '{"n":1}' } })
    const fausse = await prisma.auditPurge.create({ data: { jusquaSeq: derniere!.seq, dernierHash: derniere!.hash!, nb: 1, avant: new Date(), archiveCle: 'x', archiveSha256: 'x' } })
    await prisma.$executeRawUnsafe('ALTER TABLE "AuditLog" DISABLE TRIGGER "AuditLog_immuable"')
    try {
      await prisma.$executeRaw`UPDATE "AuditLog" SET details = '{"n":999}' WHERE id = ${cible!.id}`
      expect(await verifierJournal()).toMatchObject({ ok: false, verifiees: 0, rupture: { seq: derniere!.seq.toString(), raison: 'ancre_incoherente' } })
      await prisma.$executeRaw`UPDATE "AuditLog" SET details = '{"n":1}' WHERE id = ${cible!.id}`
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "AuditLog" ENABLE TRIGGER "AuditLog_immuable"')
      await prisma.$executeRawUnsafe('ALTER TABLE "AuditPurge" DISABLE TRIGGER "AuditPurge_insertion_seule"')
      await prisma.auditPurge.delete({ where: { id: fausse.id } })
      await prisma.$executeRawUnsafe('ALTER TABLE "AuditPurge" ENABLE TRIGGER "AuditPurge_insertion_seule"')
    }
    expect((await verifierJournal()).ok).toBe(true)
  })

  it('SEC-3 : TRUNCATE refusé sur le journal et sur les ancres (même avec la variable de purge)', async () => {
    await expect(prisma.$executeRawUnsafe('TRUNCATE "AuditLog"')).rejects.toThrow(/TRUNCATE interdit/)
    await expect(prisma.$executeRawUnsafe('TRUNCATE "AuditPurge"')).rejects.toThrow(/TRUNCATE interdit/)
    await expect(prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT set_config('acra.audit_purge', 'on', true)`
      await tx.$executeRawUnsafe('TRUNCATE "AuditLog"')
    })).rejects.toThrow(/TRUNCATE interdit/)
    expect(await prisma.auditLog.count()).toBeGreaterThan(0)
  })
})

import { purgerJournal } from '@/lib/audit-purge.server'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { getDocumentStorage } from '@/lib/document-storage'

describe('rétention : purge archivée (base réelle)', () => {
  it('sans rétention : rien n’est purgé', async () => {
    await prisma.siemConfig.upsert({ where: { id: 'global' }, create: { id: 'global', auditRetentionMois: null }, update: { auditRetentionMois: null } })
    expect(await purgerJournal()).toEqual({ purgees: 0, raison: 'retention_non_definie' })
  })
  it('purge des entrées scellées anciennes : archive vérifiable, ancre, chaîne toujours intègre, scellement qui reprend', async () => {
    await scellerJournal(futur())
    await prisma.siemConfig.update({ where: { id: 'global' }, data: { auditRetentionMois: 12 } })
    const dansDeuxAns = new Date(Date.now() + 2 * 365 * 86_400_000) // tout le journal actuel devient « ancien »
    const avant = await prisma.auditLog.count()
    const r = await purgerJournal(dansDeuxAns)
    expect(r.purgees).toBe(avant)
    if (!('archiveCle' in r)) throw new Error('pas d’archive')
    const archive = await (await getDocumentStorage()).get(r.archiveCle)
    expect(createHash('sha256').update(archive).digest('hex')).toBe(r.archiveSha256)
    expect(gunzipSync(archive).toString('utf8').trim().split('\n')).toHaveLength(avant)
    expect(await prisma.auditLog.count()).toBe(0)
    // Nouvelles entrées : elles se chaînent à l'ancre de la purge, la vérification reste intègre.
    await prisma.auditLog.create({ data: { action: 'TEST_APRES_PURGE' } })
    // SEC-3 : une fausse ancre (« purgé jusqu'à 10^12 ») ne bloque pas silencieusement le scellement : refus explicite.
    const fausse = await prisma.auditPurge.create({ data: { jusquaSeq: BigInt('1000000000000'), dernierHash: 'x', nb: 1, avant: new Date(), archiveCle: 'x', archiveSha256: 'x' } })
    try {
      await expect(scellerJournal(futur())).rejects.toThrow(/audit_ancre_incoherente:1000000000000/)
      expect(await prisma.auditLog.count({ where: { hash: null } })).toBe(1)
      expect(await verifierJournal()).toMatchObject({ ok: false, rupture: { seq: '1000000000000', raison: 'ancre_incoherente' }, nonScellees: 1 })
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "AuditPurge" DISABLE TRIGGER "AuditPurge_insertion_seule"')
      await prisma.auditPurge.delete({ where: { id: fausse.id } })
      await prisma.$executeRawUnsafe('ALTER TABLE "AuditPurge" ENABLE TRIGGER "AuditPurge_insertion_seule"')
    }
    await scellerJournal(futur())
    expect(await verifierJournal()).toMatchObject({ ok: true, verifiees: 1 })
    // SEC-3 : l'ancre est en insertion seule, même avec la variable de purge positionnée.
    const ancre = await prisma.auditPurge.findFirst({ orderBy: { jusquaSeq: 'desc' } })
    await expect(prisma.auditPurge.update({ where: { id: ancre!.id }, data: { jusquaSeq: ancre!.jusquaSeq + BigInt(1000) } })).rejects.toThrow(/AuditPurge/)
    await expect(prisma.auditPurge.delete({ where: { id: ancre!.id } })).rejects.toThrow(/AuditPurge/)
    await expect(prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT set_config('acra.audit_purge', 'on', true)`
      await tx.auditPurge.delete({ where: { id: ancre!.id } })
    })).rejects.toThrow(/AuditPurge/)
    await prisma.siemConfig.update({ where: { id: 'global' }, data: { auditRetentionMois: null } })
  })
})
