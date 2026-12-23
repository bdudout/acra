import { describe, it, expect } from 'vitest'
import { apiErrorMessage, API_ERROR_CODES } from '@/lib/api-error'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLocale } from '@/lib/i18n/it'

describe('apiErrorMessage', () => {
  it('traduit les codes stables des gardes d\'API', () => {
    expect(apiErrorMessage('forbidden', fr, 'Erreur')).toBe(fr.apiErrors.forbidden)
    expect(apiErrorMessage('rate_limited', en, 'Error')).toBe(en.apiErrors.rate_limited)
  })
  it('rend un message métier tel quel, et le repli sans message', () => {
    expect(apiErrorMessage('Référence requise', fr, 'Erreur')).toBe('Référence requise')
    expect(apiErrorMessage(undefined, fr, 'Erreur')).toBe('Erreur')
    expect(apiErrorMessage({}, fr, 'Erreur')).toBe('Erreur')
  })
  it('codes du tampon MCP (proposition échue, sélection de lot invalide) traduits', () => {
    expect(apiErrorMessage('proposition_expiree', fr, 'Erreur')).toBe(fr.apiErrors.proposition_expiree)
    expect(apiErrorMessage('selection_invalide', de, 'Fehler')).toBe(de.apiErrors.selection_invalide)
    for (const c of ['conflit_concurrent', 'idempotence_conflit', 'idempotence_cle_consommee']) expect(apiErrorMessage(c, en, 'x')).not.toBe(c)
  })
  it('LAST_ORG_ADMIN (dernier administrateur de l’organisation) traduit dans les 5 langues', () => {
    expect(API_ERROR_CODES).toContain('LAST_ORG_ADMIN')
    for (const t of [fr, en, de, es, itLocale]) expect(apiErrorMessage('LAST_ORG_ADMIN', t, 'x')).toBe(t.apiErrors.LAST_ORG_ADMIN)
    expect(en.apiErrors.LAST_ORG_ADMIN).not.toBe(fr.apiErrors.LAST_ORG_ADMIN)
  })
  it('quota_stockage_depasse traduit dans les 5 langues', () => {
    const l = [fr, en, de, es, itLocale].map(t => apiErrorMessage('quota_stockage_depasse', t, 'x'))
    expect(l).not.toContain('quota_stockage_depasse')
    expect(new Set(l).size).toBe(5)
  })
  it('chaque code a un libellé non vide dans les 5 langues', () => {
    for (const t of [fr, en, de, es, itLocale]) for (const c of API_ERROR_CODES) expect(t.apiErrors[c]).toMatch(/\S/)
  })
  // KO-B / KO-D1 / KO-I2 (recette v2 2026-12-16) : plus aucun code brut à l'écran.
  it('statut_approuvee_reserve, module_inactif et ADMIN_AUTO_RETRAIT traduits dans les 5 langues', () => {
    for (const c of ['statut_approuvee_reserve', 'module_inactif', 'ADMIN_AUTO_RETRAIT'] as const) {
      expect(API_ERROR_CODES).toContain(c)
      for (const t of [fr, en, de, es, itLocale]) {
        const msg = apiErrorMessage(c, t, 'x')
        expect(msg).not.toBe(c)
        expect(msg).toMatch(/\S/)
      }
      expect(en.apiErrors[c]).not.toBe(fr.apiErrors[c])
    }
  })
})
