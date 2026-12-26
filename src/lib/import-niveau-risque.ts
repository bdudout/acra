// ─── Import : niveau de risque du fichier vs calcul ACRA (B-IMP-09) — PUR ─────
// ACRA recalcule le niveau (gravité × vraisemblance, paliers ou matrice qualitative de l'organisation) : la valeur du
// fichier est ignorée. Si elle diverge, un avertissement `risk_level_differs:<risque>:<fichier>:<ACRA>` rejoint le bilan
// — jamais de correction silencieuse. Un niveau chiffré se compare au score ; un libellé, au palier de la matrice (un
// libellé ni configuré ni livré — Faible/Moyen/Élevé et leurs traductions restent admis — n'est pas comparable).
// Testé : import-niveau-risque.test.ts.
import { computeRiskScore, getRiskLevel, resolveScaleConfig, type ScaleConfig } from '@/lib/risk-scale'
import { NIVEAUX_RISQUE } from '@/lib/niveaux-risque-i18n'

export interface RisqueNiveauImporte { externalId?: string; title: string; gravity?: number; likelihood?: number; riskLevel?: string }

const normaliser = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
/** Les « : » séparent les arguments du code d'avertissement. */
const neutraliser = (s: string) => s.split(':').map(part => part.trim()).join(' – ').trim()

// Un même palier livré, sous ses libellés anciens et nouveaux : Mineur = Faible, Modéré = Moyen, Majeur = Élevé, Critique.
const SYNONYMES: Record<string, Set<string>> = {}
for (const [cles, autres] of [
  [['Mineur', 'Faible'], ['Mineure']],
  [['Modéré'], ['Modérée', 'Moyen', 'Moyenne', 'Medium', 'Mittel', 'Moderat', 'Medio', 'Moderada']],
  [['Majeur', 'Élevé'], ['Majeure', 'Élevée', 'Elevato', 'Elevado']],
  [['Critique'], ['Crítica', 'Critica']],
] as const) {
  const tous = new Set([...cles, ...autres, ...Object.values(NIVEAUX_RISQUE).flatMap(d => cles.map(c => d[c]))].map(normaliser))
  for (const c of cles) SYNONYMES[normaliser(c)] = tous
}

export function divergencesNiveauRisque(risques: RisqueNiveauImporte[], echelles?: Partial<ScaleConfig> | null): string[] {
  const cfg = resolveScaleConfig(echelles)
  const paliers = [...cfg.seuilsMatrice].sort((a, b) => a.scoreMin - b.scoreMin).map(s => s.label)
  // Libellé du fichier → palier de l'organisation : son propre libellé d'abord, sinon un libellé livré (ancien ou
  // nouveau, dans les cinq langues) désignant un palier livré de l'échelle.
  const palierDe = (texte: string) => {
    const cle = normaliser(texte)
    return paliers.find(l => normaliser(l) === cle) ?? paliers.find(l => SYNONYMES[normaliser(l)]?.has(cle))
  }
  const out: string[] = []
  for (const r of risques) {
    const fichier = r.riskLevel?.trim()
    if (!fichier || !r.gravity || !r.likelihood) continue
    const nombre = Number(fichier.replace(',', '.'))
    let calcule: string | null = null
    if (Number.isFinite(nombre)) {
      const score = computeRiskScore(r.gravity, r.likelihood)
      if (nombre !== score) calcule = String(score)
    } else {
      const annonce = palierDe(fichier)
      const palier = getRiskLevel(r.gravity, r.likelihood, cfg).label
      if (annonce && annonce !== palier) calcule = palier
    }
    if (calcule !== null) out.push(`risk_level_differs:${neutraliser(r.externalId || r.title)}:${neutraliser(fichier)}:${calcule}`)
  }
  return out
}
