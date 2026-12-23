import { beforeEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ demo: vi.fn(), config: vi.fn() }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: m.demo, getDemoConfig: m.config }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => null) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { configuration: { findUnique: vi.fn(async () => null) } } }))
import { GET } from '@/app/api/demo/status/route'
beforeEach(() => {
  m.demo.mockResolvedValue(true)
  m.config.mockResolvedValue({ inactivityDays: 12, hardCapDays: 45, warningDays: 5, maxAnalysesPerOrg: 3, maxActiveOrgs: 9 })
})
it('expose aux visiteurs les seuls délais de purge effectifs (pas les plafonds anti-abus)', async () => {
  expect((await (await GET()).json()).purge).toEqual({ inactivityDays: 12, hardCapDays: 45, warningDays: 5, unverifiedHours: 24 })
})
it('hors démo : aucun délai', async () => {
  m.demo.mockResolvedValue(false)
  expect(await (await GET()).json()).toEqual({ demo: false })
})
