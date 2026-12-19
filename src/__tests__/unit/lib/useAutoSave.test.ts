// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAutoSave } from '../../../lib/useAutoSave'

// Régression #102 : le debounce ne flushait pas au démontage → la dernière saisie
// pouvait être perdue (clic Navbar / fermeture d'onglet dans la fenêtre de debounce).

describe('useAutoSave — flush du dernier edit', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('flush au démontage si une sauvegarde est en attente', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { rerender, unmount } = renderHook(
      ({ d }) => useAutoSave(d, saveFn, { delay: 1500 }),
      { initialProps: { d: 1 } },
    )
    rerender({ d: 2 }) // planifie un save (debounce), rien n'a encore été appelé
    expect(saveFn).not.toHaveBeenCalled()
    act(() => { unmount() }) // démontage avant l'échéance → flush
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(saveFn).toHaveBeenCalledWith(2)
  })

  it('ne flush pas si rien n\'est en attente (aucune modification)', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { unmount } = renderHook(() => useAutoSave(1, saveFn, { delay: 1500 }))
    act(() => { unmount() })
    expect(saveFn).not.toHaveBeenCalled()
  })

  it('sauvegarde normalement après le délai de debounce (pas de double save au démontage)', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { rerender, unmount } = renderHook(
      ({ d }) => useAutoSave(d, saveFn, { delay: 1500 }),
      { initialProps: { d: 1 } },
    )
    rerender({ d: 2 })
    act(() => { vi.advanceTimersByTime(1500) }) // l'échéance déclenche le save
    expect(saveFn).toHaveBeenCalledTimes(1)
    act(() => { unmount() }) // plus rien en attente → pas de second save
    expect(saveFn).toHaveBeenCalledTimes(1)
  })

  it('flush au démontage utilise la DERNIÈRE valeur', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { rerender, unmount } = renderHook(
      ({ d }) => useAutoSave(d, saveFn, { delay: 1500 }),
      { initialProps: { d: 1 } },
    )
    rerender({ d: 2 })
    rerender({ d: 3 }) // nouvelle frappe, remplace le debounce précédent
    act(() => { unmount() })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(saveFn).toHaveBeenCalledWith(3)
  })
})

describe('useAutoSave — reprise automatique après échec', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('échec réessayable → nouvelle tentative avec délai croissant, jusqu\'au succès', async () => {
    const saveFn = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('réseau'), { reessayable: true }))
      .mockRejectedValueOnce(Object.assign(new Error('réseau'), { reessayable: true }))
      .mockResolvedValue(undefined)
    const { result, rerender } = renderHook(({ d }) => useAutoSave(d, saveFn, { delay: 100 }), { initialProps: { d: 1 } })
    rerender({ d: 2 })
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('error')
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    expect(saveFn).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(saveFn).toHaveBeenCalledTimes(3)
    expect(saveFn).toHaveBeenLastCalledWith(2)
    expect(result.current.status).toBe('saved')
  })
  it('échec non réessayable (conflit) → aucune nouvelle tentative', async () => {
    const saveFn = vi.fn().mockRejectedValue(Object.assign(new Error('conflit'), { reessayable: false }))
    const { result, rerender } = renderHook(({ d }) => useAutoSave(d, saveFn, { delay: 100 }), { initialProps: { d: 1 } })
    rerender({ d: 2 })
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('error')
  })
})

// KO-1 (recette 2026-12-16) : à la fermeture de l'onglet, la sauvegarde est signalée « départ » (keepalive + brouillon).
describe('useAutoSave — départ de la page', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('pagehide avec une saisie en attente → saveFn(data, { depart: true }) une seule fois', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { rerender } = renderHook(({ d }) => useAutoSave(d, saveFn, { delay: 1500 }), { initialProps: { d: 1 } })
    rerender({ d: 2 })
    act(() => { window.dispatchEvent(new Event('beforeunload')); window.dispatchEvent(new Event('pagehide')) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(saveFn).toHaveBeenCalledWith(2, { depart: true })
  })

  it('un échec de l\'envoi de départ ne produit pas de rejet non géré', async () => {
    const saveFn = vi.fn().mockRejectedValue(new Error('aborted'))
    const { rerender } = renderHook(({ d }) => useAutoSave(d, saveFn, { delay: 1500 }), { initialProps: { d: 1 } })
    rerender({ d: 2 })
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    await act(async () => { await Promise.resolve() })
    expect(saveFn).toHaveBeenCalledTimes(1)
  })
})

