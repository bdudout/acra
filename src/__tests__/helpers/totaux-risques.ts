// Totaux de risques complets à partir des seuls comptes historiques : hauts = Majeur, intermédiaires = Modéré, bas = Mineur.
import { compterNiveaux } from '@/lib/risk-scale'
import type { RiskTotals } from '@/lib/grc-rollup'

export const totauxRisques = <T extends Omit<RiskTotals, 'niveaux'>>(t: T): T & RiskTotals => ({
  ...t, niveaux: compterNiveaux([], null).map(n => ({ ...n, nombre: [t.faible, t.moyen, t.eleve, 0][n.rang - 1] })),
})
