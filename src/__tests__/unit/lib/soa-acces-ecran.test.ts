// Accès à l'écran de conformité pour télécharger la SoA : règle unique `accesEcranSoa`, partagée par /api/modules
// (menu), buildNav et la page /conformite. Option éteinte : comportement inchangé (Lecteur et Métier sans écran).
import { describe, expect, it } from 'vitest'
import { accesEcranSoa } from '@/lib/soa-acces'
import { peutLireConformite, type UserRole } from '@/lib/permissions'

const OFF = { soaLectureSeuleActive: false }
const ON = { soaLectureSeuleActive: true }
const TOUS: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'RSSI', 'RISK_MANAGER', 'CONFORMITE', 'DPO', 'ANALYSTE', 'CONTROLEUR', 'AUDITEUR', 'DIRECTION_METIER', 'LECTEUR', 'METIER']

describe('accesEcranSoa', () => {
  it('option éteinte : Lecteur et Métier sans écran (redirection inchangée)', () => {
    expect(accesEcranSoa('LECTEUR', OFF)).toBeNull()
    expect(accesEcranSoa('METIER', OFF)).toBeNull()
  })
  it('option active : Lecteur et Métier obtiennent l’écran restreint à la SoA', () => {
    expect(accesEcranSoa('LECTEUR', ON)).toBe('soa')
    expect(accesEcranSoa('METIER', ON)).toBe('soa')
  })
  it('aucun droit retiré : qui lit la conformité garde l’écran complet, option ou non', () => {
    for (const r of TOUS.filter(peutLireConformite)) {
      expect(accesEcranSoa(r, OFF)).toBe('complet')
      expect(accesEcranSoa(r, ON)).toBe('complet')
    }
  })
  it('les autres rôles ne gagnent rien avec l’option (ex. contrôleur, auditeur, direction métier)', () => {
    for (const r of TOUS.filter(r => !peutLireConformite(r) && r !== 'LECTEUR' && r !== 'METIER')) {
      expect(accesEcranSoa(r, ON)).toBeNull()
    }
  })
  it('rôle inconnu : rien', () => {
    expect(accesEcranSoa(null, ON)).toBeNull()
    expect(accesEcranSoa(undefined, ON)).toBeNull()
  })
})
