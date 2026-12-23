// /api/modules expose l'option `soaLectureSeuleActive` de l'organisation ACTIVE : la navigation en déduit l'entrée
// Conformité de Lecteur et Métier (accesEcranSoa). Jamais l'option d'une autre organisation.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ session: vi.fn(), scope: vi.fn(), cfg: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/rapport-model', () => ({ accesModuleRapports: () => false }))

import { GET } from '@/app/api/modules/route'

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'LECTEUR' } })
  m.scope.mockResolvedValue({ activeOrgId: 'orgA', role: 'LECTEUR', scope: { visibleOrgIds: ['orgA'] } })
  m.cfg.mockImplementation(async (id: string) => ({ soaLectureSeuleActive: id === 'orgB' }))
})

describe('GET /api/modules — option SoA en lecture seule', () => {
  it('lit l’option de l’organisation active seulement', async () => {
    expect((await (await GET()).json()).soaLectureSeuleActive).toBe(false)
    expect(m.cfg).toHaveBeenCalledWith('orgA')
    m.scope.mockResolvedValue({ activeOrgId: 'orgB', role: 'LECTEUR', scope: { visibleOrgIds: ['orgB'] } })
    expect((await (await GET()).json()).soaLectureSeuleActive).toBe(true)
  })
  it('sans session : option éteinte', async () => {
    m.session.mockResolvedValue(null)
    expect((await (await GET()).json()).soaLectureSeuleActive).toBe(false)
  })
  it('rôle EFFECTIF dans l’organisation active, pas le rôle de compte (menu)', async () => {
    m.scope.mockResolvedValue({ activeOrgId: 'orgA', role: 'RSSI', scope: { visibleOrgIds: ['orgA'] } })
    expect((await (await GET()).json()).role).toBe('RSSI')
  })
})
