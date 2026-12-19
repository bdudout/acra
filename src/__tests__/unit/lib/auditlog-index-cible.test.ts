// ─── Index du journal sur la cible (lot G4d) ───
// Le cron des arrêtés (D14e) cherche le marqueur de blocage par organisation + action + type + identifiant de cible :
// sans index, chaque passage parcourt tout le journal de l'organisation.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

describe('AuditLog : index (organizationId, action, targetType, targetId)', () => {
  it('déclaré dans le schéma et créé par une migration additive', () => {
    const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
    const modele = schema.slice(schema.indexOf('model AuditLog {'), schema.indexOf('}', schema.indexOf('model AuditLog {')))
    expect(modele).toContain('@@index([organizationId, action, targetType, targetId])')
    const dir = join(process.cwd(), 'prisma/migrations')
    const sql = readdirSync(dir).filter(d => d.endsWith('_auditlog_index_cible')).map(d => readFileSync(join(dir, d, 'migration.sql'), 'utf8')).join('\n')
    expect(sql).toMatch(/CREATE INDEX (IF NOT EXISTS )?"AuditLog_organizationId_action_targetType_targetId_idx" ON "AuditLog"\("organizationId", "action", "targetType", "targetId"\)/)
    expect(sql).not.toMatch(/DROP|ALTER TABLE|UPDATE|DELETE/i)
  })
})
