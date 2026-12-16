// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { enregistrerAtelier, reinitialiserEnvois } from '@/lib/atelier-save'

const msgs = { conflit: 'Modifié par un autre utilisateur', echec: 'Sauvegarde échouée' }
const reponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
afterEach(() => { vi.unstubAllGlobals(); reinitialiserEnvois() })

describe('enregistrerAtelier', () => {
  it('envoie la révision connue en If-Match et retient celle renvoyée', async () => {
    const fetchMock = vi.fn(async () => reponse(200, { ok: true, revision: 4 }))
    vi.stubGlobal('fetch', fetchMock)
    const revision = { current: 3 }
    await enregistrerAtelier('an1', 2, { sourcesRisque: [] }, revision, msgs)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/analyses/an1/workshop/2')
    expect(init.method).toBe('PUT')
    expect((init.headers as Record<string, string>)['If-Match']).toBe('3')
    expect(revision.current).toBe(4)
  })
  it('409 → erreur « modifié par un autre utilisateur », révision inchangée', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(409, { error: 'CONFLIT_EDITION', revision: 7 })))
    const revision = { current: 3 }
    await expect(enregistrerAtelier('an1', 2, {}, revision, msgs)).rejects.toThrow(msgs.conflit)
    expect(revision.current).toBe(3)
  })
  it('autre échec → message d\'échec', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(500, { error: 'x' })))
    await expect(enregistrerAtelier('an1', 2, {}, { current: 0 }, msgs)).rejects.toThrow(msgs.echec)
  })
})

// ─── Brouillon local (intégrité : une saisie non enregistrée n'est jamais perdue) ─────────────
import { lireBrouillon, effacerBrouillon, renvoyerBrouillon } from '@/lib/atelier-save'

describe('brouillon local d\'atelier', () => {
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals() })

  it('échec (réseau ou serveur) → la saisie est gardée avec la révision sur laquelle elle s\'appuie ; nouvelle tentative possible', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const err = await enregistrerAtelier('an1', 2, { sourcesRisque: [{ nom: 'X' }] }, { current: 3 }, msgs).catch(e => e)
    expect(err.message).toBe(msgs.echec)
    expect(err.reessayable).toBe(true)
    const b = lireBrouillon('an1', 2)
    expect(b).toMatchObject({ data: { sourcesRisque: [{ nom: 'X' }] }, revision: 3 })
    expect(typeof b!.date).toBe('string')
  })
  it('conflit (409) : brouillon gardé, erreur NON réessayable (ne pas écraser le travail d\'un autre)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(409, { error: 'CONFLIT_EDITION', revision: 5 })))
    const err = await enregistrerAtelier('an1', 2, { a: 1 }, { current: 3 }, msgs).catch(e => e)
    expect(err.reessayable).toBe(false)
    expect(lireBrouillon('an1', 2)?.revision).toBe(3)
  })
  it('succès : le brouillon est effacé', async () => {
    localStorage.setItem('acra:brouillon-atelier:an1:2', JSON.stringify({ data: {}, revision: 1, date: 'x' }))
    vi.stubGlobal('fetch', vi.fn(async () => reponse(200, { ok: true, revision: 2 })))
    await enregistrerAtelier('an1', 2, { a: 1 }, { current: 1 }, msgs)
    expect(lireBrouillon('an1', 2)).toBeNull()
  })
  it('renvoi d\'un brouillon après rechargement : envoyé avec SA révision d\'origine', async () => {
    localStorage.setItem('acra:brouillon-atelier:an1:4', JSON.stringify({ data: { scenariosOperationnels: [] }, revision: 7, date: 'x' }))
    const f = vi.fn(async () => reponse(200, { ok: true, revision: 8 }))
    vi.stubGlobal('fetch', f)
    expect(await renvoyerBrouillon('an1', 4)).toBe('ok')
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>)['If-Match']).toBe('7')
    expect(lireBrouillon('an1', 4)).toBeNull()
  })
  it('renvoi refusé par conflit : brouillon conservé (téléchargeable)', async () => {
    localStorage.setItem('acra:brouillon-atelier:an1:4', JSON.stringify({ data: {}, revision: 7, date: 'x' }))
    vi.stubGlobal('fetch', vi.fn(async () => reponse(409, { error: 'CONFLIT_EDITION' })))
    expect(await renvoyerBrouillon('an1', 4)).toBe('conflit')
    expect(lireBrouillon('an1', 4)).not.toBeNull()
    effacerBrouillon('an1', 4)
    expect(lireBrouillon('an1', 4)).toBeNull()
  })
  it('stockage indisponible (navigation privée) : aucune exception', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    expect(lireBrouillon('an1', 1)).toBeNull()
    vi.restoreAllMocks()
  })
})

