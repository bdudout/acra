import { describe, it, expect, beforeEach } from 'vitest'
import {
  parseNavModules,
  peekNavModules,
  loadNavModules,
  setCachedNavModules,
  clearNavModulesCache,
  NAV_MODULES_STORAGE_KEY,
  __resetNavModulesCacheForTest,
} from '@/lib/nav-modules-cache'

beforeEach(() => { __resetNavModulesCacheForTest(); localStorage.clear() })

describe('parseNavModules', () => {
  it('coerce les clés connues en booléens', () => {
    expect(parseNavModules({ registre: true, incidents: 1, audit: 'x' })).toEqual({
      registre: true, incidents: true, controles: false, audit: true, kri: false, reglementaire: false, profilsOperationnels: false, projets: false,
    })
  })
  it('renvoie null si aucune clé booléenne connue', () => {
    expect(parseNavModules({})).toBeNull()
    expect(parseNavModules(null)).toBeNull()
    expect(parseNavModules('nope')).toBeNull()
    expect(parseNavModules({ registre: 'true' })).toBeNull() // pas un booléen
  })
})

describe('cache en mémoire', () => {
  it('peek renvoie null tant que rien n’est mémorisé (sûr pour SSR/1er rendu)', () => {
    expect(peekNavModules()).toBeNull()
  })
  it('après setCachedNavModules, peek renvoie la valeur mémorisée', () => {
    const m = { registre: true, incidents: false, controles: true, audit: false, kri: false, reglementaire: false, profilsOperationnels: false }
    setCachedNavModules(m)
    expect(peekNavModules()).toEqual(m)
    expect(loadNavModules()).toEqual(m)
  })
  it('__resetNavModulesCacheForTest vide le cache mémoire', () => {
    setCachedNavModules({ registre: true, incidents: false, controles: false, audit: false, kri: false, reglementaire: false, profilsOperationnels: false })
    __resetNavModulesCacheForTest()
    expect(peekNavModules()).toBeNull()
  })
})

// Recette 2026-12-16 E-K2 : le menu d'un compte ne doit jamais s'afficher pour le compte suivant.
describe('cache par utilisateur, vidé à la déconnexion', () => {
  const A = { registre: true, incidents: true, controles: true, audit: true, kri: true, reglementaire: true, profilsOperationnels: false, projets: false }
  it('un cache écrit pour un compte n’est pas relu pour un autre compte (rechargement complet)', () => {
    setCachedNavModules(A, 'userA')
    __resetNavModulesCacheForTest() // rechargement : mémoire perdue, localStorage conservé
    expect(loadNavModules('userB')).toBeNull()
    expect(loadNavModules('userA')).toEqual(A)
  })
  it('un cache mémoire d’un autre compte n’est pas servi non plus', () => {
    setCachedNavModules(A, 'userA')
    expect(loadNavModules('userB')).toBeNull()
  })
  it('clearNavModulesCache vide la mémoire ET le localStorage', () => {
    setCachedNavModules(A, 'userA')
    clearNavModulesCache()
    expect(peekNavModules()).toBeNull()
    expect(localStorage.getItem(NAV_MODULES_STORAGE_KEY)).toBeNull()
    expect(loadNavModules('userA')).toBeNull()
  })
  it('conserve toutes les clés de module connues (pas seulement les 8 premières)', () => {
    expect(parseNavModules({ registre: true, registreIa: true, appetence: true, strategie: false, rapportsAccessibles: true })).toMatchObject({ registreIa: true, appetence: true, strategie: false, rapportsAccessibles: true })
  })
  it('conserve l’option SoA en lecture seule (entrée Conformité de Lecteur et Métier)', () => {
    expect(parseNavModules({ registre: false, soaLectureSeule: true })).toMatchObject({ soaLectureSeule: true })
  })
})