// FIN-KO-2 (recette 2026-12-16) : après « Retirer la soumission », l'atelier repasse en édition (disabled → false) ;
// aucun PUT ne doit partir tant que l'utilisateur n'a rien modifié.
describe('useAutoSave — réactivation sans modification', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('lecture seule au chargement puis édition : aucune sauvegarde sans saisie', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const data = { a: 1 }
    const { rerender, unmount } = renderHook(({ d, off }) => useAutoSave(d, saveFn, { delay: 1500, disabled: off }), { initialProps: { d: data, off: true } })
    rerender({ d: data, off: false })
    act(() => { vi.advanceTimersByTime(5000) })
    act(() => { unmount() })
    expect(saveFn).not.toHaveBeenCalled()
  })

  it('soumission puis retrait de la soumission : aucune sauvegarde sans saisie, puis sauvegarde à la saisie suivante', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const data = { a: 1 }
    const { rerender } = renderHook(({ d, off }) => useAutoSave(d, saveFn, { delay: 1500, disabled: off }), { initialProps: { d: data, off: false } })
    rerender({ d: data, off: true })   // soumission → lecture seule
    rerender({ d: data, off: false })  // « Retirer la soumission »
    act(() => { vi.advanceTimersByTime(5000) })
    expect(saveFn).not.toHaveBeenCalled()
    const modifiee = { a: 2 }
    rerender({ d: modifiee, off: false })
    act(() => { vi.advanceTimersByTime(1500) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(saveFn).toHaveBeenCalledWith(modifiee)
  })

  it('une saisie en attente interrompue par un changement d’option reste sauvegardée', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { rerender } = renderHook(({ d, delay }) => useAutoSave(d, saveFn, { delay }), { initialProps: { d: 1, delay: 1500 } })
    rerender({ d: 2, delay: 1500 })
    rerender({ d: 2, delay: 1000 })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(saveFn).toHaveBeenCalledWith(2)
  })
})

// Recette 2026-12-16 (v2-couloir-1 §2.1) : analyse NEUVE — l'état initial n'est pas une saisie.
describe('useAutoSave — état initial jamais enregistré', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('nouvel objet au contenu identique à la base : aucune sauvegarde', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    const { rerender, unmount } = renderHook(({ d }) => useAutoSave(d, saveFn, { delay: 1500 }), { initialProps: { d: { a: '', l: [] as number[] } } })
    rerender({ d: { a: '', l: [] } })
    act(() => { vi.advanceTimersByTime(5000) })
    act(() => { unmount() })
    expect(saveFn).not.toHaveBeenCalled()
  })

  it('donnée égale à la `reference` (pré-remplissage automatique) avant toute saisie : aucune sauvegarde, puis sauvegarde à la saisie', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    type D = { a: string; refs: string[] }
    const { rerender } = renderHook(({ d, r }: { d: D; r?: D }) => useAutoSave(d, saveFn, { delay: 1500, reference: r }), { initialProps: { d: { a: '', refs: [] } as D, r: undefined as D | undefined } })
    rerender({ d: { a: '', refs: ['ISO'] }, r: { a: '', refs: ['ISO'] } })
    act(() => { vi.advanceTimersByTime(5000) })
    expect(saveFn).not.toHaveBeenCalled()
    rerender({ d: { a: 'x', refs: ['ISO'] }, r: { a: '', refs: ['ISO'] } })
    act(() => { vi.advanceTimersByTime(1500) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(saveFn).toHaveBeenCalledWith({ a: 'x', refs: ['ISO'] })
  })

  it('après une saisie enregistrée, revenir à la `reference` est une modification à enregistrer', () => {
    const saveFn = vi.fn().mockResolvedValue(undefined)
    type D = { a: string }
    const r: D = { a: '' }
    const { rerender } = renderHook(({ d }: { d: D }) => useAutoSave(d, saveFn, { delay: 1500, reference: r }), { initialProps: { d: { a: '' } } })
    rerender({ d: { a: 'x' } })
    act(() => { vi.advanceTimersByTime(1500) })
    rerender({ d: { a: '' } })
    act(() => { vi.advanceTimersByTime(1500) })
    expect(saveFn).toHaveBeenCalledTimes(2)
    expect(saveFn).toHaveBeenLastCalledWith({ a: '' })
  })
})