// ─── Issue #298 : sauvegardes en série, remplacement après conflit, fichier de saisie réimportable ──
import { garderBrouillon, fichierBrouillon, lireFichierBrouillon, deduireAtelier, FORMAT_FICHIER_SAISIE } from '@/lib/atelier-save'

describe('enregistrerAtelier — une seule sauvegarde à la fois (#298)', () => {
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals() })

  it('deux sauvegardes rapprochées : la seconde attend la première et part avec la NOUVELLE révision (plus de conflit avec soi-même)', async () => {
    let rev = 3
    let enCours = 0, maxEnCours = 0
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      enCours++; maxEnCours = Math.max(maxEnCours, enCours)
      await new Promise(r => setTimeout(r, 5))
      enCours--
      const attendue = Number((init.headers as Record<string, string>)['If-Match'])
      if (attendue !== rev) return reponse(409, { error: 'CONFLIT_EDITION', revision: rev })
      rev++
      return reponse(200, { ok: true, revision: rev })
    })
    vi.stubGlobal('fetch', f)
    const revision = { current: 3 }
    await Promise.all([
      enregistrerAtelier('an9', 1, { v: 1 }, revision, msgs),
      enregistrerAtelier('an9', 1, { v: 2 }, revision, msgs),
    ])
    expect(maxEnCours).toBe(1)
    expect(revision.current).toBe(5)
    expect(lireBrouillon('an9', 1)).toBeNull()
  })
  it('un nouvel écran (révision chargée avant la fin du dernier envoi) repart de la révision produite par cet onglet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(200, { ok: true, revision: 11 })))
    await enregistrerAtelier('an8', 2, {}, { current: 10 }, msgs)
    const f = vi.fn(async () => reponse(200, { ok: true, revision: 12 }))
    vi.stubGlobal('fetch', f)
    const revisionPage = { current: 10 }
    await enregistrerAtelier('an8', 2, {}, revisionPage, msgs)
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>)['If-Match']).toBe('11')
    expect(revisionPage.current).toBe(12)
  })
  it('révision retenue devenue fausse : une seule reprise avec la révision de l\'écran', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(200, { ok: true, revision: 6 })))
    await enregistrerAtelier('an6', 1, {}, { current: 5 }, msgs)
    const f = vi.fn(async (_u: string, init: RequestInit) => (init.headers as Record<string, string>)['If-Match'] === '2' ? reponse(200, { ok: true, revision: 3 }) : reponse(409, {}))
    vi.stubGlobal('fetch', f)
    const r = { current: 2 }
    await enregistrerAtelier('an6', 1, {}, r, msgs)
    expect(f).toHaveBeenCalledTimes(2)
    expect(r.current).toBe(3)
  })
  it('une sauvegarde qui échoue ne bloque pas les suivantes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(500, {})))
    await enregistrerAtelier('an7', 1, {}, { current: 0 }, msgs).catch(() => null)
    vi.stubGlobal('fetch', vi.fn(async () => reponse(200, { ok: true, revision: 1 })))
    await expect(enregistrerAtelier('an7', 1, {}, { current: 0 }, msgs)).resolves.toBeUndefined()
  })
})

describe('renvoyerBrouillon — remplacer après conflit (#298)', () => {
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals() })
  it('forcer : envoyé SANS If-Match (remplace la version enregistrée), brouillon effacé', async () => {
    garderBrouillon('an1', 1, { data: { valeursMetier: [] }, revision: 2, date: 'x' })
    const f = vi.fn(async () => reponse(200, { ok: true, revision: 9 }))
    vi.stubGlobal('fetch', f)
    expect(await renvoyerBrouillon('an1', 1, { forcer: true })).toBe('ok')
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>)['If-Match']).toBeUndefined()
    expect(lireBrouillon('an1', 1)).toBeNull()
  })
})

