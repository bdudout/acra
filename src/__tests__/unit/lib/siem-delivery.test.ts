import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const safeHttpsRequest = vi.fn()
vi.mock('@/lib/safe-fetch.server', () => ({ safeHttpsRequest: (...a: unknown[]) => safeHttpsRequest(...a) }))

import { deliverSiemEvent } from '@/lib/siem.server'

describe('deliverSiemEvent (anti-SSRF)', () => {
  const fetchSpy = vi.fn()
  beforeEach(() => {
    safeHttpsRequest.mockReset()
    fetchSpy.mockReset()
    vi.stubGlobal('fetch', fetchSpy)
    delete process.env.SIEM_ALLOWED_HOSTS
  })
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.SIEM_ALLOWED_HOSTS })

  it('passe par safeHttpsRequest (jamais fetch) avec en-têtes, corps et délai', async () => {
    safeHttpsRequest.mockResolvedValue({ status: 200, headers: {}, body: Buffer.alloc(0) })
    const res = await deliverSiemEvent('https://siem.example.com/hec', 'Splunk abc', { a: 1 })
    expect(res).toEqual({ ok: true, code: 200 })
    expect(fetchSpy).not.toHaveBeenCalled()
    const [url, init] = safeHttpsRequest.mock.calls[0]
    expect(url).toBe('https://siem.example.com/hec')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Splunk abc')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"a":1}')
    expect(init.timeoutMs).toBeGreaterThan(0)
  })

  it('refus SSRF -> siem_refuse, sans fuite du message', async () => {
    safeHttpsRequest.mockRejectedValue(new Error('url_resout_ip_privee'))
    expect(await deliverSiemEvent('https://127.0.0.1/x', null, {})).toEqual({ ok: false, error: 'siem_refuse' })
    safeHttpsRequest.mockRejectedValue(new Error('url_non_autorisee'))
    expect(await deliverSiemEvent('http://x/', null, {})).toEqual({ ok: false, error: 'siem_refuse' })
  })

  it('erreur réseau -> siem_injoignable (pas de e.message)', async () => {
    safeHttpsRequest.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:6379'))
    expect(await deliverSiemEvent('https://siem.example.com/', null, {})).toEqual({ ok: false, error: 'siem_injoignable' })
  })

  it('statut HTTP non 2xx -> siem_http_<code>', async () => {
    safeHttpsRequest.mockResolvedValue({ status: 503, headers: {}, body: Buffer.alloc(0) })
    expect(await deliverSiemEvent('https://siem.example.com/', null, {})).toEqual({ ok: false, code: 503, error: 'siem_http_503' })
  })

  it('SIEM_ALLOWED_HOSTS défini : hôte hors liste refusé sans requête', async () => {
    process.env.SIEM_ALLOWED_HOSTS = 'siem.example.com'
    expect(await deliverSiemEvent('https://autre.example.org/', null, {})).toEqual({ ok: false, error: 'siem_refuse' })
    expect(safeHttpsRequest).not.toHaveBeenCalled()
  })

  it('SIEM interne déclaré dans SIEM_ALLOWED_HOSTS : envoi direct (IP privée admise), sans redirection', async () => {
    process.env.SIEM_ALLOWED_HOSTS = '10.0.0.0/8'
    fetchSpy.mockResolvedValue({ ok: true, status: 200 })
    expect(await deliverSiemEvent('http://10.1.2.3:8088/services/collector', 'Splunk t', { a: 1 })).toEqual({ ok: true, code: 200 })
    expect(safeHttpsRequest).not.toHaveBeenCalled()
    const [url, init] = fetchSpy.mock.calls[0]
    expect(url).toBe('http://10.1.2.3:8088/services/collector')
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual', body: JSON.stringify({ a: 1 }) })
    expect(init.headers).toMatchObject({ Authorization: 'Splunk t' })
  })

  it('SIEM interne en erreur : codes stables, aucun message système', async () => {
    process.env.SIEM_ALLOWED_HOSTS = '10.0.0.0/8'
    fetchSpy.mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.1.2.3:8088'))
    expect(await deliverSiemEvent('http://10.1.2.3:8088/', null, {})).toEqual({ ok: false, error: 'siem_injoignable' })
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 403 })
    expect(await deliverSiemEvent('http://10.1.2.3:8088/', null, {})).toEqual({ ok: false, code: 403, error: 'siem_http_403' })
  })
})
