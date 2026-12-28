// Refonte 2026-12 (49, 54) : un événement du journal s'affiche avec son libellé ; un code sans traduction reste tel quel.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { libelleActionAudit, libelleCibleAudit, libelleRoleAudit } from '@/lib/audit-libelles'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

describe('libellés du journal d’audit', () => {
  it('traduit un code connu, rend null pour un code sans traduction', () => {
    expect(libelleActionAudit(fr, 'ORGANIZATION_CONFIG_UPDATED')).toBe('Configuration de l’organisation modifiée')
    expect(libelleActionAudit(fr, 'CODE_INCONNU')).toBeNull()
    expect(libelleActionAudit(fr, 'constructor')).toBeNull()
  })
  it('rôle et cible : traduction sinon valeur brute', () => {
    expect(libelleRoleAudit(fr, 'ADMIN')).toBe(fr.roles.ADMIN)
    expect(libelleRoleAudit(fr, 'ROLE_X')).toBe('ROLE_X')
    expect(libelleCibleAudit(fr, 'organization')).toBe('Organisation')
    expect(libelleCibleAudit(fr, 'ANALYSE')).toBe('Analyse')
    expect(libelleCibleAudit(fr, 'autre_cible')).toBe('autre_cible')
  })
  it('chaque action de l’union AuditAction a un libellé', () => {
    const union = readFileSync('src/lib/logger.ts', 'utf8').match(/export type AuditAction =([\s\S]*?)\n\n/)![1]
    const codes = [...union.replace(/\/\/.*$/gm, '').matchAll(/'([A-Z0-9_]+)'/g)].map(x => x[1])
    expect(codes.length).toBeGreaterThan(100)
    expect(codes.filter(c => libelleActionAudit(fr, c) === null)).toEqual([])
  })
  it('événement d’incident enregistré avec le code de configuration : « Incident »', () => {
    expect(libelleActionAudit(fr, 'ORGANIZATION_CONFIG_UPDATED', { scope: 'incident', action: 'create' })).toBe('Incident')
    expect(libelleActionAudit(fr, 'ORGANIZATION_CONFIG_UPDATED', '{"scope":"incident"}')).toBe('Incident')
    for (const d of [null, '{pas du json', '"x"', 'null', { scope: 'registre-tic' }]) expect(libelleActionAudit(fr, 'ORGANIZATION_CONFIG_UPDATED', d)).toBe('Configuration de l’organisation modifiée')
    expect(libelleActionAudit(fr, 'INCIDENT_DELETED', { scope: 'incident' })).toBe('Incident supprimé')
  })
  it('mêmes codes dans les 5 langues', () => {
    for (const t of [en, de, es, itLang]) {
      expect(Object.keys(t.auditActions).sort()).toEqual(Object.keys(fr.auditActions).sort())
      expect(Object.keys(t.auditCibles).sort()).toEqual(Object.keys(fr.auditCibles).sort())
    }
  })
})