describe('fichier de saisie téléchargé / réimporté (#298)', () => {
  const b = { data: { valeursMetier: [{ id: 'v1', nom: 'Paie' }] }, revision: 4, date: '2026-11-26T10:00:00.000Z' }
  it('le fichier porte son format, l\'analyse et l\'atelier', () => {
    expect(fichierBrouillon('an1', 1, b)).toEqual({ format: FORMAT_FICHIER_SAISIE, analyseId: 'an1', atelier: 1, ...b })
  })
  it('relit un fichier récent', () => {
    expect(lireFichierBrouillon(JSON.stringify(fichierBrouillon('an1', 1, b)))).toEqual({ analyseId: 'an1', atelier: 1, brouillon: b })
  })
  it('relit un ancien fichier (sans analyse) : atelier déduit du nom du fichier, puis du contenu', () => {
    expect(lireFichierBrouillon(JSON.stringify(b), 'acra-atelier-3-saisie-non-enregistree.json')).toEqual({ analyseId: null, atelier: 3, brouillon: b })
    expect(lireFichierBrouillon(JSON.stringify(b), 'saisie.json')).toEqual({ analyseId: null, atelier: 1, brouillon: b })
  })
  it('un export d\'analyse ou un JSON quelconque n\'est pas une saisie', () => {
    expect(lireFichierBrouillon(JSON.stringify({ nom: 'Analyse', cadrage: {} }))).toBeNull()
    expect(lireFichierBrouillon('[1,2]')).toBeNull()
    expect(lireFichierBrouillon('pas du json')).toBeNull()
    expect(lireFichierBrouillon(JSON.stringify({ data: 'x', revision: 1, date: 'x' }))).toBeNull()
  })
  it('deduireAtelier : d\'après les clés de la saisie', () => {
    expect(deduireAtelier({ sourcesRisque: [] })).toBe(2)
    expect(deduireAtelier({ partiesPrenantes: [] })).toBe(3)
    expect(deduireAtelier({ scenariosOperationnels: [] })).toBe(4)
    expect(deduireAtelier({ risques: [], mesures: [] })).toBe(5)
    expect(deduireAtelier({ autre: 1 })).toBeNull()
  })
})

// ─── KO-1 (recette 2026-12-16, #298) : fermeture d'onglet moins de 1,5 s après une saisie ─────────────
import { brouillonDejaEnregistre, LIMITE_KEEPALIVE_OCTETS, reconcilierBrouillon } from '@/lib/atelier-save'

describe('enregistrerAtelier au départ de la page (pagehide / beforeunload)', () => {
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); reinitialiserEnvois() })

  it('écrit le brouillon de façon SYNCHRONE avant l\'envoi, puis envoie en keepalive', () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => { /* la page se ferme : jamais de réponse */ }))
    vi.stubGlobal('fetch', fetchMock)
    void enregistrerAtelier('an1', 1, { perimetre: 'P' }, { current: 5 }, msgs, { depart: true })
    // Sans aucun await : le brouillon et l'envoi existent déjà quand le gestionnaire pagehide rend la main.
    const b = lireBrouillon('an1', 1)
    expect(b?.data).toEqual({ perimetre: 'P' })
    expect(b?.revision).toBe(5)
    expect(b?.depart).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.keepalive).toBe(true)
    expect((init.headers as Record<string, string>)['If-Match']).toBe('5')
  })

  it('n\'attend pas la file d\'attente : l\'envoi part même si un envoi précédent est en cours', async () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => { /* envoi précédent jamais terminé */ }))
    vi.stubGlobal('fetch', fetchMock)
    void enregistrerAtelier('an1', 1, { perimetre: 'A' }, { current: 1 }, msgs)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    void enregistrerAtelier('an1', 1, { perimetre: 'B' }, { current: 1 }, msgs, { depart: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('corps au-delà de la limite keepalive (64 Kio) : envoi normal, brouillon gardé pour le bandeau de reprise', () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', fetchMock)
    const gros = { perimetre: 'x'.repeat(LIMITE_KEEPALIVE_OCTETS + 10) }
    void enregistrerAtelier('an1', 1, gros, { current: 2 }, msgs, { depart: true })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.keepalive).not.toBe(true)
    expect(lireBrouillon('an1', 1)?.data).toEqual(gros)
  })

  it('BAL-KO-1 : réponse 200 → brouillon GARDÉ avec la révision confirmée (la page rechargée peut avoir été rendue avant l\'écriture)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(200, { revision: 6 })))
    const revision = { current: 5 }
    await enregistrerAtelier('an1', 1, { perimetre: 'P' }, revision, msgs, { depart: true })
    const b = lireBrouillon('an1', 1)
    expect(b?.data).toEqual({ perimetre: 'P' })
    expect(b?.depart).toBe(true)
    expect(b?.enregistree).toBe(6)
    expect(revision.current).toBe(6)
  })
})

