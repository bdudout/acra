// G5b — cron du récapitulatif « Mes actions » : dû / pas dû, préférence de la personne, option de l'organisation,
// plafond global, double envoi évité (écriture conditionnée), isolation entre organisations, SMTP inutilisable.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  users: vi.fn(), updateMany: vi.fn(), orgs: vi.fn(), memberships: vi.fn(),
  config: vi.fn(), accessibles: vi.fn(), role: vi.fn(), gather: vi.fn(), validations: vi.fn(),
  send: vi.fn(), smtp: vi.fn(), audit: vi.fn(),
}))
vi.mock('@/lib/taches.server', () => ({ executerTache: (_t: string, _d: string, fn: () => Promise<Response>) => fn() }))
vi.mock('@/lib/cron-verrou.server', () => ({ avecVerrouCron: async (_t: string, fn: () => Promise<unknown>) => ({ execute: true, resultat: await fn() }) }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: m.users, updateMany: m.updateMany },
    organization: { findMany: m.orgs },
    orgMembership: { findMany: m.memberships },
  },
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.config }))
vi.mock('@/lib/org-context.server', () => ({ getAccessibleOrgIds: m.accessibles, roleSurRessource: m.role }))
vi.mock('@/lib/action-items.server', () => ({ gatherActionItems: m.gather }))
vi.mock('@/lib/validations-a-faire.server', () => ({ validationsAFaire: m.validations }))
vi.mock('@/lib/email', () => ({ sendEmail: m.send, getSmtpSettings: m.smtp, isUsable: (s: unknown) => !!s }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/org-invitation.server', () => ({ appUrl: (p: string) => `https://acra.test${p}` }))

import { POST } from '@/app/api/cron/recap-mes-actions/route'
import { envoyerRecapsMesActions } from '@/lib/recap-mes-actions.server'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

const NOW = new Date('2026-11-14T07:00:00Z')
const jours = (n: number) => new Date(NOW.getTime() + n * 86_400_000)
const user = (o: Record<string, unknown> = {}) => ({ id: 'u1', name: 'Jean Dupont', email: 'jean.dupont@x.fr', role: 'ANALYSTE', locale: 'fr', recapActionsEnvoyeLe: null, ...o })
const item = (titre: string, porteur: string, echeance: Date | null) => ({ id: titre, titre, porteur, echeance, statut: 'A_FAIRE', lien: '/x' })
const cfg = (o: Record<string, unknown> = {}, freq?: string) => ({
  incidentsActive: false, controlePermanentActive: false, auditInterneActive: false, registreRisquesActive: false, conformiteActive: false, strategieActive: false,
  rapportsConfig: freq ? { frequences: { 'MES-ACTIONS': freq } } : {},
  optionsGolden: { ...OPTIONS_GOLDEN_DEFAUT, recapActions: { ...OPTIONS_GOLDEN_DEFAUT.recapActions, ...o } },
})
// Actions par organisation : o2 contient une action dont « Jean Dupont » est porteur, mais u1 n'en est pas membre.
const ACTIONS: Record<string, ReturnType<typeof item>[]> = {
  o1: [item('Corriger le pare-feu', 'Jean Dupont', jours(-3)), item('Pas à moi', 'Autre', jours(-3)), item('Lointaine', 'Jean Dupont', jours(60))],
  o2: [item('Secret de o2', 'Jean Dupont', jours(-1))],
}

beforeEach(() => {
  vi.clearAllMocks()
  m.smtp.mockResolvedValue({ enabled: true })
  m.users.mockResolvedValue([user()])
  m.updateMany.mockResolvedValue({ count: 1 })
  m.accessibles.mockResolvedValue({ all: false, ids: ['o1'] })
  m.memberships.mockResolvedValue([{ organizationId: 'o1' }])
  m.orgs.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map(id => ({ id, nom: `Org ${id}` })))
  m.config.mockResolvedValue(cfg())
  m.role.mockResolvedValue('ANALYSTE')
  m.gather.mockImplementation(async (orgId: string) => ACTIONS[orgId] ?? [])
  m.validations.mockResolvedValue([])
  m.send.mockResolvedValue({ ok: true })
})

describe('POST /api/cron/recap-mes-actions', () => {
  it('401 sans secret valide, 503 sans CRON_SECRET', async () => {
    process.env.CRON_SECRET = 's3cret-s3cret-s3cret'
    expect((await POST(new NextRequest('http://x', { method: 'POST', headers: { authorization: 'Bearer non' } }))).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await POST(new NextRequest('http://x', { method: 'POST' }))).status).toBe(503)
  })
  it('avec le secret : exécute le passage et renvoie le résumé', async () => {
    process.env.CRON_SECRET = 's3cret-s3cret-s3cret'
    const res = await POST(new NextRequest('http://x', { method: 'POST', headers: { authorization: 'Bearer s3cret-s3cret-s3cret' } }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(expect.objectContaining({ ok: true, emailsSent: 1 }))
  })
})

describe('envoyerRecapsMesActions', () => {
  it('dû : un e-mail avec ses actions seulement, lien /actions?mine=1 sans jeton, envoi marqué par écriture conditionnée', async () => {
    const r = await envoyerRecapsMesActions(NOW)
    expect(r.emailsSent).toBe(1)
    expect(m.users.mock.calls[0][0].where).toEqual(expect.objectContaining({ isActive: true, recapActionsActif: true }))
    const mail = m.send.mock.calls[0][0]
    expect(mail.to).toBe('jean.dupont@x.fr')
    expect(mail.text).toContain('Corriger le pare-feu')
    expect(mail.text).not.toContain('Pas à moi')
    expect(mail.text).not.toContain('Lointaine')
    expect(mail.text).toContain('https://acra.test/actions?mine=1')
    expect(mail.html).not.toMatch(/token=|jeton=/i)
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: 'u1', recapActionsEnvoyeLe: null }, data: { recapActionsEnvoyeLe: NOW } })
    expect(m.audit).toHaveBeenCalledWith('RECAP_MES_ACTIONS_ENVOYE', expect.objectContaining({ details: expect.objectContaining({ emailsSent: 1 }) }))
    expect(JSON.stringify(m.audit.mock.calls[0][1])).not.toContain('pare-feu')
  })
  it('isolation : une action d’une organisation dont la personne n’est pas membre n’apparaît jamais', async () => {
    await envoyerRecapsMesActions(NOW)
    expect(m.gather.mock.calls.map(c => c[0])).toEqual(['o1'])
    expect(m.send.mock.calls[0][0].text).not.toContain('Secret de o2')
    expect(m.validations).toHaveBeenCalledWith('u1', 'ANALYSTE', ['o1'])
  })
  it('pas dû (hebdomadaire, envoyé il y a 3 jours) → aucun e-mail, aucune écriture', async () => {
    m.users.mockResolvedValue([user({ recapActionsEnvoyeLe: jours(-3) })])
    const r = await envoyerRecapsMesActions(NOW)
    expect(r.emailsSent).toBe(0)
    expect(m.send).not.toHaveBeenCalled()
    expect(m.updateMany).not.toHaveBeenCalled()
  })
  it('fréquence de l’organisation réglée par l’ADMIN (mensuelle) : pas dû 8 jours après le dernier envoi', async () => {
    m.config.mockResolvedValue(cfg({}, 'MENSUEL'))
    m.users.mockResolvedValue([user({ recapActionsEnvoyeLe: jours(-8) })])
    expect((await envoyerRecapsMesActions(NOW)).emailsSent).toBe(0)
  })
  it('désactivé par l’organisation → aucune collecte ni e-mail', async () => {
    m.config.mockResolvedValue(cfg({ actif: false }))
    expect((await envoyerRecapsMesActions(NOW)).emailsSent).toBe(0)
    expect(m.gather).not.toHaveBeenCalled()
  })
  it('désactivé par la personne : exclue par la requête', async () => {
    await envoyerRecapsMesActions(NOW)
    expect(m.users.mock.calls[0][0].where.recapActionsActif).toBe(true)
  })
  it('rien à dire → pas d’e-mail, mais passage marqué (même écriture conditionnée)', async () => {
    m.gather.mockResolvedValue([item('Lointaine', 'Jean Dupont', jours(60))])
    expect((await envoyerRecapsMesActions(NOW)).emailsSent).toBe(0)
    expect(m.send).not.toHaveBeenCalled()
    expect(m.updateMany).toHaveBeenCalledTimes(1)
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: 'u1', recapActionsEnvoyeLe: null }, data: { recapActionsEnvoyeLe: NOW } })
  })
  it('sendEmail lève : erreur comptée, réservation annulée, la personne suivante est traitée', async () => {
    m.users.mockResolvedValue([user({ id: 'a', email: 'a@x.fr' }), user({ id: 'b', email: 'b@x.fr' })])
    m.send.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ ok: true })
    const r = await envoyerRecapsMesActions(NOW)
    expect(r.erreurs).toBe(1)
    expect(r.emailsSent).toBe(1)
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: 'a', recapActionsEnvoyeLe: NOW }, data: { recapActionsEnvoyeLe: null } })
    expect(m.audit.mock.calls[0][1].details.erreurs).toBe(1)
  })
  it('une organisation n’entre que si SA fréquence est périodique et due : A_LA_DEMANDE jamais, HEBDOMADAIRE oui', async () => {
    m.accessibles.mockResolvedValue({ all: false, ids: ['o1', 'o2'] })
    m.config.mockImplementation(async (id: string) => cfg({}, id === 'o1' ? 'A_LA_DEMANDE' : 'HEBDOMADAIRE'))
    await envoyerRecapsMesActions(NOW)
    expect(m.gather.mock.calls.map(c => c[0])).toEqual(['o2'])
    expect(m.send.mock.calls[0][0].text).not.toContain('Org o1')
  })
  it('rôle EFFECTIF dans l’organisation transmis à la collecte (pas le rôle d’instance)', async () => {
    m.role.mockResolvedValue('LECTEUR')
    await envoyerRecapsMesActions(NOW)
    expect(m.role).toHaveBeenCalledWith('u1', 'ANALYSTE', 'o1')
    expect(m.gather.mock.calls[0][2].role).toBe('LECTEUR')
  })
  it('requête : comptes à e-mail non vérifié exclus ; plus anciennement traités d’abord ; nombre de personnes borné', async () => {
    await envoyerRecapsMesActions(NOW, 500, 2000)
    const q = m.users.mock.calls[0][0]
    expect(q.where.OR).toEqual([{ emailVerificationRequired: false }, { emailVerified: { not: null } }])
    expect(q.orderBy).toEqual([{ recapActionsEnvoyeLe: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }])
    expect(q.take).toBe(2000)
  })
  it('borne de personnes par passage atteinte → signalée', async () => {
    m.users.mockResolvedValue([user({ id: 'a' }), user({ id: 'b' })])
    const r = await envoyerRecapsMesActions(NOW, 500, 2)
    expect(r.utilisateurs).toBe(2)
    expect(r.plafondAtteint).toBe(true)
  })
  it('double envoi évité : la ligne a déjà été marquée par un passage concurrent → pas d’e-mail', async () => {
    m.updateMany.mockResolvedValue({ count: 0 })
    const r = await envoyerRecapsMesActions(NOW)
    expect(r.emailsSent).toBe(0)
    expect(r.conflits).toBe(1)
    expect(m.send).not.toHaveBeenCalled()
  })
  it('échec d’envoi : marquage annulé pour réessayer au prochain passage', async () => {
    m.send.mockResolvedValue({ ok: false })
    const r = await envoyerRecapsMesActions(NOW)
    expect(r.emailsSkipped).toBe(1)
    expect(m.updateMany).toHaveBeenLastCalledWith({ where: { id: 'u1', recapActionsEnvoyeLe: NOW }, data: { recapActionsEnvoyeLe: null } })
  })
  it('plafond global par passage', async () => {
    m.users.mockResolvedValue([user({ id: 'a', email: 'a@x.fr', name: 'Jean Dupont' }), user({ id: 'b', email: 'b@x.fr', name: 'Jean Dupont' }), user({ id: 'c', email: 'c@x.fr', name: 'Jean Dupont' })])
    const r = await envoyerRecapsMesActions(NOW, 2)
    expect(r.emailsSent).toBe(2)
    expect(r.plafondAtteint).toBe(true)
    expect(m.send).toHaveBeenCalledTimes(2)
  })
  it('plafond d’éléments de l’organisation : « et N autres »', async () => {
    m.config.mockResolvedValue(cfg({ plafond: 5 }))
    m.gather.mockResolvedValue(Array.from({ length: 8 }, (_, i) => item(`A${i}`, 'Jean Dupont', jours(-1 - i))))
    await envoyerRecapsMesActions(NOW)
    expect(m.send.mock.calls[0][0].text).toMatch(/3 autres/)
  })
  it('un seul e-mail regroupant plusieurs organisations, une section chacune', async () => {
    m.accessibles.mockResolvedValue({ all: false, ids: ['o1', 'o2'] })
    await envoyerRecapsMesActions(NOW)
    expect(m.send).toHaveBeenCalledTimes(1)
    const t = m.send.mock.calls[0][0].text as string
    expect(t).toContain('Org o1')
    expect(t).toContain('Org o2')
    expect(t).toContain('Secret de o2')
  })
  it('SUPER_ADMIN : seulement ses organisations d’appartenance directe, jamais toute l’instance', async () => {
    m.users.mockResolvedValue([user({ role: 'SUPER_ADMIN' })])
    m.accessibles.mockResolvedValue({ all: true, ids: [] })
    await envoyerRecapsMesActions(NOW)
    expect(m.gather.mock.calls.map(c => c[0])).toEqual(['o1'])
  })
  it('SMTP inutilisable → sortie propre sans lecture des utilisateurs', async () => {
    m.smtp.mockResolvedValue(null)
    const r = await envoyerRecapsMesActions(NOW)
    expect(r).toEqual(expect.objectContaining({ ignore: 'smtp_indisponible', emailsSent: 0 }))
    expect(m.users).not.toHaveBeenCalled()
  })
})