describe('brouillonDejaEnregistre (retour sur l\'onglet)', () => {
  it('brouillon de départ identique aux données chargées : l\'envoi keepalive a abouti', () => {
    expect(brouillonDejaEnregistre({ data: { b: 1, a: [1, { y: 2, x: 1 }] }, revision: 1, date: 'd', depart: true }, { a: [1, { x: 1, y: 2 }], b: 1 })).toBe(true)
  })
  it('données différentes, ou brouillon d\'échec (non « départ ») : le bandeau reste', () => {
    expect(brouillonDejaEnregistre({ data: { a: 1 }, revision: 1, date: 'd', depart: true }, { a: 2 })).toBe(false)
    expect(brouillonDejaEnregistre({ data: { a: 1 }, revision: 1, date: 'd' }, { a: 1 })).toBe(false)
  })
})

// ─── BAL-KO-1 (recette 2026-12-16) : rechargement 0,4 s après une saisie — course keepalive / rendu serveur ─────
describe('reconcilierBrouillon (brouillon local ↔ données rendues par le serveur)', () => {
  const dep = (o: Partial<{ data: unknown; revision: number; enregistree: number; recharge: boolean }> = {}) =>
    ({ data: { a: 1 }, revision: 5, date: 'd', depart: true, ...o })
  it('aucun brouillon : rien à faire', () => {
    expect(reconcilierBrouillon(null, { a: 2 }, 5)).toBe('aucun')
  })
  it('brouillon de départ identique aux données chargées : effacé', () => {
    expect(reconcilierBrouillon(dep({ enregistree: 6 }), { a: 1 }, 6)).toBe('effacer')
    expect(reconcilierBrouillon(dep(), { a: 1 }, 5)).toBe('effacer')
  })
  it('enregistrement confirmé à une révision plus récente que la page : la page a été rendue trop tôt → recharger', () => {
    expect(reconcilierBrouillon(dep({ enregistree: 6 }), { a: 0 }, 5)).toBe('recharger')
  })
  it('enregistrement confirmé, puis version plus récente (autre saisie) : la saisie a été enregistrée → effacé', () => {
    expect(reconcilierBrouillon(dep({ enregistree: 6 }), { a: 9 }, 7)).toBe('effacer')
  })
  it('issue inconnue (keepalive peut-être en vol) et serveur pas plus avancé : recharger une fois', () => {
    expect(reconcilierBrouillon(dep(), { a: 0 }, 5)).toBe('recharger')
  })
  it('déjà rechargé une fois sans succès : bandeau de reprise (jamais de boucle)', () => {
    expect(reconcilierBrouillon(dep({ recharge: true }), { a: 0 }, 5)).toBe('proposer')
    expect(reconcilierBrouillon(dep({ enregistree: 6, recharge: true }), { a: 0 }, 5)).toBe('proposer')
  })
  it('issue inconnue et serveur passé à une révision plus récente : bandeau de reprise', () => {
    expect(reconcilierBrouillon(dep(), { a: 0 }, 6)).toBe('proposer')
  })
  it('brouillon d\'échec (non « départ ») ou révision chargée inconnue : bandeau de reprise', () => {
    expect(reconcilierBrouillon({ data: { a: 1 }, revision: 5, date: 'd' }, { a: 1 }, 5)).toBe('proposer')
    expect(reconcilierBrouillon(dep(), { a: 0 }, undefined)).toBe('proposer')
  })
})
